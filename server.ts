import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  lte,
  or,
  sql,
} from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  apiLogs,
  caseAuditLogs,
  chequeCases,
  systemSettings,
  users,
} from './src/db/schema.ts';
import {
  createAnalystAccount,
  listAllUsers,
  updateUserAccess,
} from './src/db/users.ts';
import {
  getSystemSettingsMap,
  processChequePipeline,
} from './src/lib/cheque-pipeline.ts';
import {
  ensureCaseImagesExist,
  ensureSeededDataset,
} from './src/lib/seed-dataset.ts';
import {
  hashApiKey,
  requireAdmin,
  requireApiKeyOrAuth,
  requireAuth,
  type AuthRequest,
} from './src/middleware/auth.ts';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '15mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only PNG, JPEG, and WebP cheque images are supported.'));
    }
  },
});

const VALID_STATUSES = new Set([
  'fraud',
  'true_positive',
  'false_positive',
  'legitimate',
]);

function resolveConfinedPath(baseDir: string, ...segments: string[]): string | null {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, ...segments);
  if (
    resolvedTarget !== resolvedBase &&
    !resolvedTarget.startsWith(resolvedBase + path.sep)
  ) {
    return null;
  }
  return resolvedTarget;
}

// Health endpoint (no DB probe on load)
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'vericheque-enterprise' });
});

// Current user profile & lazy first-run seed check
app.get('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const [{ value: caseCount }] = await db
      .select({ value: count() })
      .from(chequeCases);
    if (caseCount === 0) {
      await ensureSeededDataset(false);
    }
    res.json({ user: req.dbUser });
  } catch (error) {
    console.error('Failed to load user profile:', error);
    res.status(500).json({ error: 'Failed to load user profile' });
  }
});

// Executive Overview Dashboard KPIs & Trends
app.get('/api/dashboard', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const [{ value: caseCount }] = await db
      .select({ value: count() })
      .from(chequeCases);
    if (caseCount === 0) {
      await ensureSeededDataset(false);
    }

    const allCases = await db
      .select({
        caseId: chequeCases.caseId,
        chequeNumber: chequeCases.chequeNumber,
        payeeName: chequeCases.payeeName,
        numericAmount: chequeCases.numericAmount,
        fraudScore: chequeCases.fraudScore,
        aiPrediction: chequeCases.aiPrediction,
        finalStatus: chequeCases.finalStatus,
        fraudCategory: chequeCases.fraudCategory,
        isDuplicate: chequeCases.isDuplicate,
        createdAt: chequeCases.createdAt,
      })
      .from(chequeCases)
      .orderBy(desc(chequeCases.createdAt));

    const totalProcessed = allCases.length;
    const tpCases = allCases.filter((c) => c.finalStatus === 'true_positive');
    const fpCases = allCases.filter((c) => c.finalStatus === 'false_positive');
    const unreviewedFraud = allCases.filter((c) => c.finalStatus === 'fraud');
    const fraudDetectedCases = allCases.filter(
      (c) => c.finalStatus === 'true_positive' || c.finalStatus === 'fraud',
    );

    const fraudDetectedCount = fraudDetectedCases.length;
    const fraudRatePct =
      totalProcessed > 0
        ? Number(((fraudDetectedCount / totalProcessed) * 100).toFixed(1))
        : 0;

    const fraudValuePrevented = Number(
      fraudDetectedCases
        .reduce((acc, c) => acc + (c.numericAmount || 0), 0)
        .toFixed(2),
    );

    const totalFlaggedByAi = allCases.filter(
      (c) => c.aiPrediction === 'fraud',
    ).length;
    const falsePositiveRatePct =
      totalFlaggedByAi > 0
        ? Number(((fpCases.length / totalFlaggedByAi) * 100).toFixed(1))
        : 0;

    const reviewedFlagged = tpCases.length + fpCases.length;
    const truePositivePrecisionPct =
      reviewedFlagged > 0
        ? Number(((tpCases.length / reviewedFlagged) * 100).toFixed(1))
        : 0;

    // 14-day time-series trend
    const dailyMap = new Map<
      string,
      { date: string; clean: number; fraud: number; falsePositive: number }
    >();
    for (let d = 13; d >= 0; d--) {
      const dt = new Date(Date.now() - d * 86400 * 1000);
      const key = dt.toISOString().slice(0, 10);
      dailyMap.set(key, { date: key, clean: 0, fraud: 0, falsePositive: 0 });
    }
    for (const c of allCases) {
      const key = new Date(c.createdAt).toISOString().slice(0, 10);
      const bucket = dailyMap.get(key);
      if (bucket) {
        if (c.finalStatus === 'false_positive') bucket.falsePositive++;
        else if (
          c.finalStatus === 'true_positive' ||
          c.finalStatus === 'fraud'
        )
          bucket.fraud++;
        else bucket.clean++;
      }
    }

    // Category breakdown
    const catCounts = new Map<string, number>();
    for (const c of fraudDetectedCases) {
      const cat = c.fraudCategory || 'Other';
      catCounts.set(cat, (catCounts.get(cat) ?? 0) + 1);
    }
    const fraudCategories = Array.from(catCounts.entries())
      .map(([category, value]) => ({ category, count: value }))
      .sort((a, b) => b.count - a.count);

    // Risk score histogram (5 buckets)
    const buckets = [
      { range: '0-20', count: 0 },
      { range: '21-40', count: 0 },
      { range: '41-60', count: 0 },
      { range: '61-80', count: 0 },
      { range: '81-100', count: 0 },
    ];
    for (const c of allCases) {
      const score100 = Math.round(c.fraudScore * 100);
      if (score100 <= 20) buckets[0].count++;
      else if (score100 <= 40) buckets[1].count++;
      else if (score100 <= 60) buckets[2].count++;
      else if (score100 <= 80) buckets[3].count++;
      else buckets[4].count++;
    }

    res.json({
      kpis: {
        totalProcessed,
        fraudDetectedCount,
        fraudRatePct,
        fraudValuePrevented,
        falsePositiveRatePct,
        truePositivePrecisionPct,
        pendingReviews: unreviewedFraud.length,
        duplicateCount: allCases.filter((c) => c.isDuplicate).length,
      },
      dailyTrends: Array.from(dailyMap.values()),
      fraudCategories,
      riskDistribution: buckets,
      recentEscalations: fraudDetectedCases.slice(0, 8),
    });
  } catch (error) {
    console.error('Dashboard aggregation failed:', error);
    res.status(500).json({ error: 'Failed to load dashboard metrics' });
  }
});

// Granular Analytics & Case Explorer
app.get('/api/cases', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const q = req.query;
    const page = Math.max(1, Number(q.page ?? 1));
    const pageSize = Math.min(100, Math.max(5, Number(q.pageSize ?? 15)));
    const conditions = [];

    if (typeof q.search === 'string' && q.search.trim()) {
      const term = `%${q.search.trim()}%`;
      conditions.push(
        or(
          ilike(chequeCases.caseId, term),
          ilike(chequeCases.chequeNumber, term),
          ilike(chequeCases.payeeName, term),
          ilike(chequeCases.customerName, term),
        ),
      );
    }

    if (
      typeof q.status === 'string' &&
      q.status !== 'all' &&
      VALID_STATUSES.has(q.status)
    ) {
      conditions.push(eq(chequeCases.finalStatus, q.status));
    }

    if (typeof q.category === 'string' && q.category !== 'all') {
      conditions.push(eq(chequeCases.fraudCategory, q.category));
    }

    if (typeof q.branch === 'string' && q.branch !== 'all') {
      conditions.push(eq(chequeCases.bankBranch, q.branch));
    }

    if (typeof q.reviewer === 'string' && q.reviewer !== 'all') {
      conditions.push(eq(chequeCases.reviewerName, q.reviewer));
    }

    if (q.duplicatesOnly === 'true') {
      conditions.push(eq(chequeCases.isDuplicate, true));
    }

    if (typeof q.minRisk === 'string' && q.minRisk !== '') {
      const val = Number(q.minRisk);
      if (!Number.isNaN(val)) {
        conditions.push(gte(chequeCases.fraudScore, val > 1 ? val / 100 : val));
      }
    }

    if (typeof q.maxRisk === 'string' && q.maxRisk !== '') {
      const val = Number(q.maxRisk);
      if (!Number.isNaN(val)) {
        conditions.push(lte(chequeCases.fraudScore, val > 1 ? val / 100 : val));
      }
    }

    if (typeof q.minAmount === 'string' && q.minAmount !== '') {
      const val = Number(q.minAmount);
      if (!Number.isNaN(val)) conditions.push(gte(chequeCases.numericAmount, val));
    }

    if (typeof q.maxAmount === 'string' && q.maxAmount !== '') {
      const val = Number(q.maxAmount);
      if (!Number.isNaN(val)) conditions.push(lte(chequeCases.numericAmount, val));
    }

    if (typeof q.dateFrom === 'string' && q.dateFrom !== '') {
      conditions.push(gte(chequeCases.createdAt, new Date(q.dateFrom)));
    }

    if (typeof q.dateTo === 'string' && q.dateTo !== '') {
      const endDt = new Date(q.dateTo);
      endDt.setHours(23, 59, 59, 999);
      conditions.push(lte(chequeCases.createdAt, endDt));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const sortDir = q.sortDir === 'asc' ? asc : desc;
    let orderExpr;
    switch (q.sortBy) {
      case 'numericAmount':
        orderExpr = sortDir(chequeCases.numericAmount);
        break;
      case 'fraudScore':
        orderExpr = sortDir(chequeCases.fraudScore);
        break;
      case 'caseId':
        orderExpr = sortDir(chequeCases.caseId);
        break;
      case 'finalStatus':
        orderExpr = sortDir(chequeCases.finalStatus);
        break;
      default:
        orderExpr = sortDir(chequeCases.createdAt);
        break;
    }

    const [{ value: total }] = await db
      .select({ value: count() })
      .from(chequeCases)
      .where(whereClause);

    const rows = await db
      .select()
      .from(chequeCases)
      .where(whereClause)
      .orderBy(orderExpr)
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    // Filter options for UI dropdowns
    const [branches, reviewers] = await Promise.all([
      db
        .selectDistinct({ bankBranch: chequeCases.bankBranch })
        .from(chequeCases),
      db
        .select({ username: users.username })
        .from(users)
        .orderBy(asc(users.username)),
    ]);

    res.json({
      cases: rows,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      filterOptions: {
        branches: branches.map((b) => b.bankBranch),
        reviewers: reviewers.map((r) => r.username),
      },
    });
  } catch (error) {
    console.error('Failed to query cases:', error);
    res.status(500).json({ error: 'Failed to load cases' });
  }
});

// Single Case Drill-Down & Audit History
app.get('/api/cases/:caseId', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const caseId = String(req.params.caseId);
    const rows = await db
      .select()
      .from(chequeCases)
      .where(eq(chequeCases.caseId, caseId))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: `Case ${caseId} not found` });
      return;
    }

    const row = rows[0];
    await ensureCaseImagesExist(caseId);

    const auditLogs = await db
      .select()
      .from(caseAuditLogs)
      .where(eq(caseAuditLogs.caseId, caseId))
      .orderBy(desc(caseAuditLogs.changedAt));

    res.json({
      caseData: {
        ...row,
        insights: JSON.parse(row.aiInsightsJson || '[]'),
        boundingBoxes: JSON.parse(row.boundingBoxesJson || '[]'),
        customerMeta: JSON.parse(row.customerMetaJson || '{}'),
        originalImageUrl: `/api/cheque-images/${row.originalImagePath}`,
        annotatedImageUrl: `/api/cheque-images/${row.annotatedImagePath}`,
      },
      auditLogs,
    });
  } catch (error) {
    console.error('Failed to load case detail:', error);
    res.status(500).json({ error: 'Failed to load case details' });
  }
});

// Interactive Flag Override (Analyst & Admin)
app.patch(
  '/api/cases/:caseId/status',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const caseId = String(req.params.caseId);
      const { newStatus, explanation } = req.body as {
        newStatus?: string;
        explanation?: string;
      };

      if (!newStatus || !VALID_STATUSES.has(newStatus)) {
        res.status(400).json({
          error:
            'Invalid status. Allowed values: fraud, true_positive, false_positive, legitimate',
        });
        return;
      }

      if (!explanation || explanation.trim().length < 5) {
        res.status(400).json({
          error: 'An audit explanation note (at least 5 characters) is required.',
        });
        return;
      }

      const existing = await db
        .select()
        .from(chequeCases)
        .where(eq(chequeCases.caseId, caseId))
        .limit(1);

      if (existing.length === 0) {
        res.status(404).json({ error: `Case ${caseId} not found` });
        return;
      }

      const prevStatus = existing[0].finalStatus;
      const actor = req.dbUser!;

      const [updated] = await db
        .update(chequeCases)
        .set({
          finalStatus: newStatus,
          reviewedBy: actor.id,
          reviewerName: actor.username,
          updatedAt: new Date(),
        })
        .where(eq(chequeCases.caseId, caseId))
        .returning();

      const [auditEntry] = await db
        .insert(caseAuditLogs)
        .values({
          caseId,
          changedBy: actor.id,
          changedByName: actor.username,
          previousStatus: prevStatus,
          newStatus,
          explanation: explanation.trim(),
        })
        .returning();

      res.json({ updatedCase: updated, auditEntry });
    } catch (error) {
      console.error('Flag override failed:', error);
      res.status(500).json({ error: 'Failed to update case status' });
    }
  },
);

// Authenticated, path-confined cheque image streamer
app.get(
  '/api/cheque-images/:folder/:filename',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const folder = String(req.params.folder);
      const filename = String(req.params.filename);

      if (folder !== 'original' && folder !== 'annotated') {
        res.status(400).json({ error: 'Invalid image folder' });
        return;
      }
      if (!/^[a-zA-Z0-9_-]+\.png$/.test(filename)) {
        res.status(400).json({ error: 'Invalid image filename' });
        return;
      }

      const caseId = filename.replace(/\.png$/, '');
      await ensureCaseImagesExist(caseId);

      const settings = await getSystemSettingsMap();
      const baseDir = path.resolve(
        process.cwd(),
        settings.image_storage_dir || 'data/cheques',
      );
      const targetPath = resolveConfinedPath(baseDir, folder, filename);
      if (!targetPath) {
        res.status(403).json({ error: 'Invalid file path' });
        return;
      }

      const fileBuf = await fs.readFile(targetPath);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.send(fileBuf);
    } catch (error) {
      console.error('Image retrieval failed:', error);
      res.status(404).json({ error: 'Cheque image not found' });
    }
  },
);

// Admin: List & load demo_samples for quick live demo testing
app.get(
  '/api/admin/demo-samples',
  requireAuth,
  requireAdmin,
  async (_req: AuthRequest, res: Response) => {
    try {
      const samplesDir = path.resolve(process.cwd(), 'demo_samples');
      const files = (await fs.readdir(samplesDir).catch(() => []))
        .filter((f) => f.endsWith('.png'))
        .sort();
      res.json({ files });
    } catch (error) {
      console.error('Failed to list demo samples:', error);
      res.status(500).json({ error: 'Failed to list demo samples' });
    }
  },
);

app.get(
  '/api/admin/demo-samples/:filename',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const filename = String(req.params.filename);
      if (!/^[a-zA-Z0-9_.-]+\.png$/.test(filename)) {
        res.status(400).json({ error: 'Invalid filename' });
        return;
      }
      const samplesDir = path.resolve(process.cwd(), 'demo_samples');
      const target = resolveConfinedPath(samplesDir, filename);
      if (!target) {
        res.status(403).json({ error: 'Forbidden path' });
        return;
      }
      const buf = await fs.readFile(target);
      res.setHeader('Content-Type', 'image/png');
      res.send(buf);
    } catch {
      res.status(404).json({ error: 'Sample file not found' });
    }
  },
);

// Admin Option 1: Single Cheque Upload & Real-Time Gemini Inference
app.post(
  '/api/admin/analyze-upload',
  requireAuth,
  requireAdmin,
  upload.single('chequeImage'),
  async (req: AuthRequest, res: Response) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Please upload a cheque image file.' });
        return;
      }

      let customerMetadata: Record<string, unknown> = {};
      if (typeof req.body.customerMetadata === 'string' && req.body.customerMetadata.trim()) {
        try {
          customerMetadata = JSON.parse(req.body.customerMetadata);
        } catch {
          res.status(400).json({ error: 'Customer metadata must be valid JSON.' });
          return;
        }
      }

      const saveToDb = req.body.saveToDb !== 'false';

      const result = await processChequePipeline({
        imageBuffer: req.file.buffer,
        mimeType: req.file.mimetype,
        ingestionSource: 'upload',
        customerMetadata,
        saveToDb,
        clientIp: req.ip,
        endpoint: '/api/admin/analyze-upload',
      });

      res.json({ result });
    } catch (error) {
      console.error('Single cheque upload analysis failed:', error);
      const message =
        error instanceof Error ? error.message : 'Cheque analysis failed';
      res.status(500).json({ error: message });
    }
  },
);

// Admin Option 2: Batch Folder / Location Scan with Duplicate Detection
app.post(
  '/api/admin/batch-scan',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const { folderPath, autoSave = true, maxFiles = 12 } = req.body as {
        folderPath?: string;
        autoSave?: boolean;
        maxFiles?: number;
      };

      const requested = (folderPath || 'data/incoming_cheques').trim();
      const workspaceRoot = path.resolve(process.cwd());
      const resolvedDir = resolveConfinedPath(workspaceRoot, requested);

      if (!resolvedDir) {
        res.status(403).json({
          error:
            'Path rejected. Folder path must reside inside the application workspace (e.g., data/incoming_cheques or demo_samples).',
        });
        return;
      }

      const entries = await fs.readdir(resolvedDir, { withFileTypes: true }).catch(() => null);
      if (!entries) {
        res.status(404).json({ error: `Directory not found: ${requested}` });
        return;
      }

      const imageFiles = entries
        .filter(
          (e) =>
            e.isFile() && /\.(png|jpe?g|webp)$/i.test(e.name),
        )
        .map((e) => e.name)
        .sort()
        .slice(0, Math.min(25, Math.max(1, Number(maxFiles))));

      if (imageFiles.length === 0) {
        res.status(400).json({
          error: `No PNG/JPEG/WebP cheque images found in ${requested}`,
        });
        return;
      }

      const results = [];
      let duplicatesDetected = 0;
      let fraudCount = 0;

      for (const fileName of imageFiles) {
        const filePath = resolveConfinedPath(resolvedDir, fileName);
        if (!filePath) continue;
        const buf = await fs.readFile(filePath);
        const ext = path.extname(fileName).toLowerCase();
        const mime =
          ext === '.jpg' || ext === '.jpeg'
            ? 'image/jpeg'
            : ext === '.webp'
              ? 'image/webp'
              : 'image/png';

        const analyzed = await processChequePipeline({
          imageBuffer: buf,
          mimeType: mime,
          ingestionSource: 'batch_scan',
          customerMetadata: { batch_source_file: fileName },
          saveToDb: Boolean(autoSave),
          clientIp: req.ip,
          endpoint: '/api/admin/batch-scan',
        });

        if (analyzed.isDuplicate) duplicatesDetected++;
        if (analyzed.aiPrediction === 'fraud') fraudCount++;
        results.push({ fileName, ...analyzed });
      }

      res.json({
        scannedDirectory: requested,
        totalScanned: results.length,
        duplicatesDetected,
        fraudCount,
        cleanCount: results.length - fraudCount,
        autoSaved: Boolean(autoSave),
        results,
      });
    } catch (error) {
      console.error('Batch folder scan failed:', error);
      const message =
        error instanceof Error ? error.message : 'Batch folder scan failed';
      res.status(500).json({ error: message });
    }
  },
);

// Ingestion Option 3: External Plug-and-Play REST API (/api/v1/analyze-cheque)
app.post(
  '/api/v1/analyze-cheque',
  requireApiKeyOrAuth,
  upload.single('cheque_image'),
  async (req: AuthRequest, res: Response) => {
    try {
      let imageBuffer: Buffer | null = null;
      let mimeType = 'image/png';

      if (req.file) {
        imageBuffer = req.file.buffer;
        mimeType = req.file.mimetype;
      } else if (typeof req.body?.image_base64 === 'string') {
        const rawB64 = req.body.image_base64.replace(
          /^data:image\/[a-zA-Z0-9+.-]+;base64,/,
          '',
        );
        imageBuffer = Buffer.from(rawB64, 'base64');
        if (typeof req.body.mime_type === 'string') {
          mimeType = req.body.mime_type;
        }
      }

      if (!imageBuffer || imageBuffer.length === 0) {
        res.status(400).json({
          error:
            'Provide cheque image as multipart field "cheque_image" or JSON field "image_base64".',
        });
        return;
      }

      const customerMetadata = {
        customer_id: req.body?.customer_id,
        customer_name: req.body?.customer_name,
        account_age_days: req.body?.account_age_days
          ? Number(req.body.account_age_days)
          : undefined,
        avg_cheque_amount: req.body?.avg_cheque_amount
          ? Number(req.body.avg_cheque_amount)
          : undefined,
        payee_history: req.body?.payee_history,
      };

      const saveToDb = req.body?.save_to_db !== false && req.body?.save_to_db !== 'false';

      const analyzed = await processChequePipeline({
        imageBuffer,
        mimeType,
        ingestionSource: 'api',
        customerMetadata,
        saveToDb,
        clientIp: req.ip,
        endpoint: '/api/v1/analyze-cheque',
      });

      res.json({
        case_id: analyzed.caseId,
        flag_category: analyzed.finalStatus,
        fraud_category: analyzed.fraudCategory,
        risk_score: Number((analyzed.fraudScore * 100).toFixed(1)),
        is_duplicate: analyzed.isDuplicate,
        duplicate_of_case_id: analyzed.duplicateOfCaseId,
        extracted_fields: {
          cheque_number: analyzed.chequeNumber,
          account_number: analyzed.accountNumber,
          payee_name: analyzed.payeeName,
          numeric_amount: analyzed.numericAmount,
          written_amount: analyzed.writtenAmount,
          cheque_date: analyzed.chequeDate,
          micr_code: analyzed.micrCode,
        },
        discrepancies: analyzed.boundingBoxes,
        insights: analyzed.insights,
        annotated_image_url: analyzed.annotatedImageUrl,
        processing_time_ms: analyzed.processingTimeMs,
      });
    } catch (error) {
      console.error('External analyze-cheque API failed:', error);
      const message =
        error instanceof Error ? error.message : 'Cheque analysis API error';
      res.status(500).json({ error: message });
    }
  },
);

// Admin Settings, API Key Rotation, Users, Logs & Seed Reset
app.get(
  '/api/admin/settings',
  requireAuth,
  requireAdmin,
  async (_req: AuthRequest, res: Response) => {
    try {
      const rows = await db.select().from(systemSettings);
      const masked = rows.map((r) =>
        r.settingKey === 'external_api_key_hash'
          ? { ...r, settingValue: r.settingValue ? 'configured (SHA-256 hashed)' : 'not configured' }
          : r,
      );
      res.json({ settings: masked });
    } catch (error) {
      console.error('Failed to read settings:', error);
      res.status(500).json({ error: 'Failed to load system settings' });
    }
  },
);

app.put(
  '/api/admin/settings',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const updates = req.body?.settings as Record<string, string> | undefined;
      if (!updates || typeof updates !== 'object') {
        res.status(400).json({ error: 'Invalid settings payload' });
        return;
      }

      const allowedKeys = new Set([
        'image_storage_dir',
        'save_annotated_images',
        'risk_score_threshold',
        'duplicate_hamming_threshold',
        'webhook_url',
      ]);

      for (const [key, val] of Object.entries(updates)) {
        if (!allowedKeys.has(key)) continue;
        await db
          .insert(systemSettings)
          .values({
            settingKey: key,
            settingValue: String(val),
            description: key,
            updatedBy: req.dbUser!.id,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: systemSettings.settingKey,
            set: {
              settingValue: String(val),
              updatedBy: req.dbUser!.id,
              updatedAt: new Date(),
            },
          });
      }

      const refreshed = await db.select().from(systemSettings);
      res.json({ settings: refreshed });
    } catch (error) {
      console.error('Failed to save settings:', error);
      res.status(500).json({ error: 'Failed to update settings' });
    }
  },
);

app.post(
  '/api/admin/api-key/rotate',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const rawKey = `vc_live_${crypto.randomBytes(20).toString('hex')}`;
      const hashed = hashApiKey(rawKey);
      await db
        .insert(systemSettings)
        .values({
          settingKey: 'external_api_key_hash',
          settingValue: hashed,
          description: 'SHA-256 hash of active external REST integration key',
          updatedBy: req.dbUser!.id,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: systemSettings.settingKey,
          set: {
            settingValue: hashed,
            updatedBy: req.dbUser!.id,
            updatedAt: new Date(),
          },
        });
      res.json({ apiKey: rawKey });
    } catch (error) {
      console.error('Failed to rotate API key:', error);
      res.status(500).json({ error: 'Failed to generate API key' });
    }
  },
);

app.get(
  '/api/admin/users',
  requireAuth,
  requireAdmin,
  async (_req: AuthRequest, res: Response) => {
    try {
      const all = await listAllUsers();
      res.json({ users: all });
    } catch (error) {
      console.error('Failed to load users:', error);
      res.status(500).json({ error: 'Failed to load users' });
    }
  },
);

app.post(
  '/api/admin/users',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const { username, email, role } = req.body as {
        username?: string;
        email?: string;
        role?: 'admin' | 'analyst';
      };
      if (!username?.trim() || !email?.trim()) {
        res.status(400).json({ error: 'Username and email are required' });
        return;
      }
      const created = await createAnalystAccount({
        username,
        email,
        role: role === 'admin' ? 'admin' : 'analyst',
      });
      res.status(201).json({ user: created });
    } catch (error) {
      console.error('Failed to create user:', error);
      res.status(500).json({ error: 'Failed to create user account' });
    }
  },
);

app.patch(
  '/api/admin/users/:id',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const userId = Number(req.params.id);
      if (Number.isNaN(userId)) {
        res.status(400).json({ error: 'Invalid user ID' });
        return;
      }
      const { isActive, role } = req.body as {
        isActive?: boolean;
        role?: 'admin' | 'analyst';
      };
      const updates: { isActive?: boolean; role?: 'admin' | 'analyst' } = {};
      if (typeof isActive === 'boolean') updates.isActive = isActive;
      if (role === 'admin' || role === 'analyst') updates.role = role;

      const updated = await updateUserAccess(userId, updates);
      if (!updated) {
        res.status(404).json({ error: 'User not found' });
        return;
      }
      res.json({ user: updated });
    } catch (error) {
      console.error('Failed to update user:', error);
      res.status(500).json({ error: 'Failed to update user' });
    }
  },
);

app.get(
  '/api/admin/api-logs',
  requireAuth,
  requireAdmin,
  async (_req: AuthRequest, res: Response) => {
    try {
      const logs = await db
        .select()
        .from(apiLogs)
        .orderBy(desc(apiLogs.createdAt))
        .limit(25);
      res.json({ logs });
    } catch (error) {
      console.error('Failed to load API logs:', error);
      res.status(500).json({ error: 'Failed to load API logs' });
    }
  },
);

app.post(
  '/api/admin/seed',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const force = Boolean(req.body?.forceReset);
      const summary = await ensureSeededDataset(force);
      res.json({ summary });
    } catch (error) {
      console.error('Dataset seed failed:', error);
      res.status(500).json({ error: 'Dataset seed failed' });
    }
  },
);

// Vite Dev Middleware or Static Production Serve
const PORT = 3000;
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VeriCheque Enterprise server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
