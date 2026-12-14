#!/usr/bin/env bash
set -euo pipefail

PROJECT_ID="${GCP_PROJECT_ID:-$(gcloud config get-value project)}"
REGION="${GCP_REGION:-asia-southeast1}"
SERVICE_NAME="${CLOUD_RUN_SERVICE:-vericheque-enterprise}"
CLOUDSQL_INSTANCE="${CLOUDSQL_INSTANCE:-ai-studio-9df80818}"

echo "Deploying ${SERVICE_NAME} to Cloud Run (${REGION}) in project ${PROJECT_ID}..."

gcloud builds submit --tag "gcr.io/${PROJECT_ID}/${SERVICE_NAME}" .

gcloud run deploy "${SERVICE_NAME}" \
  --image "gcr.io/${PROJECT_ID}/${SERVICE_NAME}" \
  --region "${REGION}" \
  --platform managed \
  --port 3000 \
  --allow-unauthenticated \
  --add-cloudsql-instances "${PROJECT_ID}:${REGION}:${CLOUDSQL_INSTANCE}" \
  --set-env-vars "NODE_ENV=production,SQL_HOST=/cloudsql/${PROJECT_ID}:${REGION}:${CLOUDSQL_INSTANCE},SQL_DB_NAME=cloud_sql_production_database"

echo "Deployment complete."
