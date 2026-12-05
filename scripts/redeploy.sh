#!/bin/sh
# After every fix, in Cloud Shell inside the repo: sh scripts/redeploy.sh
# Pulls the branch, builds a new image tagged with the commit, and deploys it. The service keeps its secret,
# bucket, timeout and instance settings from the first deploy. Override names with env vars if yours differ.
set -e
SERVICE_NAME=${SERVICE_NAME:-bob}
REGION=${REGION:-asia-southeast1}
REPO_NAME=${REPO_NAME:-justbuildlah-repo}
PROJECT_ID=$(gcloud config get-value project 2>/dev/null)

git pull --ff-only
TAG=$(git rev-parse --short HEAD)
IMAGE=$REGION-docker.pkg.dev/$PROJECT_ID/$REPO_NAME/$SERVICE_NAME:$TAG
echo "[redeploy] building $IMAGE"
gcloud builds submit --tag "$IMAGE"
gcloud run deploy "$SERVICE_NAME" --image "$IMAGE" --region "$REGION"
URL=$(gcloud run services describe "$SERVICE_NAME" --region "$REGION" --format='value(status.url)')
echo "[redeploy] health: $(curl -fsS "$URL/healthz")"
echo "[redeploy] live at $URL (commit $TAG). Hard-refresh the phone page."
