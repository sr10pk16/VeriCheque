export type CaseStatus = 'fraud' | 'true_positive' | 'false_positive' | 'legitimate';

export interface DbUser {
  id: number;
  uid: string;
  username: string;
  email: string;
  role: 'admin' | 'analyst';
  isActive: boolean;
  createdAt: string;
}

export interface BoundingBox {
  label: string;
  reason: string;
  severity: 'high' | 'medium' | 'low';
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
}

export interface InsightItem {
  signal: string;
  severity: 'high' | 'medium' | 'low';
  confidence: number;
  explanation: string;
}

export interface ChequeCase {
  id: number;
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
  finalStatus: CaseStatus;
  fraudCategory: string;
  isDuplicate: boolean;
  duplicateOfCaseId: string | null;
  imageHash: string;
  originalImagePath: string;
  annotatedImagePath: string;
  aiInsightsJson: string;
  boundingBoxesJson: string;
  customerMetaJson: string;
  ingestionSource: string;
  reviewedBy: number | null;
  reviewerName: string | null;
  createdAt: string;
  updatedAt: string;
  insights?: InsightItem[];
  boundingBoxes?: BoundingBox[];
  customerMeta?: Record<string, unknown>;
  originalImageUrl?: string;
  annotatedImageUrl?: string;
}

export interface AuditLogEntry {
  id: number;
  caseId: string;
  changedBy: number;
  changedByName: string;
  previousStatus: string;
  newStatus: string;
  explanation: string;
  changedAt: string;
}

export interface DashboardPayload {
  kpis: {
    totalProcessed: number;
    fraudDetectedCount: number;
    fraudRatePct: number;
    fraudValuePrevented: number;
    falsePositiveRatePct: number;
    truePositivePrecisionPct: number;
    pendingReviews: number;
    duplicateCount: number;
  };
  dailyTrends: Array<{
    date: string;
    clean: number;
    fraud: number;
    falsePositive: number;
  }>;
  fraudCategories: Array<{ category: string; count: number }>;
  riskDistribution: Array<{ range: string; count: number }>;
  recentEscalations: Array<{
    caseId: string;
    chequeNumber: string;
    payeeName: string;
    numericAmount: number;
    fraudScore: number;
    finalStatus: CaseStatus;
    fraudCategory: string;
    isDuplicate: boolean;
    createdAt: string;
  }>;
}
