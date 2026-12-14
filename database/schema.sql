-- VeriCheque Enterprise — Relational Database Schema
-- Primary Runtime: Cloud SQL for PostgreSQL (managed via Drizzle ORM in src/db/schema.ts)
-- Compatible reference DDL with primary keys, foreign keys, indexes, and timestamps.

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'analyst', -- 'admin' | 'analyst'
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS cheque_cases (
  id SERIAL PRIMARY KEY,
  case_id TEXT NOT NULL UNIQUE,
  cheque_number TEXT NOT NULL,
  account_number TEXT NOT NULL,
  bank_branch TEXT NOT NULL DEFAULT 'Meridian Reserve — HQ',
  customer_name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  payee_name TEXT NOT NULL,
  numeric_amount DOUBLE PRECISION NOT NULL,
  written_amount TEXT NOT NULL,
  cheque_date TEXT NOT NULL,
  micr_code TEXT NOT NULL,
  fraud_score DOUBLE PRECISION NOT NULL,
  ai_prediction TEXT NOT NULL, -- 'fraud' | 'legitimate'
  final_status TEXT NOT NULL,  -- 'true_positive' | 'false_positive' | 'fraud' | 'legitimate'
  fraud_category TEXT NOT NULL DEFAULT 'None',
  is_duplicate BOOLEAN NOT NULL DEFAULT FALSE,
  duplicate_of_case_id TEXT,
  image_hash TEXT NOT NULL,
  original_image_path TEXT NOT NULL,
  annotated_image_path TEXT NOT NULL,
  ai_insights_json TEXT NOT NULL,
  bounding_boxes_json TEXT NOT NULL,
  customer_meta_json TEXT NOT NULL DEFAULT '{}',
  ingestion_source TEXT NOT NULL DEFAULT 'seed', -- 'upload' | 'batch_scan' | 'api' | 'seed'
  reviewed_by INTEGER REFERENCES users(id),
  reviewer_name TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_cheque_cases_status ON cheque_cases(final_status);
CREATE INDEX IF NOT EXISTS idx_cheque_cases_hash ON cheque_cases(image_hash);
CREATE INDEX IF NOT EXISTS idx_cheque_cases_created ON cheque_cases(created_at DESC);

CREATE TABLE IF NOT EXISTS case_audit_logs (
  id SERIAL PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cheque_cases(case_id) ON DELETE CASCADE,
  changed_by INTEGER NOT NULL REFERENCES users(id),
  changed_by_name TEXT NOT NULL,
  previous_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  explanation TEXT NOT NULL,
  changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_audit_case_id ON case_audit_logs(case_id);

CREATE TABLE IF NOT EXISTS system_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL,
  description TEXT NOT NULL,
  updated_by INTEGER REFERENCES users(id),
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS api_logs (
  id SERIAL PRIMARY KEY,
  request_id TEXT NOT NULL,
  case_id TEXT,
  client_ip TEXT NOT NULL,
  endpoint TEXT NOT NULL DEFAULT '/api/v1/analyze-cheque',
  status_code INTEGER NOT NULL,
  processing_time_ms INTEGER NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
