import fs from 'node:fs/promises';
import path from 'node:path';
import { count, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  apiLogs,
  caseAuditLogs,
  chequeCases,
  systemSettings,
  users,
} from '../db/schema.ts';
import {
  computeDifferenceHash,
  renderSyntheticChequePng,
  type BoundingBox,
  type SyntheticChequeSpec,
} from './cheque-forensics.ts';

const BANK_BRANCHES = [
  'Meridian Reserve — Downtown HQ',
  'Meridian Reserve — Midtown Clearing',
  'Meridian Reserve — Pacific Hub',
  'Meridian Reserve — Commerce Park',
  'Meridian Reserve — Harbor District',
];

const CUSTOMERS = [
  { name: 'Northstar Logistics LLC', id: 'CUST-88410', acct: '4829-1039-8812' },
  { name: 'Kestrel Precision Mfg', id: 'CUST-41022', acct: '7710-4402-1934' },
  { name: 'Halcyon Medical Group', id: 'CUST-52918', acct: '3912-8840-5501' },
  { name: 'Vanguard Civil Contractors', id: 'CUST-67304', acct: '6023-1192-7480' },
  { name: 'Alder & Finch Textiles', id: 'CUST-19205', acct: '8834-2201-6629' },
  { name: 'Boreal Freight Systems', id: 'CUST-74591', acct: '1194-7732-4490' },
  { name: 'Solstice Energy Partners', id: 'CUST-30812', acct: '5540-9021-3318' },
  { name: 'Harborline Marine Supply', id: 'CUST-95140', acct: '9102-3345-7761' },
];

const PAYEES = [
  'Apex Industrial Supply Co.',
  'Pacific Grid Utilities',
  'Veridian Cloud Infrastructure',
  'Crestview Commercial Realty',
  'Sterling Precision Tooling',
  'Bluewater Maritime Freight',
  'Summit Mechanical Services',
  'Clearwater Legal Associates',
  'Keystone Raw Materials Ltd.',
  'Metro Fleet Maintenance',
];

const SEED_ANALYSTS = [
  {
    uid: 'seed-admin-0',
    username: 'Elena Vance (System Admin)',
    email: 'admin@vericheque.enterprise',
    role: 'admin',
  },
  {
    uid: 'seed-analyst-1',
    username: 'Marcus Chen',
    email: 'm.chen@vericheque.enterprise',
    role: 'analyst',
  },
  {
    uid: 'seed-analyst-2',
    username: 'Priya Nair',
    email: 'p.nair@vericheque.enterprise',
    role: 'analyst',
  },
  {
    uid: 'seed-analyst-3',
    username: 'David Kowalski',
    email: 'd.kowalski@vericheque.enterprise',
    role: 'analyst',
  },
  {
    uid: 'seed-analyst-4',
    username: 'Sofia Alvarez',
    email: 's.alvarez@vericheque.enterprise',
    role: 'analyst',
  },
  {
    uid: 'seed-analyst-5',
    username: 'Hannah Lindqvist',
    email: 'h.lindqvist@vericheque.enterprise',
    role: 'analyst',
  },
];

function numberToWordsSimple(amount: number): string {
  const whole = Math.floor(amount);
  const cents = Math.round((amount - whole) * 100);
  const centsStr = `${String(cents).padStart(2, '0')}/100`;
  if (whole >= 10000) {
    const k = Math.floor(whole / 1000);
    const rem = whole % 1000;
    return `${k} Thousand ${rem > 0 ? `${rem} ` : ''}and ${centsStr}`;
  }
  if (whole >= 1000) {
    const k = Math.floor(whole / 1000);
    const rem = whole % 1000;
    return `${k} Thousand ${rem > 0 ? `${rem} ` : ''}and ${centsStr}`;
  }
  return `${whole} and ${centsStr}`;
}

export function buildSpecForIndex(index: number): {
  spec: SyntheticChequeSpec;
  finalStatus: 'true_positive' | 'false_positive' | 'fraud' | 'legitimate';
  aiPrediction: 'fraud' | 'legitimate';
  fraudScore: number;
  fraudCategory: string;
  insights: Array<{
    signal: string;
    severity: 'high' | 'medium' | 'low';
    confidence: number;
    explanation: string;
  }>;
  daysAgo: number;
} {
  const caseId = `CHK-2026-${String(index + 1).padStart(4, '0')}`;
  const customer = CUSTOMERS[index % CUSTOMERS.length];
  const payee = PAYEES[(index * 3) % PAYEES.length];
  const branch = BANK_BRANCHES[index % BANK_BRANCHES.length];
  const chequeNumber = String(104200 + index);
  const daysAgo = index % 30;
  const dt = new Date(Date.now() - daysAgo * 86400 * 1000);
  const chequeDate = dt.toISOString().slice(0, 10);
  const micrCode = `C${chequeNumber}C A021000021A ${customer.acct.replaceAll('-', '')}C`;

  const baseAmounts = [
    1250.0, 3480.5, 8920.0, 14500.0, 2740.25, 6310.0, 19800.0, 4215.75,
    11250.0, 5600.0,
  ];
  const numericAmount = baseAmounts[index % baseAmounts.length];
  let writtenAmount = numberToWordsSimple(numericAmount);

  // Balanced distribution across 524 records:
  // 0..127 -> true_positive (128)
  // 128..191 -> false_positive (64)
  // 192..263 -> fraud (72)
  // 264..523 -> legitimate (260)
  const bucket = index % 524;
  let finalStatus: 'true_positive' | 'false_positive' | 'fraud' | 'legitimate';
  let defectType: SyntheticChequeSpec['defectType'] = 'none';
  let fraudCategory = 'None';
  let fraudScore = 0.08 + ((index % 17) * 0.012);
  let aiPrediction: 'fraud' | 'legitimate' = 'legitimate';
  const boundingBoxes: BoundingBox[] = [];
  const insights: Array<{
    signal: string;
    severity: 'high' | 'medium' | 'low';
    confidence: number;
    explanation: string;
  }> = [];

  if (bucket < 128 || (bucket >= 192 && bucket < 264)) {
    finalStatus = bucket < 128 ? 'true_positive' : 'fraud';
    aiPrediction = 'fraud';
    fraudScore = Number((0.78 + ((index % 20) * 0.01)).toFixed(3));
    const kind = index % 5;

    if (kind === 0) {
      defectType = 'amount_alteration';
      fraudCategory = 'Amount Alteration';
      boundingBoxes.push({
        label: 'Altered Numeric Box',
        reason: 'Ink luminance & font glyph mismatch detected over amount digits',
        severity: 'high',
        ymin: 360,
        xmin: 760,
        ymax: 468,
        xmax: 946,
      });
      insights.push({
        signal: 'Digit Overwrite & Ink Variance',
        severity: 'high',
        confidence: 0.96,
        explanation:
          'Local error-level variance around the numeric box indicates post-issuance masking and font substitution.',
      });
    } else if (kind === 1) {
      defectType = 'amount_words_mismatch';
      fraudCategory = 'Amount Alteration';
      writtenAmount = numberToWordsSimple(Math.max(100, numericAmount / 10));
      boundingBoxes.push(
        {
          label: 'Numeric Amount Conflict',
          reason: `Numeric field $${numericAmount.toLocaleString()} conflicts with written line`,
          severity: 'high',
          ymin: 360,
          xmin: 760,
          ymax: 468,
          xmax: 946,
        },
        {
          label: 'Written Amount Mismatch',
          reason: 'Written amount represents 10x lower value than courtesy box',
          severity: 'high',
          ymin: 525,
          xmin: 45,
          ymax: 605,
          xmax: 875,
        },
      );
      insights.push({
        signal: 'Semantic Amount Mismatch',
        severity: 'high',
        confidence: 0.98,
        explanation: `Courtesy numeric box ($${numericAmount.toLocaleString()}) disagrees with legal written amount ("${writtenAmount}").`,
      });
    } else if (kind === 2) {
      defectType = 'signature_forgery';
      fraudCategory = 'Signature Forgery';
      boundingBoxes.push({
        label: 'Broken Signature Stroke',
        reason: 'Discontinuous pen pressure & traced vector cadence',
        severity: 'high',
        ymin: 675,
        xmin: 610,
        ymax: 795,
        xmax: 925,
      });
      insights.push({
        signal: 'Signature Stroke Anomaly',
        severity: 'high',
        confidence: 0.91,
        explanation:
          'Authorized signatory line exhibits segmented, low-velocity hesitation strokes inconsistent with account history.',
      });
    } else if (kind === 3) {
      defectType = 'micr_tampering';
      fraudCategory = 'MICR Tampering';
      boundingBoxes.push({
        label: 'MICR Baseline Skew',
        reason: 'Routing/account MICR line shifted 1.3deg from standard E-13B band',
        severity: 'high',
        ymin: 845,
        xmin: 45,
        ymax: 935,
        xmax: 955,
      });
      insights.push({
        signal: 'MICR Encoding Alignment Drift',
        severity: 'high',
        confidence: 0.89,
        explanation:
          'Magnetic ink character line deviates from ANSI X9.100-20 baseline coordinates and exhibits non-standard kerning.',
      });
    } else {
      defectType = 'counterfeit_template';
      fraudCategory = 'Counterfeit Template';
      boundingBoxes.push(
        {
          label: 'Counterfeit Stock Tint',
          reason: 'Paper substrate luminance & border pattern deviate from bank template',
          severity: 'high',
          ymin: 40,
          xmin: 25,
          ymax: 210,
          xmax: 480,
        },
        {
          label: 'Unverified Routing Header',
          reason: 'Micro-print guilloché grid density below threshold',
          severity: 'medium',
          ymin: 845,
          xmin: 45,
          ymax: 935,
          xmax: 955,
        },
      );
      insights.push({
        signal: 'Template & Paper Substrate Mismatch',
        severity: 'high',
        confidence: 0.93,
        explanation:
          'Cheque stock background fails bank guilloché frequency verification and issuer header typography checks.',
      });
    }
  } else if (bucket < 192) {
    finalStatus = 'false_positive';
    aiPrediction = 'fraud';
    fraudScore = Number((0.68 + ((index % 10) * 0.015)).toFixed(3));
    defectType = index % 2 === 0 ? 'scan_noise_skew' : 'messy_high_value';
    fraudCategory = 'Scan Noise / High Value';
    boundingBoxes.push({
      label:
        defectType === 'scan_noise_skew'
          ? 'Feeder Skew / Scan Artifacts'
          : 'High-Value Signature Variance',
      reason:
        defectType === 'scan_noise_skew'
          ? 'Minor scanner rotation (-1.2deg) triggered strict layout threshold'
          : 'Heavy pen pressure on high-value disbursement verified authentic',
      severity: 'medium',
      ymin: defectType === 'scan_noise_skew' ? 120 : 665,
      xmin: defectType === 'scan_noise_skew' ? 40 : 600,
      ymax: defectType === 'scan_noise_skew' ? 280 : 795,
      xmax: defectType === 'scan_noise_skew' ? 540 : 920,
    });
    insights.push({
      signal:
        defectType === 'scan_noise_skew'
          ? 'Scanner Skew & Speckle Noise'
          : 'Above-Average Disbursement Velocity',
      severity: 'medium',
      confidence: 0.72,
      explanation:
        defectType === 'scan_noise_skew'
          ? 'Slight branch scanner skew produced false-positive edge artifacts; numeric and written amounts match.'
          : 'Amount exceeded historical customer mean, but callback verification confirmed valid commercial invoice.',
    });
  } else {
    finalStatus = 'legitimate';
    aiPrediction = 'legitimate';
    fraudScore = Number((0.05 + ((index % 15) * 0.015)).toFixed(3));
    fraudCategory = 'None';
    insights.push({
      signal: 'Cross-Field Consistency Verified',
      severity: 'low',
      confidence: 0.98,
      explanation:
        'Numeric amount, written words, payee, signature continuity, and MICR baseline passed all automated checks.',
    });
  }

  return {
    spec: {
      caseId,
      chequeNumber,
      accountNumber: customer.acct,
      bankBranch: branch,
      customerName: customer.name,
      payeeName: payee,
      numericAmount,
      writtenAmount,
      chequeDate,
      micrCode,
      defectType,
      boundingBoxes,
    },
    finalStatus,
    aiPrediction,
    fraudScore,
    fraudCategory,
    insights,
    daysAgo,
  };
}

export async function ensureSeededDataset(forceReset = false): Promise<{
  seededCases: number;
  demoSamplesCount: number;
  incomingBatchCount: number;
}> {
  if (forceReset) {
    await db.delete(caseAuditLogs);
    await db.delete(apiLogs);
    await db.delete(chequeCases);
  }

  // 1. Seed users idempotently
  for (const u of SEED_ANALYSTS) {
    await db
      .insert(users)
      .values({
        uid: u.uid,
        username: u.username,
        email: u.email,
        role: u.role,
        isActive: true,
      })
      .onConflictDoNothing({ target: users.uid });
  }

  const allUsers = await db.select().from(users);
  const analystRows = allUsers.filter((u) => u.role === 'analyst');
  const adminRow = allUsers.find((u) => u.role === 'admin') ?? allUsers[0];

  // 2. Seed default system_settings idempotently
  const defaultSettings = [
    {
      settingKey: 'image_storage_dir',
      settingValue: 'data/cheques',
      description: 'Base filesystem directory for original and annotated cheque images',
    },
    {
      settingKey: 'save_annotated_images',
      settingValue: 'true',
      description: 'Automatically render and persist red bounding-box annotated PNG images',
    },
    {
      settingKey: 'risk_score_threshold',
      settingValue: '0.75',
      description: 'Risk score threshold (0.00 - 1.00) above which cheques escalate as Fraud',
    },
    {
      settingKey: 'duplicate_hamming_threshold',
      settingValue: '6',
      description: 'Maximum 64-bit dHash Hamming distance to classify an image as duplicate',
    },
    {
      settingKey: 'webhook_url',
      settingValue: '',
      description: 'Optional outbound alert webhook URL for high-risk fraud events',
    },
  ];

  for (const s of defaultSettings) {
    await db
      .insert(systemSettings)
      .values({
        settingKey: s.settingKey,
        settingValue: s.settingValue,
        description: s.description,
        updatedBy: adminRow?.id,
      })
      .onConflictDoNothing({ target: systemSettings.settingKey });
  }

  // Check if cases already exist
  const [{ value: existingCount }] = await db
    .select({ value: count() })
    .from(chequeCases);

  const baseDir = path.resolve(process.cwd(), 'data/cheques');
  const origDir = path.join(baseDir, 'original');
  const annDir = path.join(baseDir, 'annotated');
  const demoSamplesDir = path.resolve(process.cwd(), 'demo_samples');
  const incomingDir = path.resolve(process.cwd(), 'data/incoming_cheques');

  await Promise.all([
    fs.mkdir(origDir, { recursive: true }),
    fs.mkdir(annDir, { recursive: true }),
    fs.mkdir(demoSamplesDir, { recursive: true }),
    fs.mkdir(incomingDir, { recursive: true }),
  ]);

  const TOTAL_CASES = 524;

  if (existingCount >= TOTAL_CASES && !forceReset) {
    const sampleFiles = await fs.readdir(demoSamplesDir).catch(() => []);
    const incomingFiles = await fs.readdir(incomingDir).catch(() => []);
    return {
      seededCases: existingCount,
      demoSamplesCount: sampleFiles.length,
      incomingBatchCount: incomingFiles.length,
    };
  }

  // Generate first 60 PNGs + compute hashes upfront; remaining synthetic records use fast deterministic dHash + lazy on-demand PNG render
  const EAGER_PNG_COUNT = 60;
  const rowsToInsert: Array<typeof chequeCases.$inferInsert> = [];
  const auditLogsToInsert: Array<typeof caseAuditLogs.$inferInsert> = [];

  for (let i = 0; i < TOTAL_CASES; i++) {
    const built = buildSpecForIndex(i);
    const { spec } = built;
    const customer = CUSTOMERS[i % CUSTOMERS.length];
    const fileName = `${spec.caseId}.png`;
    const origRel = `original/${fileName}`;
    const annRel = `annotated/${fileName}`;

    let imageHash = `a${String(i).padStart(15, '0')}`;

    if (i < EAGER_PNG_COUNT) {
      const { original, annotated } = await renderSyntheticChequePng(spec);
      imageHash = await computeDifferenceHash(original);
      await fs.writeFile(path.join(baseDir, origRel), original);
      await fs.writeFile(path.join(baseDir, annRel), annotated);
    }

    const reviewer =
      built.finalStatus === 'fraud'
        ? null
        : analystRows[i % Math.max(1, analystRows.length)] ?? adminRow;

    const createdAt = new Date(Date.now() - built.daysAgo * 86400 * 1000 - (i % 24) * 3600 * 1000);

    // Mark 12 true positives as duplicate deposits of earlier cases
    const isDuplicate = built.finalStatus === 'true_positive' && i % 11 === 0 && i > 0;
    const duplicateOfCaseId = isDuplicate
      ? `CHK-2026-${String(i - 10).padStart(4, '0')}`
      : null;

    rowsToInsert.push({
      caseId: spec.caseId,
      chequeNumber: spec.chequeNumber,
      accountNumber: spec.accountNumber,
      bankBranch: spec.bankBranch,
      customerName: spec.customerName,
      customerId: customer.id,
      payeeName: spec.payeeName,
      numericAmount: spec.numericAmount,
      writtenAmount: spec.writtenAmount,
      chequeDate: spec.chequeDate,
      micrCode: spec.micrCode,
      fraudScore: built.fraudScore,
      aiPrediction: built.aiPrediction,
      finalStatus: built.finalStatus,
      fraudCategory: isDuplicate ? 'Duplicate Deposit' : built.fraudCategory,
      isDuplicate,
      duplicateOfCaseId,
      imageHash,
      originalImagePath: origRel,
      annotatedImagePath: annRel,
      aiInsightsJson: JSON.stringify(built.insights),
      boundingBoxesJson: JSON.stringify(spec.boundingBoxes),
      customerMetaJson: JSON.stringify({
        customer_id: customer.id,
        account_age_days: 365 + (i % 1400),
        avg_cheque_amount: Number((spec.numericAmount * 0.72).toFixed(2)),
        payee_history: i % 3 === 0 ? 'Recurring Vendor' : 'First-Time Payee',
      }),
      ingestionSource: 'seed',
      reviewedBy: reviewer?.id ?? null,
      reviewerName: reviewer?.username ?? null,
      createdAt,
      updatedAt: createdAt,
    });

    if (reviewer && (built.finalStatus === 'true_positive' || built.finalStatus === 'false_positive')) {
      auditLogsToInsert.push({
        caseId: spec.caseId,
        changedBy: reviewer.id,
        changedByName: reviewer.username,
        previousStatus: 'fraud',
        newStatus: built.finalStatus,
        explanation:
          built.finalStatus === 'true_positive'
            ? 'Confirmed discrepancy via forensic review and issuer callback verification.'
            : 'Verified legitimate issuance with account holder; cleared false-positive escalation.',
        changedAt: new Date(createdAt.getTime() + 2 * 3600 * 1000),
      });
    }
  }

  // Insert in chunks of 100
  for (let i = 0; i < rowsToInsert.length; i += 100) {
    await db
      .insert(chequeCases)
      .values(rowsToInsert.slice(i, i + 100))
      .onConflictDoNothing({ target: chequeCases.caseId });
  }

  if (auditLogsToInsert.length > 0) {
    for (let i = 0; i < auditLogsToInsert.length; i += 100) {
      await db.insert(caseAuditLogs).values(auditLogsToInsert.slice(i, i + 100));
    }
  }

  // 3. Generate 15 standalone demo_samples/ images (including 2 deliberate duplicates of CHK-2026-0001 and CHK-2026-0006)
  for (let s = 0; s < 15; s++) {
    let spec: SyntheticChequeSpec;
    let fileLabel: string;

    if (s === 13) {
      // Exact visual duplicate of CHK-2026-0001
      spec = buildSpecForIndex(0).spec;
      fileLabel = `sample_14_duplicate_of_CHK-2026-0001.png`;
    } else if (s === 14) {
      // Exact visual duplicate of CHK-2026-0006
      spec = buildSpecForIndex(5).spec;
      fileLabel = `sample_15_duplicate_of_CHK-2026-0006.png`;
    } else {
      const idx = 700 + s;
      const defects: SyntheticChequeSpec['defectType'][] = [
        'amount_alteration',
        'amount_words_mismatch',
        'signature_forgery',
        'micr_tampering',
        'counterfeit_template',
        'none',
        'scan_noise_skew',
        'messy_high_value',
      ];
      const defect = defects[s % defects.length];
      const amt = defect === 'amount_words_mismatch' ? 12500 : 2450 + s * 410;
      const written =
        defect === 'amount_words_mismatch'
          ? 'One Thousand Two Hundred Fifty and 00/100'
          : numberToWordsSimple(amt);
      spec = {
        caseId: `DEMO-${String(s + 1).padStart(2, '0')}`,
        chequeNumber: String(900100 + s),
        accountNumber: CUSTOMERS[s % CUSTOMERS.length].acct,
        bankBranch: BANK_BRANCHES[s % BANK_BRANCHES.length],
        customerName: CUSTOMERS[s % CUSTOMERS.length].name,
        payeeName: PAYEES[s % PAYEES.length],
        numericAmount: amt,
        writtenAmount: written,
        chequeDate: '2026-12-12',
        micrCode: `C${900100 + s}C A021000021A 482910398812C`,
        defectType: defect,
        boundingBoxes: [],
      };
      fileLabel = `sample_${String(s + 1).padStart(2, '0')}_${defect}.png`;
    }

    const { original } = await renderSyntheticChequePng(spec);
    await fs.writeFile(path.join(demoSamplesDir, fileLabel), original);
    if (s < 10) {
      // Also populate data/incoming_cheques/ for immediate Batch Folder Scan demo
      await fs.writeFile(path.join(incomingDir, fileLabel), original);
    }
  }

  // Ensure exact duplicates exist in data/incoming_cheques too
  const dup1 = await renderSyntheticChequePng(buildSpecForIndex(0).spec);
  await fs.writeFile(
    path.join(incomingDir, 'batch_duplicate_CHK-2026-0001.png'),
    dup1.original,
  );

  // Seed initial apiLogs entries for analytics
  await db.insert(apiLogs).values([
    {
      requestId: 'REQ-SEED01',
      caseId: 'CHK-2026-0001',
      clientIp: '10.24.0.14',
      endpoint: '/api/v1/analyze-cheque',
      statusCode: 200,
      processingTimeMs: 412,
    },
    {
      requestId: 'REQ-SEED02',
      caseId: 'CHK-2026-0002',
      clientIp: '10.24.0.19',
      endpoint: '/api/v1/analyze-cheque',
      statusCode: 200,
      processingTimeMs: 389,
    },
  ]);

  return {
    seededCases: TOTAL_CASES,
    demoSamplesCount: 15,
    incomingBatchCount: 11,
  };
}

export async function ensureCaseImagesExist(caseId: string): Promise<void> {
  const match = caseId.match(/^CHK-2026-(\d{4})$/);
  if (!match) return;
  const idx = parseInt(match[1], 10) - 1;
  if (idx < 0 || idx >= 524) return;

  const baseDir = path.resolve(process.cwd(), 'data/cheques');
  const origPath = path.join(baseDir, 'original', `${caseId}.png`);
  const annPath = path.join(baseDir, 'annotated', `${caseId}.png`);

  try {
    await fs.access(origPath);
    await fs.access(annPath);
    return;
  } catch {
    const built = buildSpecForIndex(idx);
    const { original, annotated } = await renderSyntheticChequePng(built.spec);
    await fs.mkdir(path.dirname(origPath), { recursive: true });
    await fs.mkdir(path.dirname(annPath), { recursive: true });
    await fs.writeFile(origPath, original);
    await fs.writeFile(annPath, annotated);
    await db
      .update(chequeCases)
      .set({ imageHash: await computeDifferenceHash(original) })
      .where(eq(chequeCases.caseId, caseId));
  }
}
