# Publishing ABHAYA 2.0 on Cloudflare Pages

## 1. Cloudflare Pages Build Settings
Connect your Git repository (or upload via Wrangler) in **Cloudflare Dashboard → Workers & Pages → Create → Pages**:

- **Build command:** `npm run build:client`
- **Build output directory:** `dist`
- **Node.js version:** `20` or newer (set `NODE_VERSION=20` if needed)

### Included Cloudflare Files
- `public/_redirects` — SPA fallback (`/* /index.html 200`)
- `public/_headers` — Security headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin-allow-popups` for Firebase Google Sign-In) and asset caching
- `public/favicon.svg` — ABHAYA shield favicon
- `functions/api/guardian/health.ts` — Serverless `GET /api/guardian/health`
- `functions/api/guardian.ts` — Serverless `POST /api/guardian` (uses Gemini REST API securely from the edge; never exposes the key to browsers)
- `wrangler.toml` — Local/CLI config pointing to `dist`

## 2. Set the AI Guardian Secret (Required for AI Guardian)
In **Cloudflare Pages → Settings → Variables and Secrets**, add:
- **Name:** `GEMINI_API_KEY`
- **Type:** **Secret** (encrypted)
- **Value:** Your Gemini API key

*(Without this key, SOS, Trusted Contacts, Check-ins, Live Location, Medical ID, and Indian helplines still work normally; only AI Guardian shows "not configured".)*

## 3. Authorize Your Cloudflare Domain in Firebase
For Google Sign-In and cloud sync to work on your published URL:
1. Open **Firebase Console → Authentication → Settings → Authorized domains**.
2. Add your Cloudflare domain (for example `abhaya-2.pages.dev` and any custom domain).
3. *(Optional)* If you want Email/Password sign-up in addition to Google Sign-In, enable **Email/Password** under **Firebase Console → Authentication → Sign-in method**.

## 4. Deploy via CLI (Alternative)
```bash
npm install
npm run build:client
npx wrangler pages deploy dist
```
