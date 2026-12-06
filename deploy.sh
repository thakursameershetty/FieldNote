#!/usr/bin/env bash
# Deploy FieldNote to Cloud Run (asia-south1) with Firestore, per PRD section 9.
# Usage: GEMINI_API_KEY=... ./deploy.sh <project-id> [supervisor-pin]
set -euo pipefail
PROJECT_ID="${1:?usage: ./deploy.sh <project-id> [supervisor-pin]}"
PIN="${2:-2041}"
REGION=asia-south1

gcloud config set project "$PROJECT_ID"
gcloud services enable run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com firestore.googleapis.com secretmanager.googleapis.com

gcloud firestore databases describe --database='(default)' >/dev/null 2>&1 \
  || gcloud firestore databases create --location="$REGION"

if ! gcloud secrets describe gemini-api-key >/dev/null 2>&1; then
  : "${GEMINI_API_KEY:?set GEMINI_API_KEY to create the secret}"
  printf "%s" "$GEMINI_API_KEY" | gcloud secrets create gemini-api-key --data-file=-
fi

PN=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
SA="$PN-compute@developer.gserviceaccount.com"
gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$SA" --role=roles/datastore.user --condition=None >/dev/null
gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$SA" --role=roles/secretmanager.secretAccessor --condition=None >/dev/null

GOOGLE_CLOUD_PROJECT="$PROJECT_ID" npm run seed

gcloud run deploy fieldnote --source . --region "$REGION" --allow-unauthenticated \
  --min-instances 0 --max-instances 3 --memory 512Mi \
  --set-secrets GEMINI_API_KEY=gemini-api-key:latest \
  --set-env-vars "DATA_BACKEND=firestore,GOOGLE_CLOUD_PROJECT=$PROJECT_ID,LIVE_MODEL=${LIVE_MODEL:-gemini-3.8-live},NOTE_MODEL=${NOTE_MODEL:-gemini-3.5-flash},SUPERVISOR_PIN=$PIN"

URL=$(gcloud run services describe fieldnote --region "$REGION" --format='value(status.url)')
gcloud run services update fieldnote --region "$REGION" --update-env-vars "PUBLIC_BASE_URL=$URL" >/dev/null
echo "Deployed: $URL"
