import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { desc, eq } from 'drizzle-orm';
import sharp from 'sharp';
import { db } from '../db/index.ts';
import { apiLogs, chequeCases, systemSettings } from '../db/schema.ts';
import {
  analyzeImageForensics,
  hammingDistanceHex,
  renderAnnotatedChequePng,
  type BoundingBox,
} from './cheque-forensics.ts';
import { analyzeChequeWithGemini } from './gemini-cheque.ts';

export interface AnalyzedChequeResult {
  caseId: string;
  chequeNumber: string;
  accountNumber: string;
  bankBranch: string;
  customerName: string;
  customerId: string;
  payeeName: string;
  numericAmount: number;
  writtenAmount: string;
  chequeDate: string;
  micrCode: string;
  fraudScore: number;
  aiPrediction: 'fraud' | 'legitimate';
  finalStatus: 'fraud' | 'legitimate' | 'true_positive' | 'false_positive';
  fraudCategory: string;
  isDuplicate: boolean;
  duplicateOfCaseId: string | null;
  imageHash: string;
  originalImageUrl: string;
  annotatedImageUrl: string;
  insights: Array<{
    signal: string;
    severity: 'high' | 'medium' | 'low';
    confidence: number;
    explanation: string;
  }>;
  boundingBoxes: BoundingBox[];
  processingTimeMs: number;
}

export async function getSystemSettingsMap(): Promise<Record<string, string>> {
  const rows = await db.select().from(systemSettings);
  const map: Record<string, string> = {
    image_storage_dir: 'data/cheques',
    save_annotated_images: 'true',
    risk_score_threshold: '0.75',
    duplicate_hamming_threshold: '6',
    webhook_url: '',
  };
  for (const row of rows) {
    map[row.settingKey] = row.settingValue;
  }
  return map;
}

export async function generateNextCaseId(): Promise<string> {
  const latest = await db
    .select({ id: chequeCases.id })
    .from(chequeCases)
    .orderBy(desc(chequeCases.id))
    .limit(1);
  const nextNum = (latest[0]?.id ?? 0) + 1;
  const suffix = String(nextNum).padStart(4, '0');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `CHK-2026-${suffix}-${rand}`;
}

export async function processChequePipeline(params: {
  imageBuffer: Buffer;
  mimeType: string;
  ingestionSource: 'upload' | 'batch_scan' | 'api';
  customerMetadata?: {
    customer_id?: string;
    customer_name?: string;
    account_age_days?: number;
    avg_cheque_amount?: number;
    payee_history?: string;
    [key: string]: unknown;
  };
  saveToDb?: boolean;
  clientIp?: string;
  endpoint?: string;
}): Promise<AnalyzedChequeResult> {
  const startedAt = Date.now();
  const settings = await getSystemSettingsMap();
  const duplicateThreshold = Number(
    settings.duplicate_hamming_threshold ?? '6',
  );
  const riskThreshold = Number(settings.risk_score_threshold ?? '0.75');
  const saveAnnotated = settings.save_annotated_images !== 'false';
  const saveToDb = params.saveToDb !== false;

  // Normalize incoming image to PNG for consistent sizing & Sharp overlays
  const normalizedPng = await sharp(params.imageBuffer).png().toBuffer();
  const forensics = await analyzeImageForensics(normalizedPng);

  // Check perceptual hash duplicates against existing stored cases
  const existingHashes = await db
    .select({
      caseId: chequeCases.caseId,
      imageHash: chequeCases.imageHash,
      chequeNumber: chequeCases.chequeNumber,
    })
    .from(chequeCases);

  let duplicateMatch: { caseId: string; hammingDistance: number } | null = null;
  for (const row of existingHashes) {
    const dist = hammingDistanceHex(forensics.dHash, row.imageHash);
    if (dist <= duplicateThreshold) {
      duplicateMatch = { caseId: row.caseId, hammingDistance: dist };
      break;
    }
  }

  // Call Gemini Vision multimodal reasoning
  const geminiResult = await analyzeChequeWithGemini({
    imageBuffer: normalizedPng,
    mimeType: 'image/png',
    forensics,
    duplicateMatch,
    customerMetadata: params.customerMetadata,
  });

  // Merge duplicate escalation if matched
  const isDuplicate = duplicateMatch !== null;
  let finalFraudScore = geminiResult.fraudScore;
  let fraudCategory = geminiResult.fraudCategory;
  const boundingBoxes = [...geminiResult.boundingBoxes];
  const insights = [...geminiResult.insights];

  if (isDuplicate && duplicateMatch) {
    finalFraudScore = Math.max(finalFraudScore, 0.94);
    fraudCategory = 'Duplicate Deposit';
    insights.unshift({
      signal: 'Perceptual Hash Duplicate Match',
      severity: 'high',
      confidence: 0.99,
      explanation: `Cheque image matches previously archived case ${duplicateMatch.caseId} (dHash Hamming distance ${duplicateMatch.hammingDistance}/64).`,
    });
    if (boundingBoxes.length === 0) {
      boundingBoxes.push({
        label: 'Duplicate Cheque Instrument',
        reason: `Matches ${duplicateMatch.caseId}`,
        severity: 'high',
        ymin: 25,
        xmin: 25,
        ymax: 970,
        xmax: 975,
      });
    }
  }

  const aiPrediction: 'fraud' | 'legitimate' =
    finalFraudScore >= riskThreshold || geminiResult.aiPrediction === 'fraud'
      ? 'fraud'
      : 'legitimate';
  const finalStatus: 'fraud' | 'legitimate' =
    aiPrediction === 'fraud' ? 'fraud' : 'legitimate';

  // Render annotated image with red bounding boxes
  const boxesToRender =
    boundingBoxes.length > 0 && aiPrediction === 'fraud'
      ? boundingBoxes
      : boundingBoxes.filter((b) => b.severity === 'high');

  const annotatedPng =
    boxesToRender.length > 0
      ? await renderAnnotatedChequePng(normalizedPng, boxesToRender)
      : normalizedPng;

  const caseId = await generateNextCaseId();
  const baseDir = path.resolve(process.cwd(), settings.image_storage_dir || 'data/cheques');
  const origDir = path.join(baseDir, 'original');
  const annDir = path.join(baseDir, 'annotated');
  await fs.mkdir(origDir, { recursive: true });
  await fs.mkdir(annDir, { recursive: true });

  const safeFileName = `${caseId.replace(/[^a-zA-Z0-9_-]/g, '')}.png`;
  const origRelPath = `original/${safeFileName}`;
  const annRelPath = `annotated/${safeFileName}`;

  if (saveToDb || saveAnnotated) {
    await fs.writeFile(path.join(baseDir, origRelPath), normalizedPng);
    await fs.writeFile(
      path.join(baseDir, annRelPath),
      saveAnnotated ? annotatedPng : normalizedPng,
    );
  }

  const customerId =
    params.customerMetadata?.customer_id ||
    `CUST-${Math.floor(10000 + Math.random() * 89999)}`;
  const customerName =
    params.customerMetadata?.customer_name || 'Commercial Account Holder';

  const processingTimeMs = Date.now() - startedAt;

  if (saveToDb) {
    await db.insert(chequeCases).values({
      caseId,
      chequeNumber: geminiResult.chequeNumber,
      accountNumber: geminiResult.accountNumber,
      bankBranch: geminiResult.bankBranch,
      customerName,
      customerId,
      payeeName: geminiResult.payeeName,
      numericAmount: geminiResult.numericAmount,
      writtenAmount: geminiResult.writtenAmount,
      chequeDate: geminiResult.chequeDate,
      micrCode: geminiResult.micrCode,
      fraudScore: finalFraudScore,
      aiPrediction,
      finalStatus,
      fraudCategory,
      isDuplicate,
      duplicateOfCaseId: duplicateMatch?.caseId ?? null,
      imageHash: forensics.dHash,
      originalImagePath: origRelPath,
      annotatedImagePath: annRelPath,
      aiInsightsJson: JSON.stringify(insights),
      boundingBoxesJson: JSON.stringify(boundingBoxes),
      customerMetaJson: JSON.stringify(params.customerMetadata ?? {}),
      ingestionSource: params.ingestionSource,
    });
  }

  await db.insert(apiLogs).values({
    requestId: `REQ-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    caseId: saveToDb ? caseId : null,
    clientIp: params.clientIp ?? '127.0.0.1',
    endpoint: params.endpoint ?? `/api/${params.ingestionSource}`,
    statusCode: 200,
    processingTimeMs,
  });

  return {
    caseId,
    chequeNumber: geminiResult.chequeNumber,
    accountNumber: geminiResult.accountNumber,
    bankBranch: geminiResult.bankBranch,
    customerName,
    customerId,
    payeeName: geminiResult.payeeName,
    numericAmount: geminiResult.numericAmount,
    writtenAmount: geminiResult.writtenAmount,
    chequeDate: geminiResult.chequeDate,
    micrCode: geminiResult.micrCode,
    fraudScore: finalFraudScore,
    aiPrediction,
    finalStatus,
    fraudCategory,
    isDuplicate,
    duplicateOfCaseId: duplicateMatch?.caseId ?? null,
    imageHash: forensics.dHash,
    originalImageUrl: `/api/cheque-images/${origRelPath}`,
    annotatedImageUrl: `/api/cheque-images/${annRelPath}`,
    insights,
    boundingBoxes,
    processingTimeMs,
  };
}
