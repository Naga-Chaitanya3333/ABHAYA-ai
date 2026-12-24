# ABHAYA 2.0 — Operations & Replacement Developer Runbook

This runbook enables a replacement technical administrator or developer to operate, monitor, back up, recover, and safely release ABHAYA 2.0 without access to personal credentials or private keys.

---

## 1. Architecture Overview

- **Frontend**: React 19 + TypeScript + Vite SPA with PWA support (`public/sw.js`, `public/manifest.webmanifest`).
- **Backend (Local / Node)**: `server.ts` (Express + Vite middleware in dev, `server.js` in production).
- **Backend (Production Edge)**: `worker/index.ts` (Cloudflare Workers + Static Assets binding `ASSETS`, `run_worker_first = ["/api/*"]`).
- **Database & Auth**: Firebase Authentication + Cloud Firestore (client SDK guarded by strict `firestore.rules`; server endpoints verify Firebase ID tokens via Google public JWKS + Web Crypto RS256 with zero IAM keys).
- **AI Guard Failover Chain (server-side only)**:
  1. **Primary**: Gemini (`GEMINI_MODEL`, default `gemini-helium`) using `GEMINI_API_KEY` (1 safe retry after 350 ms on transient failure).
  2. **Backup Tier A**: Gemini fallback (`GEMINI_BACKUP_MODEL`, default `gemini-3.5-flash-lite`) using `GEMINI_BACKUP_API_KEY || GEMINI_API_KEY`.
  3. **Backup Tier B (optional)**: OpenAI-compatible HTTPS endpoint (`BACKUP_AI_BASE_URL` + `BACKUP_AI_API_KEY` + `BACKUP_AI_MODEL`) with strict SSRF host validation (blocks private IPs, localhost, link-local, non-HTTPS).
  - If all tiers are unavailable or unconfigured, the API returns an honest HTTP `503` / `502` error. Never fake AI responses.
  - Emergency SOS, trusted contacts, and manual calling work completely independently of AI availability.
- **Languages**: 12 complete locale bundles (`en`, `hi`, `te`, `ta`, `kn`, `ml`, `mr`, `bn`, `gu`, `pa`, `or`, `ur` with RTL layout for Urdu). Verified by `npx tsx scripts/check-i18n.ts`.

---

## 2. Active Firebase Project Binding

> **Do NOT hand-edit `firebase-applet-config.json` or silently switch projects.**

| Field | Bound Value |
| --- | --- |
| Project ID | `gen-lang-client-0124935010` |
| Firestore Database ID | `ai-studio-80b7d804-3dd0-4a3d-b28c-34e56d94476a` |
| Primary Admin Email | `akhilnag87@gmail.com` |

*Note*: If you ever migrate to a separate Firebase project (e.g., `abhaya-eb4ab`), perform the migration formally through the platform provisioning flow and run a full backup/restore drill first.

### Collections & Access Model (`firestore.rules`)
- User-owned collections (`/users/{uid}/...`): Strictly owner-only. Neither `primary_admin` nor `replacement_tech_admin` can read or delete another user's private PII, contacts, or location history.
- `/admins/{adminUid}`: Active RBAC role registry (`primary_admin` / `replacement_tech_admin`). Only `primary_admin` can appoint, update, or revoke admins. No deletes.
- `/adminAuditLogs/{logId}`: Append-only immutable operational log. Active admins can create/read; nobody can update or delete.
- `/systemIncidents/{incidentId}`: Operational incident records readable/writable by active admins. No deletes.
- `/changeRequests/{requestId}`: Human-approval queue. Any active admin may submit a request; **only `primary_admin`** may approve or reject it.
- `/backupRecords/{backupId}`: Backup metadata and SHA-256 checksum log.

### Deploying Security Rules
```bash
npm run check:rules
firebase deploy --only firestore:rules --project gen-lang-client-0124935010
```
*(In AI Studio, rules are also deployed via the platform rules deployment action.)*

---

## 3. Admin & Replacement Technical Admin Handover

1. **Primary Admin Bootstrap**: Sign in with the verified `akhilnag87@gmail.com` account and open **Settings → Admin Operations & Maintenance** (or click the bootstrap banner) to create the initial `/admins/{uid}` record.
2. **Appointing a Replacement Technical Admin**:
   - Sign in as `primary_admin` → **Admin Ops → Roles**.
   - Enter the replacement developer's Firebase Auth UID, verified email, display name, and select `replacement_tech_admin`.
   - Also add their verified email to the Cloudflare Worker secret `ADMIN_EMAIL_ALLOWLIST` (comma-separated) so they can run read-only `/api/ops/diagnose` checks.
3. **Revoking Access**:
   - Set the admin's `active` status to `false` inside **Admin Ops → Roles** (logged permanently in `adminAuditLogs`).
   - Remove their email from `ADMIN_EMAIL_ALLOWLIST` in Cloudflare and redeploy/save secrets.
4. **Human-Approval Rule**:
   - AI diagnosis (`POST /api/ops/diagnose`) is strictly **read-only**. It cannot edit code, security rules, secrets, or user data.
   - Any sensitive change (rule update, backup restore, secret rotation, admin change) must be tracked in `changeRequests` and approved by `primary_admin`.

---

## 4. Cloudflare Worker Secrets & Deployment

> **Worker name check**: `wrangler.toml` currently declares `name = "abhaya-2"`. The live production URL is `https://abhaya.akhilnag87.workers.dev/`. Make sure secrets are configured on the **exact** Cloudflare Worker serving `abhaya.akhilnag87.workers.dev` (either update `name` in `wrangler.toml` to match, or pass `--name <worker-name>` to `wrangler secret put`).

### Required Secret (encrypted, server-side only)
```bash
npx wrangler secret put GEMINI_API_KEY
```

### Optional Secrets / Variables
```bash
# Optional separate Gemini backup key & model override
npx wrangler secret put GEMINI_BACKUP_API_KEY
npx wrangler secret put GEMINI_BACKUP_MODEL   # default: gemini-3.5-flash-lite

# Optional OpenAI-compatible Backup Tier B HTTPS endpoint
npx wrangler secret put BACKUP_AI_API_KEY
npx wrangler secret put BACKUP_AI_BASE_URL    # e.g. https://api.openai.com/v1
npx wrangler secret put BACKUP_AI_MODEL

# Comma-separated verified emails allowed to invoke POST /api/ops/diagnose
npx wrangler secret put ADMIN_EMAIL_ALLOWLIST

# Optional primary model override (default: gemini-helium)
npx wrangler secret put GEMINI_MODEL
```

### Never Do This
- Never put API keys in `src/`, `public/`, `index.html`, `vite.config.ts`, `VITE_*` variables, `.env` committed to Git, browser storage, or logs.

### Separate Development, Staging & Production
- **Development**: `npm run dev` (local Express + Vite middleware reading `.env`, never production secrets).
- **Staging (optional isolated Worker)**: Use a separate Worker name and secrets via `npx wrangler deploy --env staging` with `wrangler secret put ... --env staging` and a dedicated staging Firebase project when testing schema or rules changes.
- **Production**: `npm run deploy` (runs `build:client` + `wrangler deploy`).

### Structured Crash Monitoring
- Client fatal/error events pass through `src/utils/crashReporter.ts` (redacts emails, phones, coordinates, passwords, tokens, API keys, and query strings; capped at 25 local events).
- Non-blocking reports post to `POST /api/ops/error-report` (rate-limited, schema-validated, re-redacted server-side, emits structured JSON logs to server/Worker stdout with zero PII).

### Validation, Deploy & Rollback
```bash
# Full pre-deploy validation (client build, TypeScript, Worker dry-run bundle, secret scan)
npm run verify:cf
npm run check:rules
npm run test:i18n
npm test
bun audit --prod

# Deploy to Cloudflare Workers
npm run deploy

# Instant rollback to previous deployment version if health check fails
npx wrangler deployments list
npx wrangler rollback
```

---

## 5. Backups & Verified Restore Procedure

The in-app **Admin Ops → Backups** tab lets admins download a **sanitized configuration manifest** (zero secrets) with a SHA-256 checksum and record backup/restore metadata.

For full **Firestore data backups**, use `scripts/backup-firestore.sh` (requires `gcloud` CLI authenticated with appropriate IAM permissions on a trusted admin workstation or Cloud Scheduler job):

```bash
# Export full Firestore database to a private GCS bucket
./scripts/backup-firestore.sh export gs://YOUR_PRIVATE_BACKUP_BUCKET/abhaya-backups

# Guarded restore (requires explicit human confirmation flag; never auto-deletes)
./scripts/backup-firestore.sh restore gs://YOUR_PRIVATE_BACKUP_BUCKET/abhaya-backups/<TIMESTAMP> --confirm-restore
```

### Recommended Restore Drill
1. Create a `changeRequests` entry for the restore drill and obtain `primary_admin` approval.
2. Restore into a **staging** database or verify document counts before importing into production.
3. Verify Auth sign-in, profile read, trusted contacts read, and SOS UI load.
4. Record completion status and SHA-256 manifest checksum inside **Admin Ops → Backups**.

### Scheduling Automated Daily Exports
In Google Cloud Console → Cloud Scheduler / Cloud Build (on an account with billing & IAM enabled), run `./scripts/backup-firestore.sh export gs://YOUR_PRIVATE_BACKUP_BUCKET/abhaya-backups` once every 24 hours with bucket versioning and a retention policy (e.g., 30 days).

---

## 6. Service Health Monitoring (Honest 24/7 Setup)

The app provides on-demand health checks only. **True 24/7 alerting requires an external uptime monitor** polling:
- `GET https://abhaya.akhilnag87.workers.dev/api/ops/health`
- `GET https://abhaya.akhilnag87.workers.dev/api/guardian/health`

Configure your external monitor (e.g., UptimeRobot, Better Stack, Cloudflare Health Checks, or Google Cloud Monitoring) to:
- Poll every **5 minutes**.
- Expect HTTP `200` and JSON `"status": "ok"` (or alert when `"aiPrimary.configured"` is `false` or `"status"` is `"degraded"`).
- Notify both the primary admin and replacement technical admin via email/SMS.

---

## 7. Quick Troubleshooting

| Symptom | Likely Cause | Fix |
| --- | --- | --- |
| `AI Guard` shows `Unavailable` / HTTP `503` (`unconfigured`) | Missing `GEMINI_API_KEY` secret on Cloudflare Worker | Run `npx wrangler secret put GEMINI_API_KEY` on the exact live Worker |
| `POST /api/ops/diagnose` returns `401` or `403` | Missing/expired ID token, unverified email, or email not in `ADMIN_EMAIL_ALLOWLIST` | Sign in with verified admin email and ensure it is listed in `ADMIN_EMAIL_ALLOWLIST` |
| Backup Tier B fails | Non-HTTPS URL, private IP host, or invalid key | Check `BACKUP_AI_BASE_URL` is a public HTTPS endpoint and verify `BACKUP_AI_API_KEY` |
| Rules deploy fails | ESLint security rule error | Run `npm run check:rules` and resolve every reported issue |
| Missing translation key | Key added to English only | Run `npx tsx scripts/check-i18n.ts` and add key to all 11 other locale files |
