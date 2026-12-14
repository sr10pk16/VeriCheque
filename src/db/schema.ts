import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  username: text('username').notNull(),
  email: text('email').notNull(),
  role: text('role').notNull().default('analyst'), // 'admin' | 'analyst'
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const chequeCases = pgTable('cheque_cases', {
  id: serial('id').primaryKey(),
  caseId: text('case_id').notNull().unique(), // e.g., CHK-2026-0001
  chequeNumber: text('cheque_number').notNull(),
  accountNumber: text('account_number').notNull(),
  bankBranch: text('bank_branch').notNull().default('Meridian Reserve — HQ'),
  customerName: text('customer_name').notNull(),
  customerId: text('customer_id').notNull(),
  payeeName: text('payee_name').notNull(),
  numericAmount: doublePrecision('numeric_amount').notNull(),
  writtenAmount: text('written_amount').notNull(),
  chequeDate: text('cheque_date').notNull(),
  micrCode: text('micr_code').notNull(),
  fraudScore: doublePrecision('fraud_score').notNull(), // 0.0 - 1.0
  aiPrediction: text('ai_prediction').notNull(), // 'fraud' | 'legitimate'
  finalStatus: text('final_status').notNull(), // 'true_positive' | 'false_positive' | 'fraud' | 'legitimate'
  fraudCategory: text('fraud_category').notNull().default('None'),
  isDuplicate: boolean('is_duplicate').notNull().default(false),
  duplicateOfCaseId: text('duplicate_of_case_id'),
  imageHash: text('image_hash').notNull(),
  originalImagePath: text('original_image_path').notNull(),
  annotatedImagePath: text('annotated_image_path').notNull(),
  aiInsightsJson: text('ai_insights_json').notNull(),
  boundingBoxesJson: text('bounding_boxes_json').notNull(),
  customerMetaJson: text('customer_meta_json').notNull().default('{}'),
  ingestionSource: text('ingestion_source').notNull().default('seed'), // 'upload' | 'batch_scan' | 'api' | 'seed'
  reviewedBy: integer('reviewed_by').references(() => users.id),
  reviewerName: text('reviewer_name'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const caseAuditLogs = pgTable('case_audit_logs', {
  id: serial('id').primaryKey(),
  caseId: text('case_id')
    .notNull()
    .references(() => chequeCases.caseId, { onDelete: 'cascade' }),
  changedBy: integer('changed_by')
    .notNull()
    .references(() => users.id),
  changedByName: text('changed_by_name').notNull(),
  previousStatus: text('previous_status').notNull(),
  newStatus: text('new_status').notNull(),
  explanation: text('explanation').notNull(),
  changedAt: timestamp('changed_at').defaultNow().notNull(),
});

export const systemSettings = pgTable('system_settings', {
  settingKey: text('setting_key').primaryKey(),
  settingValue: text('setting_value').notNull(),
  description: text('description').notNull(),
  updatedBy: integer('updated_by').references(() => users.id),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const apiLogs = pgTable('api_logs', {
  id: serial('id').primaryKey(),
  requestId: text('request_id').notNull(),
  caseId: text('case_id'),
  clientIp: text('client_ip').notNull(),
  endpoint: text('endpoint').notNull().default('/api/v1/analyze-cheque'),
  statusCode: integer('status_code').notNull(),
  processingTimeMs: integer('processing_time_ms').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  reviewedCases: many(chequeCases),
  auditLogs: many(caseAuditLogs),
}));

export const chequeCasesRelations = relations(chequeCases, ({ one, many }) => ({
  reviewer: one(users, {
    fields: [chequeCases.reviewedBy],
    references: [users.id],
  }),
  auditLogs: many(caseAuditLogs),
}));

export const caseAuditLogsRelations = relations(caseAuditLogs, ({ one }) => ({
  chequeCase: one(chequeCases, {
    fields: [caseAuditLogs.caseId],
    references: [chequeCases.caseId],
  }),
  user: one(users, {
    fields: [caseAuditLogs.changedBy],
    references: [users.id],
  }),
}));
