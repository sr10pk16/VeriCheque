# AI Cheque Fraud Detection Demo Web Application — Complete Project Specification & Context

## 1. Project Overview & Objective
Build an end-to-end **AI Cheque Fraud Detection Demo Web Application** designed for enterprise banking/financial operations demonstrations. The system detects counterfeit, altered, forged, and duplicate cheques using multimodal AI and computer vision, overlays visual red bounding-box annotations on suspicious areas, stores structured records and images in MySQL, and provides multi-level analytics with human-in-the-loop review workflows.

---

## 2. Recommended Tech Stack & Architecture
* **Backend & API**: Python 3.11+ with **FastAPI** (handles REST API, authentication, file ingestion, ML inference orchestration, and MySQL persistence).
* **Frontend UI**: **HTML5 + Tailwind CSS + Alpine.js / Vanilla JS + Chart.js** (or React + Tailwind) styled with a modern **Glassmorphism palette** (`backdrop-filter: blur()`, translucent frosted cards, subtle borders, dark/slate gradient canvas, and clean geometric sans-serif typography like Inter / Plus Jakarta Sans).
* **Database**: **MySQL 8.0+** with SQLAlchemy / PyMySQL.
* **AI & Computer Vision Pipeline**:
  * **Primary Multimodal Reasoning & OCR**: **Google Gemini 2.5 Flash** (`google-genai` SDK) for structured field extraction (Payee, Numeric Amount, Written Amount, Date, Cheque Number, MICR line, Signature presence), cross-field consistency checks, and natural-language fraud explanations + normalized bounding box coordinates `[ymin, xmin, ymax, xmax]`.
  * **Image Forensics & Markup**: **OpenCV (`cv2`) + Pillow (`PIL`)** for pixel-level ELA (Error Level Analysis) / ink density variance checks, perceptual hashing (`imagehash`) for duplicate detection, and rendering crisp **red bounding boxes** with labels onto a saved annotated copy of each cheque.
  * **Why this hybrid stack over legacy OCR-only pipelines**: Traditional OCR-only tools miss semantic mismatches (e.g., "$5,000" vs "Five hundred dollars"), layout tampering, and altered digits. Combining Gemini Vision's multimodal reasoning with OpenCV pixel forensics and perceptual hashing delivers accurate bounding boxes, human-readable audit insights, and deterministic duplicate detection without brittle template rules.
* **Deployment & Demo Automation**:
  * **Containerization**: `Dockerfile` + `docker-compose.yml` (FastAPI app + MySQL 8.0 + volume mounts).
  * **Cloud Hosting**: Google Cloud Run deployment script (`deploy_gcp.sh`) with Cloud SQL / containerized MySQL configuration.
  * **Video Walkthrough**: Automated **Playwright (`playwright` Python)** script that logs in, navigates all dashboards, inspects a flagged cheque, overrides a flag, runs an admin batch scan, and records a clean `.mp4` demo video.

---

## 3. Core Functional Requirements

### A. Authentication & Role-Based Access Control (RBAC)
* **User Login Page (`/login`)**: Dedicated login portal for standard fraud analysts.
* **Admin Login Page (`/admin/login`)**: Separate login portal for system administrators.
* **Pre-seeded Accounts**:
  * **1 Admin Account**: Full access to all dashboards, system configuration, user management, ingestion pipelines, and case overrides.
  * **5 Standard User Accounts**: Read/write access to dashboards, drill-down views, cheque inspection, and flag status updates (with audit trail logging).

### B. Multi-Level Analytics & Webapp Pages
1. **Page 1 — Executive Overview Dashboard (`/dashboard`)**:
   * **Top KPI Cards**: Total Cheques Processed, Fraud Detected (Count & % Rate), Total Fraud Value Prevented ($), False Positive Rate (%), True Positive Precision (%), Pending Analyst Reviews.
   * **Trend Visualizations**:
     * Time-series trend chart (Daily/Weekly volume of Clean vs. Fraud vs. False Positives).
     * Fraud Category Breakdown (Amount Alteration, Signature Forgery, Counterfeit Template, Duplicate Deposit, MICR Tampering).
     * Risk Score Distribution histogram.
2. **Page 2 — Granular Analytics & Case Explorer (`/analytics`)**:
   * Multi-dimensional filtering by **Date Range, Classification Status (`Fraud / Fake`, `True Positive`, `False Positive`, `Clean`), Risk Score Threshold, Bank/Branch, Amount Range, and Reviewer**.
   * Paginated, sortable data table displaying `Case ID`, Cheque Number, Payee, Amount, AI Risk Score (0–100), Current Flag Status, Detection Timestamp, and quick action links.
3. **Page 3 — Cheque Drill-Down & Visual Inspector (`/cases/{case_id}`)**:
   * **Side-by-Side / Toggleable Image Viewer**: Original uploaded cheque image vs. **AI-Annotated Image with Red Bounding Boxes** highlighting exact discrepancy regions (with zoom/pan).
   * **Structured Case Details**: `Case ID`, Account Number, Cheque Number, Extracted Numeric Amount, Extracted Written Amount, Payee, Issue Date, MICR Code, Customer Metadata.
   * **AI Insights & Explainability Panel**: Bullet-point breakdown of why the cheque was flagged as `Fraud/Fake`, `True Positive`, or `False Positive`, confidence scores per signal, and forensic check results.
   * **Interactive Flag Override Control**: Dropdown + mandatory explanation note allowing the user/admin to change the flag value (`Fraud`, `True Positive`, `False Positive`, `Legitimate`) and immediately persist the update + audit log to MySQL.

### C. Admin Portal (`/admin`)
Comprehensive control center with sensible defaults and the following modules:
1. **Ingestion Option 1 — Single Cheque Upload**:
   * Upload a single cheque image (+ optional customer JSON/form metadata), run real-time AI inference, display red-boxed image + insights immediately, and optionally save to MySQL & disk.
2. **Ingestion Option 2 — Batch Folder / Location Scan**:
   * Input a local/server directory path (e.g., `./data/incoming_cheques/`).
   * Scans all cheque images in the directory, detects **exact and near-duplicate cheques** (highlighting duplicates clearly in the UI), runs fraud analysis, stores results (if auto-save is enabled), and triggers a **completion alert banner/modal** prompting the admin for next actions.
3. **Ingestion Option 3 — External REST API Integration (`/api/v1/analyze-cheque`)**:
   * Plug-and-play `POST` endpoint (`multipart/form-data` or Base64 JSON) accepting the cheque image + customer details (`customer_id`, `account_age_days`, `avg_cheque_amount`, `payee_history`).
   * Analyzes the cheque, draws red bounding boxes on discrepancies, optionally stores image + metadata in MySQL, and returns a clean JSON response (`case_id`, `flag_category`, `risk_score`, `discrepancies`, `insights`, `annotated_image_url`).
   * Admin UI includes an interactive API playground, API key management, and cURL/Python integration snippets.
4. **Admin Configuration & Controls (with Defaults)**:
   * **System Settings**: Default image storage directory, annotated image save toggle (`ON` by default), risk score alert threshold (`0.75` default), duplicate sensitivity threshold, and API endpoint/webhook URL configuration.
   * **User Management**: Create/activate/deactivate the 5 analyst users and manage role permissions.
   * **Direct Case Approval & Override Console**: Search by `Case ID`, inspect current AI/analyst status, override the classification result with an official approval/audit explanation, and update backend MySQL tables directly.

---

## 4. MySQL Database Schema Design
Create `database/schema.sql` with proper primary keys, foreign keys, indexes, and timestamps:
1. `users`: `id`, `username`, `email`, `password_hash`, `role` (`admin` | `analyst`), `is_active`, `created_at`.
2. `cheque_cases`: `case_id` (e.g., `CHK-2026-0001`), `cheque_number`, `account_number`, `customer_name`, `customer_id`, `payee_name`, `numeric_amount`, `written_amount`, `cheque_date`, `micr_code`, `fraud_score`, `ai_prediction` (`fraud` | `legitimate`), `final_status` (`true_positive` | `false_positive` | `fraud` | `legitimate`), `fraud_category`, `is_duplicate`, `duplicate_of_case_id`, `image_hash`, `original_image_path`, `annotated_image_path`, `ai_insights_json`, `bounding_boxes_json`, `ingestion_source` (`upload` | `batch_scan` | `api` | `seed`), `reviewed_by`, `created_at`, `updated_at`.
3. `case_audit_logs`: `id`, `case_id` (FK -> `cheque_cases.case_id`), `changed_by` (FK -> `users.id`), `previous_status`, `new_status`, `explanation`, `changed_at`.
4. `system_settings`: `setting_key`, `setting_value`, `description`, `updated_by`, `updated_at`.
5. `api_logs`: `id`, `request_id`, `case_id`, `client_ip`, `status_code`, `processing_time_ms`, `created_at`.

---

## 5. Synthetic Dataset & Demo Media Generation
1. **Synthetic Dataset Generator Script (`scripts/generate_dataset.py`)**:
   * Generates **520+ realistic synthetic cheque images** using Pillow (bank header, routing/MICR font line, date, payee, numeric box, written amount line, signature stroke, watermarks/grid background).
   * Injects realistic visual & semantic defects across balanced classes:
     * **True Positives (TP)**: Altered digits with mismatched font/ink, amount vs. words mismatch, forged/missing signatures, counterfeit MICR codes, and duplicate cheque numbers.
     * **False Positives (FP)**: Legitimate cheques with messy handwriting, slight skew/scan noise, or unusually high one-off amounts flagged by strict rules but verified valid.
     * **Fraud / Unreviewed Fake**: High-confidence synthetic frauds awaiting review.
     * **Legitimate / Clean**: Valid cheques with consistent fields and signatures.
   * Automatically draws red bounding boxes on the annotated versions, populates all 520+ records into MySQL, and generates **15 extra standalone cheque images** in `demo_samples/` (including deliberate duplicates) ready for live upload, folder scan, and API testing.
2. **Demo Video Recording Script (`scripts/record_demo.py`)**:
   * Uses Python `playwright` with `record_video_dir` to automatically walk through Login -> Executive Dashboard -> Analytics Filter -> Cheque Drill-Down & Flag Override -> Admin Batch Scan (with Duplicate Alert) -> Admin API Test, saving a ready-to-share `.mp4` walkthrough.

---

## 6. Execution Prompt to Run Locally with Gemini
Paste this prompt into Gemini CLI / Google AI Studio / your local coding assistant along with this file to generate the complete codebase:

> "Using the attached `ai_cheque_fraud_demo_context.md` specification, generate the complete, runnable project directory structure including:
> 1. `database/schema.sql` and `database/seed.py` (creating 1 admin, 5 analyst users, and default settings).
> 2. `scripts/generate_dataset.py` to generate 520+ synthetic cheque images (TP, FP, Fraud, Clean) with red-box annotations in MySQL plus 15 test images in `demo_samples/`.
> 3. `app/main.py` (FastAPI backend with RBAC auth, Gemini 2.5 Flash Vision + OpenCV fraud pipeline, duplicate hashing, REST API `/api/v1/analyze-cheque`, and admin override endpoints).
> 4. `frontend/` templates and static assets with a polished Glassmorphism UI covering Executive KPIs, Granular Analytics, Case Drill-Down Inspector with red bounding boxes & flag overrides, User/Admin Logins, and the 3-option Admin Portal.
> 5. `Dockerfile`, `docker-compose.yml`, `deploy_gcp.sh` (for Google Cloud Run deployment), `scripts/record_demo.py`, and `README.md` with step-by-step setup instructions."
