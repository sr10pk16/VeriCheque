# VeriCheque Enterprise — AI Cheque Fraud Detection Platform

An end-to-end enterprise cheque fraud detection web application powered by **Google Gemini Vision (`gemini-4-hydrogen`)**, **Sharp pixel forensics & 64-bit perceptual difference hashing (`dHash`)**, **Cloud SQL for PostgreSQL** (via Drizzle ORM), and **Firebase Authentication** with Role-Based Access Control (Admin & Analyst).

## Architecture Overview
- **Server (`server.ts`)**: Express backend running on port `3000`, serving Vite middlewares in development and static `dist/` assets in production.
- **AI & Computer Vision (`src/lib/gemini-cheque.ts`, `src/lib/cheque-forensics.ts`, `src/lib/cheque-pipeline.ts`)**:
  - Extracts Payee, Numeric Amount, Written Amount, Date, Cheque Number, Account Number, and MICR line using `@google/genai`.
  - Computes 64-bit perceptual `dHash` and Error-Level-style recompression variance via `sharp` to catch exact and near-duplicate cheque deposits.
  - Composites crisp red bounding-box discrepancy overlays onto saved PNG images.
- **Database (`src/db/schema.ts`, `database/schema.sql`)**: Cloud SQL PostgreSQL tables (`users`, `cheque_cases`, `case_audit_logs`, `system_settings`, `api_logs`) managed via Drizzle ORM (`src/db/drizzle.config.ts`).
- **Frontend (`src/`)**: React + Tailwind CSS dashboard featuring:
  - Dedicated Analyst (`/login`) and System Admin (`/admin/login`) Google Sign-In portals.
  - **Executive Overview Dashboard (`/dashboard`)**: KPI cards, 14-day trend chart, fraud category breakdown, risk histogram, and recent escalations.
  - **Granular Case Explorer (`/analytics`)**: Multi-dimensional filtering, sorting, and pagination across 524+ synthetic cases.
  - **Visual Case Inspector (`/cases/:caseId`)**: Side-by-side/toggleable Original vs. Red-Boxed Annotated scan viewer with zoom, AI insights, interactive flag override, and audit history.
  - **Admin Control Center (`/admin`)**: Single Cheque Upload, Batch Folder Scan (`data/incoming_cheques` / `demo_samples`), external REST API (`/api/v1/analyze-cheque`) with API key rotation & playground, System Settings, User Management, and Direct Case Override Console.

## Quick Commands
- `npm run dev` — Start Express + Vite dev server on port 3000
- `npm run seed` — Seed 524 synthetic cheque records, 1 Admin + 5 Analyst profiles, 15 `demo_samples/` PNGs, and 11 `data/incoming_cheques/` PNGs
- `npm run build` — Build frontend bundle for production
- `npm run start` — Start production Express server

## Deployment
- **Docker**: `docker compose up --build`
- **Google Cloud Run**: `./deploy_gcp.sh`
- **Demo Video Walkthrough**: `python scripts/record_demo.py`
