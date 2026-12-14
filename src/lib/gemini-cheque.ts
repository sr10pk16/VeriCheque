import { GoogleGenAI, Type, type GenerateContentResponse } from '@google/genai';
import type { BoundingBox, ImageForensicsMetrics } from './cheque-forensics.ts';

export interface GeminiInsightItem {
  signal: string;
  severity: 'high' | 'medium' | 'low';
  confidence: number;
  explanation: string;
}

export interface GeminiChequeAnalysis {
  chequeNumber: string;
  accountNumber: string;
  bankBranch: string;
  payeeName: string;
  numericAmount: number;
  writtenAmount: string;
  chequeDate: string;
  micrCode: string;
  signaturePresent: boolean;
  fraudScore: number; // 0..1
  aiPrediction: 'fraud' | 'legitimate';
  fraudCategory: string;
  insights: GeminiInsightItem[];
  boundingBoxes: BoundingBox[];
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function analyzeChequeWithGemini(params: {
  imageBuffer: Buffer;
  mimeType: string;
  forensics: ImageForensicsMetrics;
  duplicateMatch?: { caseId: string; hammingDistance: number } | null;
  customerMetadata?: Record<string, unknown>;
}): Promise<GeminiChequeAnalysis> {
  const ai = getGeminiClient();

  const imagePart = {
    inlineData: {
      mimeType: params.mimeType || 'image/png',
      data: params.imageBuffer.toString('base64'),
    },
  };

  const metadataContext = params.customerMetadata
    ? JSON.stringify(params.customerMetadata)
    : '{}';

  const duplicateContext = params.duplicateMatch
    ? `Perceptual hash match detected against existing case ${params.duplicateMatch.caseId} (Hamming distance: ${params.duplicateMatch.hammingDistance}/64).`
    : 'No perceptual duplicate detected in prior deposit archive.';

  const promptText = `Analyze this bank cheque image for fraud, alteration, forgery, counterfeit template traits, and cross-field discrepancies.

Forensic telemetry:
- Dimensions: ${params.forensics.width}x${params.forensics.height}
- Perceptual dHash: ${params.forensics.dHash}
- ELA recompression variance score (0..1): ${params.forensics.elaVarianceScore}
- Contrast std dev: ${params.forensics.contrastStdDev}
- Duplicate check: ${duplicateContext}
- Customer context metadata: ${metadataContext}

Instructions:
1. Extract all printed/written cheque fields accurately (chequeNumber, accountNumber, bankBranch, payeeName, numericAmount, writtenAmount, chequeDate, micrCode, signaturePresent).
2. Verify strict consistency between numericAmount and writtenAmount (e.g., $5,000 vs "Five hundred"), inspect ink/font uniformity in the amount box, inspect signature integrity, and inspect MICR alignment/formatting.
3. Return normalized bounding boxes [ymin, xmin, ymax, xmax] on a 0-1000 scale pinpointing every suspicious or verified region of discrepancy (or key verified regions if legitimate with low severity).
4. Provide a fraudScore from 0.00 (clean) to 1.00 (confirmed fraud), aiPrediction ('fraud' or 'legitimate'), fraudCategory ('Amount Alteration', 'Signature Forgery', 'Counterfeit Template', 'Duplicate Deposit', 'MICR Tampering', 'Scan Noise / High Value', or 'None'), and concise audit insights.`;

  const response: GenerateContentResponse = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [imagePart, { text: promptText }],
    },
    config: {
      systemInstruction:
        'You are an enterprise banking document forensics and cheque fraud detection engine. Return precise structured JSON matching the schema.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          chequeNumber: { type: Type.STRING },
          accountNumber: { type: Type.STRING },
          bankBranch: { type: Type.STRING },
          payeeName: { type: Type.STRING },
          numericAmount: { type: Type.NUMBER },
          writtenAmount: { type: Type.STRING },
          chequeDate: { type: Type.STRING },
          micrCode: { type: Type.STRING },
          signaturePresent: { type: Type.BOOLEAN },
          fraudScore: { type: Type.NUMBER },
          aiPrediction: { type: Type.STRING },
          fraudCategory: { type: Type.STRING },
          insights: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                signal: { type: Type.STRING },
                severity: { type: Type.STRING },
                confidence: { type: Type.NUMBER },
                explanation: { type: Type.STRING },
              },
            },
          },
          boundingBoxes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                reason: { type: Type.STRING },
                severity: { type: Type.STRING },
                ymin: { type: Type.NUMBER },
                xmin: { type: Type.NUMBER },
                ymax: { type: Type.NUMBER },
                xmax: { type: Type.NUMBER },
              },
            },
          },
        },
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as Partial<GeminiChequeAnalysis>;

  const normalizedBoxes: BoundingBox[] = (parsed.boundingBoxes ?? []).map(
    (b) => ({
      label: String(b.label ?? 'Flagged Region'),
      reason: String(b.reason ?? 'Requires analyst inspection'),
      severity:
        b.severity === 'high' || b.severity === 'medium' || b.severity === 'low'
          ? b.severity
          : 'medium',
      ymin: Math.max(0, Math.min(1000, Number(b.ymin ?? 100))),
      xmin: Math.max(0, Math.min(1000, Number(b.xmin ?? 100))),
      ymax: Math.max(0, Math.min(1000, Number(b.ymax ?? 300))),
      xmax: Math.max(0, Math.min(1000, Number(b.xmax ?? 400))),
    }),
  );

  const rawScore = Number(parsed.fraudScore ?? 0.5);
  const clampedScore = Number(Math.max(0, Math.min(1, rawScore)).toFixed(3));
  const aiPred: 'fraud' | 'legitimate' =
    parsed.aiPrediction === 'fraud' || clampedScore >= 0.55
      ? 'fraud'
      : 'legitimate';

  const normalizedInsights: GeminiInsightItem[] = (parsed.insights ?? []).map(
    (item) => ({
      signal: String(item.signal ?? 'Multimodal Assessment'),
      severity:
        item.severity === 'high' ||
        item.severity === 'medium' ||
        item.severity === 'low'
          ? item.severity
          : 'medium',
      confidence: Number(
        Math.max(0, Math.min(1, Number(item.confidence ?? 0.85))).toFixed(2),
      ),
      explanation: String(item.explanation ?? ''),
    }),
  );

  return {
    chequeNumber: String(parsed.chequeNumber ?? 'UNKNOWN'),
    accountNumber: String(parsed.accountNumber ?? '****0000'),
    bankBranch: String(parsed.bankBranch ?? 'External Financial Institution'),
    payeeName: String(parsed.payeeName ?? 'Unspecified Payee'),
    numericAmount: Number(parsed.numericAmount ?? 0),
    writtenAmount: String(parsed.writtenAmount ?? 'Unspecified'),
    chequeDate: String(
      parsed.chequeDate ?? new Date().toISOString().slice(0, 10),
    ),
    micrCode: String(parsed.micrCode ?? 'C000000000C A00000000A'),
    signaturePresent: Boolean(parsed.signaturePresent ?? true),
    fraudScore: clampedScore,
    aiPrediction: aiPred,
    fraudCategory: String(parsed.fraudCategory ?? 'None'),
    insights: normalizedInsights,
    boundingBoxes: normalizedBoxes,
  };
}
