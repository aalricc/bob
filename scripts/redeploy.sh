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
# The manual and picture are cached in GUIDES_DIR. Only the bucket survives a deploy; anywhere else they are paid for again.
HEALTH=$(curl -fsS "$URL/api/health")
echo "[redeploy] cache: $HEALTH"
case "$HEALTH" in
  *'"dir":"/mnt/guides"'*) ;;
  *) echo "[redeploy] WARNING: the cache is not the bucket, so every deploy redraws the picture and refetches the manual. Fix once:"
     echo "  gcloud run services update $SERVICE_NAME --region $REGION --add-volume name=guides,type=cloud-storage,bucket=<your bucket> --add-volume-mount volume=guides,mount-path=/mnt/guides --update-env-vars GUIDES_DIR=/mnt/guides" ;;
esac
echo "[redeploy] live at $URL (commit $TAG). Hard-refresh the phone page."
