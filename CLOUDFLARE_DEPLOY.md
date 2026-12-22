# Deploying ABHAYA 2.0 to Cloudflare Workers

ABHAYA 2.0 is configured as a **single Cloudflare Worker with Static Assets** (`wrangler.toml` + `worker/index.ts` + `./dist`). It does **not** use legacy Cloudflare Pages `functions/` or `_redirects` rules.

## Project Entry Points
- **Frontend framework:** React 19 + TypeScript + Vite 8 + Tailwind CSS 4
- **Static output directory:** `./dist` (built by `npm run build:client`)
- **Worker entry point:** `worker/index.ts` (serves `/api/guardian` and `/api/guardian/health` first via `run_worker_first = ["/api/*"]`, then falls back to `ASSETS` with `not_found_handling = "single-page-application"`)
- **Wrangler config:** `wrangler.toml` (single authoritative config; includes `[build] command = "npm run build:client"` so bare `npx wrangler deploy` always creates `./dist` before checking `[assets].directory`)
- **Minimum Wrangler version:** **v4.20.0+** (required for array pattern `run_worker_first = ["/api/*"]`)

## Pre-Deployment Validation (Run Anytime)
```bash
npm run verify:cf
npm run check:rules
```
This builds `./dist`, runs `tsc --noEmit`, verifies no conflicting `wrangler.jsonc`/`functions/`/`_redirects` exist, checks `[build]` and `[assets]` in `wrangler.toml`, verifies every referenced image asset exists in `./dist`, checks zero server secrets appear in client files, and dry-run bundles `worker/index.ts` for Cloudflare Workers (`platform: neutral`).

## Cloudflare Workers Git Integration Settings
In **Cloudflare Dashboard → Workers & Pages → Create → Workers → Connect Git Repository**:
1. Sync/push the latest commit to your **ABHAYA 2.0** GitHub repository and confirm Cloudflare tracks the intended branch (`main`).
2. **Build command:** `npm run build:client`
3. **Deploy command:** `npx wrangler deploy` (or `npx --yes wrangler@latest deploy` if your build image caches Wrangler < v4.20.0)
4. **Root directory:** `/` (leave default)
5. **Node.js version:** `20` or newer

*(Note: Because `wrangler.toml` also defines `[build] command = "npm run build:client"`, even a bare `npx wrangler deploy` from a clean clone builds `./dist` before validating `[assets].directory`.)*

## Required Cloudflare Secret (for ABHAYA AI Guardian)
In **Worker → Settings → Variables and Secrets**, add:
- **Name:** `GEMINI_API_KEY`
- **Type:** **Secret** (encrypted)
- **Value:** Your Gemini API key

*(If omitted, SOS, 3 Primary Emergency Contacts, Indian helplines, Check-ins, Live Location, Medical ID, and Multilingual UI continue to work; only AI Guardian reports "not configured".)*

## Required Firebase Configuration
1. Open **Firebase Console → Authentication → Settings → Authorized domains**.
2. Add your Worker domain (`*.workers.dev` and any custom domain) so Google Sign-In works in production.
3. *(Optional)* Enable **Email/Password** in **Firebase Console → Authentication → Sign-in method** if you want email registration in addition to Google Sign-In.
4. Keep Firestore rules deployed from `firestore.rules`.

## CLI Deploy (Alternative)
```bash
npm install
npm run verify:cf
npx wrangler login
npm run deploy
```

## Known Scope Notes (Honest Status)
- **Admin Dashboard:** Not implemented yet (no admin UI route or admin custom claim; Firestore rules lock `role == 'user'`).
- **Automated SMS / Push Notifications:** Not implemented yet; alerts open native `tel:` / `sms:` / `wa.me` handoff drafts so the user stays in control.
