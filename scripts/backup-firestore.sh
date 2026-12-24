#!/usr/bin/env bash
# ABHAYA 2.0 — Safe Firestore Export & Guarded Restore Helper
# Never deletes existing user data. Requires explicit confirmation for restores.
#
# Usage:
#   ./scripts/backup-firestore.sh export gs://YOUR_BUCKET/abhaya-backups
#   ./scripts/backup-firestore.sh restore gs://YOUR_BUCKET/abhaya-backups/2026-12-24T00-00-00Z --confirm-restore
#
# Optional env overrides:
#   FIREBASE_PROJECT_ID     (defaults to gen-lang-client-0124935010)
#   FIRESTORE_DATABASE_ID   (defaults to ai-studio-80b7d804-3dd0-4a3d-b28c-34e56d94476a)

set -euo pipefail

PROJECT_ID="${FIREBASE_PROJECT_ID:-gen-lang-client-0124935010}"
DATABASE_ID="${FIRESTORE_DATABASE_ID:-ai-studio-80b7d804-3dd0-4a3d-b28c-34e56d94476a}"
MODE="${1:-}"
BUCKET_URI="${2:-}"
CONFIRM_FLAG="${3:-}"

usage() {
  echo "ABHAYA 2.0 Firestore Backup & Restore Tool"
  echo "Project:  ${PROJECT_ID}"
  echo "Database: ${DATABASE_ID}"
  echo ""
  echo "Commands:"
  echo "  $0 export  gs://<bucket>/<prefix>"
  echo "  $0 restore gs://<bucket>/<prefix>/<timestamp> --confirm-restore"
  echo ""
  echo "Note: Restores require --confirm-restore and never delete unrelated documents."
}

if [[ -z "${MODE}" || -z "${BUCKET_URI}" ]]; then
  usage
  exit 0
fi

if [[ ! "${BUCKET_URI}" =~ ^gs:// ]]; then
  echo "ERROR: Destination/source URI must start with gs://" >&2
  exit 1
fi

if ! command -v gcloud >/dev/null 2>&1; then
  echo "ERROR: Google Cloud CLI (gcloud) is not installed on this machine." >&2
  exit 1
fi

case "${MODE}" in
  export)
    STAMP="$(date -u +%Y-%m-%dT%H-%M-%SZ)"
    DEST="${BUCKET_URI%/}/${STAMP}"
    echo "Starting Firestore export..."
    echo "  Project:  ${PROJECT_ID}"
    echo "  Database: ${DATABASE_ID}"
    echo "  Target:   ${DEST}"
    gcloud firestore export "${DEST}" \
      --project="${PROJECT_ID}" \
      --database="${DATABASE_ID}"
    echo "Export completed: ${DEST}"
    echo "Compute a manifest checksum after downloading metadata locally:"
    echo "  sha256sum <backup-metadata-file>"
    ;;

  restore)
    if [[ "${CONFIRM_FLAG}" != "--confirm-restore" ]]; then
      echo "REFUSED: Restoring requires explicit human approval flag '--confirm-restore'." >&2
      echo "Dry-run preview command:" >&2
      echo "  gcloud firestore import \"${BUCKET_URI}\" --project=\"${PROJECT_ID}\" --database=\"${DATABASE_ID}\"" >&2
      exit 1
    fi
    echo "Starting Firestore restore (guarded, human-confirmed)..."
    echo "  Project:  ${PROJECT_ID}"
    echo "  Database: ${DATABASE_ID}"
    echo "  Source:   ${BUCKET_URI}"
    gcloud firestore import "${BUCKET_URI}" \
      --project="${PROJECT_ID}" \
      --database="${DATABASE_ID}"
    echo "Restore command completed. Verify records and log completion in Admin Ops -> Backups."
    ;;

  *)
    echo "ERROR: Unknown mode '${MODE}'. Expected 'export' or 'restore'." >&2
    usage
    exit 1
    ;;
esac
