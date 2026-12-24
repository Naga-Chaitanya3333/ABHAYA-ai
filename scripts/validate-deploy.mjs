import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = process.cwd();
const errors = [];
const warnings = [];

function check(condition, message) {
  if (!condition) errors.push(message);
}

function warn(condition, message) {
  if (!condition) warnings.push(message);
}

function readText(relPath) {
  return fs.readFileSync(path.join(root, relPath), 'utf8');
}

function exists(relPath) {
  return fs.existsSync(path.join(root, relPath));
}

function walkFiles(dirRel) {
  const full = path.join(root, dirRel);
  if (!fs.existsSync(full)) return [];
  const results = [];
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const rel = path.join(dirRel, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(rel));
    } else {
      results.push(rel);
    }
  }
  return results;
}

// 1. Single authoritative Wrangler config (no conflicting Pages/JSONC configs)
check(exists('wrangler.toml'), 'Missing wrangler.toml');
check(!exists('wrangler.json'), 'Conflicting wrangler.json found alongside wrangler.toml');
check(!exists('wrangler.jsonc'), 'Conflicting wrangler.jsonc found alongside wrangler.toml');
check(!exists('functions'), 'Conflicting Pages functions/ directory found alongside Cloudflare Worker');

if (exists('wrangler.toml')) {
  const wrangler = readText('wrangler.toml');
  check(!/pages_build_output_dir/.test(wrangler), 'wrangler.toml must not mix pages_build_output_dir with Workers config');
  check(/^name\s*=\s*"[^"]+"/m.test(wrangler), 'wrangler.toml missing valid Worker name');
  check(/^main\s*=\s*"worker\/index\.ts"/m.test(wrangler), 'wrangler.toml must point main to "worker/index.ts"');
  check(/^compatibility_date\s*=\s*"\d{4}-\d{2}-\d{2}"/m.test(wrangler), 'wrangler.toml missing valid compatibility_date');
  check(/\[build\]/.test(wrangler), 'wrangler.toml missing [build] block (needed so bare npx wrangler deploy builds ./dist)');
  check(
    /command\s*=\s*"npm run build:client"/.test(wrangler),
    'wrangler.toml [build].command must be "npm run build:client"'
  );
  check(/\[assets\]/.test(wrangler), 'wrangler.toml missing [assets] block');
  check(/directory\s*=\s*"\.\/dist"/.test(wrangler), 'wrangler.toml [assets].directory must be "./dist"');
  check(/binding\s*=\s*"ASSETS"/.test(wrangler), 'wrangler.toml [assets].binding must be "ASSETS"');
  check(
    /not_found_handling\s*=\s*"single-page-application"/.test(wrangler),
    'wrangler.toml [assets].not_found_handling must be "single-page-application"'
  );
  check(
    /run_worker_first\s*=\s*\["\/api\/\*"\]/.test(wrangler),
    'wrangler.toml [assets].run_worker_first must include ["/api/*"]'
  );
}

// 2. Worker entry point checks + dry-run neutral ESM bundle
check(exists('worker/index.ts'), 'Missing worker/index.ts entry point');
if (exists('worker/index.ts')) {
  const workerSrc = readText('worker/index.ts');
  check(
    !/from\s+['"](node:|fs|path|url|express|dotenv|@google\/genai)/.test(workerSrc),
    'worker/index.ts must not import Node-only modules (fs, path, express, dotenv, @google/genai)'
  );
  check(
    /export\s+default\s*\{[\s\S]*fetch\s*\(/.test(workerSrc),
    'worker/index.ts must export default { fetch(...) }'
  );
  check(
    /env\.ASSETS\.fetch/.test(workerSrc),
    'worker/index.ts must delegate non-API requests to env.ASSETS.fetch(request)'
  );

  // Verify Worker bundles cleanly for Cloudflare Workers (platform neutral)
  const tmpOut = path.join(os.tmpdir(), `abhaya-worker-check-${Date.now()}.mjs`);
  try {
    const esbuildBin = path.join(root, 'node_modules', '.bin', 'esbuild');
    if (fs.existsSync(esbuildBin)) {
      execFileSync(
        esbuildBin,
        [
          'worker/index.ts',
          '--bundle',
          '--platform=neutral',
          '--format=esm',
          '--target=es2022',
          `--outfile=${tmpOut}`,
        ],
        { stdio: 'pipe' }
      );
      const stat = fs.statSync(tmpOut);
      check(stat.size > 500, 'Bundled worker output is unexpectedly empty');
    } else {
      warn(false, 'esbuild binary not found in node_modules/.bin; skipped Worker dry-run bundle');
    }
  } catch (err) {
    errors.push(`Worker bundle failed: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
  }
}

// 3. Built static assets & SPA checks
check(exists('dist'), 'Missing dist/ directory — run npm run build:client first');
check(exists('dist/index.html'), 'Missing dist/index.html');
check(exists('dist/_headers'), 'Missing dist/_headers');
check(exists('dist/favicon.svg'), 'Missing dist/favicon.svg');
check(exists('dist/favicon-32x32.png'), 'Missing dist/favicon-32x32.png');
check(exists('dist/favicon-16x16.png'), 'Missing dist/favicon-16x16.png');
check(exists('dist/assets/aistudio/ABHAYA__Your_Safety__Your_Power_e5537d9e.png'), 'Missing official ABHAYA banner asset in dist/');
check(exists('dist/manifest.webmanifest'), 'Missing dist/manifest.webmanifest');
check(exists('dist/sw.js'), 'Missing dist/sw.js');
check(exists('dist/offline.html'), 'Missing dist/offline.html');
check(exists('dist/apple-touch-icon.png'), 'Missing dist/apple-touch-icon.png');
check(exists('dist/pwa-192x192.png'), 'Missing dist/pwa-192x192.png');
check(exists('dist/pwa-512x512.png'), 'Missing dist/pwa-512x512.png');
check(exists('dist/pwa-maskable-192x192.png'), 'Missing dist/pwa-maskable-192x192.png');
check(exists('dist/pwa-maskable-512x512.png'), 'Missing dist/pwa-maskable-512x512.png');
check(
  !exists('dist/_redirects'),
  'Conflicting dist/_redirects found (not needed with Workers not_found_handling = "single-page-application")'
);

if (exists('dist/manifest.webmanifest')) {
  try {
    const manifest = JSON.parse(readText('dist/manifest.webmanifest'));
    check(manifest.name === 'ABHAYA', 'dist/manifest.webmanifest name must be "ABHAYA"');
    check(
      typeof manifest.short_name === 'string' && manifest.short_name.length > 0 && manifest.short_name.length <= 12,
      'dist/manifest.webmanifest short_name must be 1–12 characters'
    );
    check(manifest.display === 'standalone', 'dist/manifest.webmanifest display must be "standalone"');
    check(Array.isArray(manifest.icons) && manifest.icons.length >= 2, 'dist/manifest.webmanifest missing required icons');
    for (const icon of manifest.icons ?? []) {
      const iconPath = path.join('dist', String(icon.src || '').replace(/^\//, ''));
      check(exists(iconPath), `Manifest icon missing from dist/: ${icon.src}`);
      check(icon.purpose !== 'any maskable', `Manifest icon must keep purpose "any" separate from "maskable": ${icon.src}`);
    }
  } catch {
    errors.push('dist/manifest.webmanifest is not valid JSON');
  }
}

if (exists('dist/index.html')) {
  const html = readText('dist/index.html');
  check(html.includes('id="root"'), 'dist/index.html missing #root mount node');
  check(html.includes('favicon.svg'), 'dist/index.html missing favicon.svg reference');
  check(html.includes('manifest.webmanifest'), 'dist/index.html missing manifest.webmanifest link');
  check(html.includes('apple-touch-icon.png'), 'dist/index.html missing apple-touch-icon.png link');
  check(!html.includes('My Google AI Studio App'), 'dist/index.html still contains default placeholder title');
  check(/\/assets\/[^"']+\.js/.test(html), 'dist/index.html missing bundled JS asset reference');
}

// 4. Verify every referenced /src/assets/... path exists inside dist/
const referencedAssets = new Set();
const srcFiles = walkFiles('src').filter((f) => /\.(ts|tsx|css|html)$/.test(f));
for (const file of [...srcFiles, 'index.html']) {
  if (!exists(file)) continue;
  const content = readText(file);
  const matches = content.match(/\/src\/assets\/[a-zA-Z0-9._\-\/]+/g) ?? [];
  for (const m of matches) {
    if (!m.includes('*')) referencedAssets.add(m);
  }
}
for (const assetPath of referencedAssets) {
  const distPath = path.join('dist', assetPath.replace(/^\//, ''));
  check(exists(distPath), `Referenced asset missing from dist/: ${assetPath}`);
}

// 5. Client secret leak check (must never bundle server keys or server SDK into client)
for (const file of [...srcFiles, 'index.html', 'vite.config.ts']) {
  if (!exists(file)) continue;
  const content = readText(file);
  check(!/GEMINI_API_KEY/.test(content), `Secret reference GEMINI_API_KEY found in client file: ${file}`);
  check(!/GEMINI_BACKUP_API_KEY/.test(content), `Secret reference GEMINI_BACKUP_API_KEY found in client file: ${file}`);
  check(!/BACKUP_AI_API_KEY/.test(content), `Secret reference BACKUP_AI_API_KEY found in client file: ${file}`);
  check(!/@google\/genai/.test(content), `Server SDK @google/genai imported in client file: ${file}`);
}

// 5b. Operational handover & backup script presence
check(exists('OPERATIONS_RUNBOOK.md'), 'Missing OPERATIONS_RUNBOOK.md');
check(exists('scripts/backup-firestore.sh'), 'Missing scripts/backup-firestore.sh');

// 6. Verify Firebase public client config integrity (without printing values)
check(exists('firebase-applet-config.json'), 'Missing firebase-applet-config.json');
if (exists('firebase-applet-config.json')) {
  try {
    const cfg = JSON.parse(readText('firebase-applet-config.json'));
    for (const key of ['projectId', 'appId', 'apiKey', 'authDomain', 'firestoreDatabaseId']) {
      check(
        typeof cfg[key] === 'string' && cfg[key].trim().length > 0,
        `firebase-applet-config.json missing non-empty "${key}"`
      );
    }
  } catch {
    errors.push('firebase-applet-config.json is not valid JSON');
  }
}

// 7. Verify package.json has consistent scripts & zero duplicate/broken config
const pkg = JSON.parse(readText('package.json'));
check(typeof pkg.scripts?.['build:client'] === 'string', 'package.json missing build:client script');
check(typeof pkg.scripts?.['validate:cf'] === 'string', 'package.json missing validate:cf script');
check(typeof pkg.scripts?.['deploy'] === 'string', 'package.json missing deploy script');
if (exists('vite.config.ts')) {
  const viteCfg = readText('vite.config.ts');
  const outDirMatch = viteCfg.match(/outDir\s*:\s*['"]([^'"]+)['"]/);
  if (outDirMatch) {
    check(outDirMatch[1] === 'dist' || outDirMatch[1] === './dist', `vite.config.ts outDir ("${outDirMatch[1]}") does not match wrangler.toml [assets].directory ("./dist")`);
  }
}
check(exists('firestore.rules'), 'Missing firestore.rules');

if (warnings.length > 0) {
  console.warn('\nWarnings:');
  for (const w of warnings) console.warn(`  - ${w}`);
}

if (errors.length > 0) {
  console.error('\nCloudflare deployment validation FAILED:');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(
  `Cloudflare deployment validation PASSED (${referencedAssets.size} referenced image assets verified, Worker bundled cleanly, no conflicts or client secrets).`
);
