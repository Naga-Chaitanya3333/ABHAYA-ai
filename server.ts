import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const DEFAULT_PRIMARY_MODEL = 'gemini-helium';
const DEFAULT_BACKUP_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_PRIMARY_ADMIN_EMAIL = 'akhilnag87@gmail.com';
const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

function resolveFirebaseProjectId(): string {
  const fromEnv = process.env.FIREBASE_PROJECT_ID?.trim();
  if (fromEnv) return fromEnv;
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: unknown };
    if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
      return parsed.projectId.trim();
    }
  } catch {
    // Fallback to known bound project ID
  }
  return 'gen-lang-client-0124935010';
}

const FIREBASE_PROJECT_ID = resolveFirebaseProjectId();

const ALLOWED_LANGUAGES: Record<string, { name: string; nativeName: string }> = {
  en: { name: 'English', nativeName: 'English' },
  hi: { name: 'Hindi', nativeName: 'हिन्दी' },
  te: { name: 'Telugu', nativeName: 'తెలుగు' },
  ta: { name: 'Tamil', nativeName: 'தமிழ்' },
  kn: { name: 'Kannada', nativeName: 'ಕನ್ನಡ' },
  ml: { name: 'Malayalam', nativeName: 'മലയാളം' },
  bn: { name: 'Bengali', nativeName: 'বাংলা' },
  mr: { name: 'Marathi', nativeName: 'मराठी' },
  gu: { name: 'Gujarati', nativeName: 'ગુજરાતી' },
  pa: { name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ' },
  or: { name: 'Odia', nativeName: 'ଓଡ଼ିଆ' },
  as: { name: 'Assamese', nativeName: 'অসমীয়া' },
  ur: { name: 'Urdu', nativeName: 'اردو' },
  sa: { name: 'Sanskrit', nativeName: 'संस्कृतम्' },
  ks: { name: 'Kashmiri', nativeName: 'کٲشُر' },
  kok: { name: 'Konkani', nativeName: 'कोंकणी' },
  mni: { name: 'Manipuri (Meitei)', nativeName: 'ꯃꯩꯇꯩꯂꯣꯟ' },
  ne: { name: 'Nepali', nativeName: 'नेपाली' },
  brx: { name: 'Bodo', nativeName: 'बड़ो' },
  doi: { name: 'Dogri', nativeName: 'डोगरी' },
  mai: { name: 'Maithili', nativeName: 'मैथिली' },
  sat: { name: 'Santali', nativeName: 'ᱥᱟᱱᱛᱟᱲᱤ' },
  sd: { name: 'Sindhi', nativeName: 'سنڌي' },
};

const VERIFIED_INDIA_HELPLINES: Record<string, { number: string; name: string }> = {
  '112': { number: '112', name: 'National Emergency (ERSS)' },
  '181': { number: '181', name: 'Women Helpline' },
  '1091': { number: '1091', name: 'Women Police Helpline' },
  '100': { number: '100', name: 'Police Control Room' },
  '108': { number: '108', name: 'Medical Ambulance' },
  '1930': { number: '1930', name: 'Cyber Crime Helpline' },
  '1098': { number: '1098', name: 'Childline India' },
  '14567': { number: '14567', name: 'Elderline (Senior Citizens)' },
  '139': { number: '139', name: 'Railway Security (RPF)' },
  '7827170170': { number: '7827170170', name: 'NCW Women Helpline' },
};

const ALLOWED_ACTIONS = new Set([
  'TRIGGER_SOS',
  'CALL_112',
  'CALL_181',
  'CALL_1091',
  'CALL_108',
  'CALL_1930',
  'SHARE_LOCATION',
  'OPEN_CONTACTS',
  'START_CHECKIN',
  'FAKE_CALL',
  'OPEN_SIREN',
  'SAFETY_TIPS',
]);

const ALLOWED_URGENCY = new Set(['NORMAL', 'URGENT', 'EMERGENCY']);
const ALLOWED_SERVICES = new Set([
  'auth',
  'firestore',
  'ai_primary',
  'ai_backup',
  'worker',
  'sos',
  'pwa',
]);
const ALLOWED_CHANGE_CATEGORIES = new Set([
  'security_rules',
  'secret_rotation',
  'deployment',
  'role_change',
  'backup_restore',
  'maintenance',
]);
const ALLOWED_INCIDENT_SEVERITY = new Set(['info', 'degraded', 'critical']);

const GUARDIAN_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    urgencyLevel: {
      type: 'string',
      enum: ['NORMAL', 'URGENT', 'EMERGENCY'],
      description: 'Assessed urgency based strictly on what the user explicitly stated.',
    },
    reply: {
      type: 'string',
      description:
        'Calm, empathetic, practical, concise response in the user requested language. Very short and direct in URGENT or EMERGENCY situations.',
    },
    immediateSteps: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 4 short, safe, actionable steps in the user requested language.',
    },
    recommendedActions: {
      type: 'array',
      items: {
        type: 'string',
        enum: [
          'TRIGGER_SOS',
          'CALL_112',
          'CALL_181',
          'CALL_1091',
          'CALL_108',
          'CALL_1930',
          'SHARE_LOCATION',
          'OPEN_CONTACTS',
          'START_CHECKIN',
          'FAKE_CALL',
          'OPEN_SIREN',
          'SAFETY_TIPS',
        ],
      },
      description: 'Relevant in-app quick action buttons.',
    },
    helplineNumbers: {
      type: 'array',
      items: {
        type: 'string',
        enum: ['112', '181', '1091', '100', '108', '1930', '1098', '14567', '139', '7827170170'],
      },
      description: 'Verified Indian helpline numbers relevant to this situation.',
    },
    safetyNote: {
      type: 'string',
      description:
        'Brief honest note reminding the user that AI does not replace 112 and has not automatically sent any alert, call, or message.',
    },
    disclaimer: {
      type: 'string',
      description:
        'Optional brief note if medical, legal, or uncertain details apply (empty string if not needed).',
    },
  },
  required: [
    'urgencyLevel',
    'reply',
    'immediateSteps',
    'recommendedActions',
    'helplineNumbers',
    'safetyNote',
    'disclaimer',
  ],
};

const OPS_DIAGNOSIS_SCHEMA = {
  type: 'object',
  properties: {
    severity: {
      type: 'string',
      enum: ['info', 'degraded', 'critical'],
    },
    rootCauseHypothesis: {
      type: 'string',
      description: 'Concise technical hypothesis based only on the supplied incident summary.',
    },
    recommendedSteps: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 5 safe verification or remediation steps requiring human review.',
    },
    suggestedCategory: {
      type: 'string',
      enum: [
        'security_rules',
        'secret_rotation',
        'deployment',
        'role_change',
        'backup_restore',
        'maintenance',
      ],
    },
    disclaimer: {
      type: 'string',
      description: 'Brief reminder that AI is read-only and human approval is required.',
    },
  },
  required: [
    'severity',
    'rootCauseHypothesis',
    'recommendedSteps',
    'suggestedCategory',
    'disclaimer',
  ],
};

// Simple in-memory rate limiter per IP (20 requests / 60 seconds)
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const rateBuckets = new Map<string, number[]>();

function getClientKey(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function checkRateLimit(clientKey: string): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const prev = rateBuckets.get(clientKey) ?? [];
  const active = prev.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);

  if (active.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = active[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - oldest)) / 1000));
    rateBuckets.set(clientKey, active);
    return { allowed: false, retryAfterSeconds };
  }

  active.push(now);
  rateBuckets.set(clientKey, active);

  if (rateBuckets.size > 500) {
    for (const [key, timestamps] of rateBuckets.entries()) {
      const kept = timestamps.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
      if (kept.length === 0) rateBuckets.delete(key);
      else rateBuckets.set(key, kept);
    }
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

function clampString(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}

// ---------------------------------------------------------------------------
// Strict HTTPS External Backup Endpoint Guard (SSRF Defense)
// ---------------------------------------------------------------------------
function isSafeExternalHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
      return false;
    }
    // Reject IPv6 literals and private/loopback/link-local IPv4 ranges
    if (host.includes(':') || host.startsWith('[')) return false;
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const octets = ipv4.slice(1).map(Number);
      if (octets.some((n) => n < 0 || n > 255)) return false;
      const [a, b] = octets;
      if (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 100 && b >= 64 && b <= 127)
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

interface AiProviderConfig {
  primaryKey: string;
  primaryModel: string;
  backupGeminiKey: string;
  backupGeminiModel: string;
  backupOpenAiKey: string;
  backupOpenAiBaseUrl: string;
  backupOpenAiModel: string;
  backupProviderType: 'gemini' | 'openai_compatible' | 'none';
}

function getAiConfig(): AiProviderConfig {
  const primaryKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  const primaryModel = process.env.GEMINI_MODEL?.trim() || DEFAULT_PRIMARY_MODEL;
  const backupGeminiKey = process.env.GEMINI_BACKUP_API_KEY?.trim() || primaryKey;
  const backupGeminiModel = process.env.GEMINI_BACKUP_MODEL?.trim() || DEFAULT_BACKUP_MODEL;

  const backupOpenAiKey = process.env.BACKUP_AI_API_KEY?.trim() ?? '';
  const rawBaseUrl = process.env.BACKUP_AI_BASE_URL?.trim().replace(/\/+$/, '') ?? '';
  const backupOpenAiBaseUrl =
    rawBaseUrl && isSafeExternalHttpsUrl(rawBaseUrl) ? rawBaseUrl : '';
  const backupOpenAiModel = process.env.BACKUP_AI_MODEL?.trim() ?? '';

  const hasOpenAiBackup = Boolean(
    backupOpenAiKey && backupOpenAiBaseUrl && backupOpenAiModel
  );
  const hasGeminiBackup = Boolean(
    backupGeminiKey && (process.env.GEMINI_BACKUP_API_KEY?.trim() || backupGeminiModel !== primaryModel)
  );

  const backupProviderType: 'gemini' | 'openai_compatible' | 'none' = hasGeminiBackup
    ? 'gemini'
    : hasOpenAiBackup
      ? 'openai_compatible'
      : 'none';

  return {
    primaryKey,
    primaryModel,
    backupGeminiKey,
    backupGeminiModel,
    backupOpenAiKey,
    backupOpenAiBaseUrl,
    backupOpenAiModel,
    backupProviderType,
  };
}

function getAdminEmailAllowlist(): Set<string> {
  const allowlist = new Set<string>([DEFAULT_PRIMARY_ADMIN_EMAIL]);
  const extra = process.env.ADMIN_EMAIL_ALLOWLIST ?? '';
  for (const part of extra.split(',')) {
    const email = part.trim().toLowerCase();
    if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      allowlist.add(email);
    }
  }
  return allowlist;
}

// ---------------------------------------------------------------------------
// Zero-IAM Firebase ID Token Verification (Web Crypto RS256 + Google JWKS)
// ---------------------------------------------------------------------------
interface CachedJwks {
  fetchedAtMs: number;
  keys: Map<string, JsonWebKey>;
}
let jwksCache: CachedJwks | null = null;

function base64UrlToUint8Array(segment: string): Uint8Array {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> {
  const bytes = base64UrlToUint8Array(segment);
  const text = new TextDecoder().decode(bytes);
  return JSON.parse(text) as Record<string, unknown>;
}

async function getFirebasePublicKey(kid: string): Promise<JsonWebKey | null> {
  const now = Date.now();
  if (!jwksCache || now - jwksCache.fetchedAtMs > 3_600_000 || !jwksCache.keys.has(kid)) {
    const res = await fetch(FIREBASE_JWKS_URL, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { keys?: JsonWebKey[] };
    const map = new Map<string, JsonWebKey>();
    for (const jwk of data.keys ?? []) {
      const keyId = (jwk as { kid?: unknown }).kid;
      if (typeof keyId === 'string') map.set(keyId, jwk);
    }
    jwksCache = { fetchedAtMs: now, keys: map };
  }
  return jwksCache.keys.get(kid) ?? null;
}

async function verifyFirebaseAdminBearer(
  authHeader: string | undefined
): Promise<{ ok: true; uid: string; email: string } | { ok: false; status: number; error: string }> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication required. Sign in with a verified administrator account.',
    };
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { ok: false, status: 401, error: 'Malformed authentication token.' };
  }

  try {
    const header = decodeBase64UrlJson(parts[0]);
    const payload = decodeBase64UrlJson(parts[1]);

    if (header.alg !== 'RS256' || typeof header.kid !== 'string') {
      return { ok: false, status: 401, error: 'Unsupported authentication token signature.' };
    }

    const jwk = await getFirebasePublicKey(header.kid);
    if (!jwk) {
      return { ok: false, status: 401, error: 'Unable to validate token signing key.' };
    }

    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const signedData = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const signature = new Uint8Array(base64UrlToUint8Array(parts[2]));
    const validSig = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      cryptoKey,
      signature,
      signedData
    );
    if (!validSig) {
      return { ok: false, status: 401, error: 'Invalid authentication token signature.' };
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const expectedIss = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
    const exp = Number(payload.exp ?? 0);
    const iat = Number(payload.iat ?? 0);
    const sub = typeof payload.sub === 'string' ? payload.sub : '';
    const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
    const emailVerified = payload.email_verified === true;

    if (
      payload.iss !== expectedIss ||
      payload.aud !== FIREBASE_PROJECT_ID ||
      !sub ||
      exp <= nowSec ||
      iat > nowSec + 60
    ) {
      return { ok: false, status: 401, error: 'Authentication token is expired or invalid.' };
    }

    if (!emailVerified || !email) {
      return { ok: false, status: 403, error: 'A verified email address is required.' };
    }

    const allowlist = getAdminEmailAllowlist();
    if (!allowlist.has(email)) {
      return {
        ok: false,
        status: 403,
        error:
          'This account is not authorized for server-side diagnostics. Primary Admin must add it to ADMIN_EMAIL_ALLOWLIST on the server.',
      };
    }

    return { ok: true, uid: sub, email };
  } catch {
    return { ok: false, status: 401, error: 'Failed to verify authentication token.' };
  }
}

// ---------------------------------------------------------------------------
// Primary + Backup AI Execution Helpers
// ---------------------------------------------------------------------------
function extractInteractionOutputText(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const obj = data as { output_text?: unknown; outputs?: unknown[]; steps?: unknown[] };
  if (typeof obj.output_text === 'string' && obj.output_text.trim()) {
    return obj.output_text.trim();
  }
  const chunks: string[] = [];
  if (Array.isArray(obj.steps)) {
    for (const step of obj.steps) {
      if (!step || typeof step !== 'object') continue;
      const s = step as { type?: unknown; content?: unknown; text?: unknown };
      if (s.type && s.type !== 'model_output') continue;
      if (typeof s.text === 'string') {
        chunks.push(s.text);
      } else if (Array.isArray(s.content)) {
        for (const part of s.content) {
          if (
            part &&
            typeof part === 'object' &&
            (part as { type?: unknown }).type !== 'thought' &&
            typeof (part as { text?: unknown }).text === 'string'
          ) {
            chunks.push((part as { text: string }).text);
          }
        }
      }
    }
    if (chunks.length > 0) return chunks.join('').trim();
  }
  if (Array.isArray(obj.outputs)) {
    for (const item of obj.outputs) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as { text?: unknown; content?: unknown };
      if (typeof rec.text === 'string') {
        chunks.push(rec.text);
      } else if (Array.isArray(rec.content)) {
        for (const part of rec.content) {
          if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
            chunks.push((part as { text: string }).text);
          }
        }
      }
    }
    return chunks.join('').trim();
  }
  return '';
}

function getErrorStatus(error: unknown): number {
  if (typeof error === 'object' && error !== null && 'status' in error) {
    const n = Number((error as { status: unknown }).status);
    if (Number.isFinite(n)) return n;
  }
  return 500;
}

function isRetryableAiError(error: unknown): boolean {
  const status = getErrorStatus(error);
  const name = error instanceof Error ? error.name : '';
  return (
    name === 'TimeoutError' ||
    name === 'AbortError' ||
    status === 408 ||
    status === 429 ||
    status >= 500
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callGeminiInteractions(params: {
  apiKey: string;
  model: string;
  promptInput: string;
  systemInstruction: string;
  schema: Record<string, unknown>;
  timeoutMs: number;
}): Promise<string> {
  const ai = new GoogleGenAI({
    apiKey: params.apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const callPromise = ai.interactions.create({
      model: params.model,
      input: params.promptInput,
      system_instruction: params.systemInstruction,
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: params.schema,
      },
      store: false,
    });
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        const timeoutErr = new Error('AI upstream timeout');
        timeoutErr.name = 'TimeoutError';
        reject(timeoutErr);
      }, params.timeoutMs);
    });
    const interaction = await Promise.race([callPromise, timeoutPromise]);
    const text = extractInteractionOutputText(interaction);
    if (!text) throw new Error('Empty AI response');
    return text;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

async function callOpenAiCompatibleBackup(params: {
  apiKey: string;
  baseUrl: string;
  model: string;
  promptInput: string;
  systemInstruction: string;
  timeoutMs: number;
}): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);
  try {
    const res = await fetch(`${params.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: params.model,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: `${params.systemInstruction}\nRespond ONLY with valid JSON matching the schema.`,
          },
          { role: 'user', content: params.promptInput },
        ],
      }),
    });
    if (!res.ok) {
      const err = new Error(`Backup AI HTTP ${res.status}`) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    const json = (await res.json()) as {
      choices?: { message?: { content?: unknown } }[];
    };
    const content = json.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      throw new Error('Backup AI returned empty content');
    }
    return content.trim();
  } finally {
    clearTimeout(timer);
  }
}

async function runAiWithFailover(params: {
  cfg: AiProviderConfig;
  promptInput: string;
  systemInstruction: string;
  schema: Record<string, unknown>;
}): Promise<{ rawText: string; providerUsed: 'primary' | 'backup'; modelUsed: string }> {
  const { cfg } = params;
  let lastError: unknown = new Error('No AI provider configured');

  // Primary with 1 safe exponential-backoff retry for transient faults
  if (cfg.primaryKey) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const rawText = await callGeminiInteractions({
          apiKey: cfg.primaryKey,
          model: cfg.primaryModel,
          promptInput: params.promptInput,
          systemInstruction: params.systemInstruction,
          schema: params.schema,
          timeoutMs: 18_000,
        });
        return { rawText, providerUsed: 'primary', modelUsed: cfg.primaryModel };
      } catch (err) {
        lastError = err;
        console.error(
          `[ABHAYA AI] Primary attempt ${attempt + 1} failed:`,
          getErrorStatus(err),
          err instanceof Error ? err.name : 'Error'
        );
        if (attempt === 0 && isRetryableAiError(err)) {
          await sleep(350);
          continue;
        }
        break;
      }
    }
  }

  // Backup Tier A: Secondary Gemini key or fallback Gemini model
  const canTryGeminiBackup = Boolean(
    cfg.backupGeminiKey &&
      (process.env.GEMINI_BACKUP_API_KEY?.trim() || cfg.backupGeminiModel !== cfg.primaryModel)
  );
  if (canTryGeminiBackup) {
    try {
      const rawText = await callGeminiInteractions({
        apiKey: cfg.backupGeminiKey,
        model: cfg.backupGeminiModel,
        promptInput: params.promptInput,
        systemInstruction: params.systemInstruction,
        schema: params.schema,
        timeoutMs: 18_000,
      });
      return { rawText, providerUsed: 'backup', modelUsed: cfg.backupGeminiModel };
    } catch (err) {
      lastError = err;
      console.error(
        '[ABHAYA AI] Backup Gemini failed:',
        getErrorStatus(err),
        err instanceof Error ? err.name : 'Error'
      );
    }
  }

  // Backup Tier B: Optional external OpenAI-compatible HTTPS endpoint
  if (cfg.backupOpenAiKey && cfg.backupOpenAiBaseUrl && cfg.backupOpenAiModel) {
    try {
      const rawText = await callOpenAiCompatibleBackup({
        apiKey: cfg.backupOpenAiKey,
        baseUrl: cfg.backupOpenAiBaseUrl,
        model: cfg.backupOpenAiModel,
        promptInput: params.promptInput,
        systemInstruction: params.systemInstruction,
        timeoutMs: 18_000,
      });
      return { rawText, providerUsed: 'backup', modelUsed: cfg.backupOpenAiModel };
    } catch (err) {
      lastError = err;
      console.error(
        '[ABHAYA AI] Backup OpenAI-compatible failed:',
        getErrorStatus(err),
        err instanceof Error ? err.name : 'Error'
      );
    }
  }

  throw lastError;
}

function parseJsonResponse(rawText: string): Record<string, unknown> {
  try {
    return JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    const stripped = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    return JSON.parse(stripped) as Record<string, unknown>;
  }
}

function buildSystemInstruction(languageName: string, nativeName: string): string {
  return [
    'You are ABHAYA AI GUARDIAN, the intelligent, multilingual, privacy-first personal safety assistant built into ABHAYA 2.0 (India).',
    'Primary mission: Help users—especially women, students, elderly people, families, and travelers—understand potentially unsafe situations and reach appropriate assistance quickly.',
    `Language requirement: Respond STRICTLY in ${languageName} (${nativeName}) using its natural script for reply, immediateSteps, safetyNote, and disclaimer. Always keep Indian emergency phone numbers in standard digits (e.g., 112, 181, 1091, 100, 108, 1930, 1098, 14567, 139, 7827170170).`,
    'Urgency classification rules:',
    '- NORMAL: General safety planning, app navigation, travel prep, legal awareness, digital safety questions. Do NOT treat routine or mildly unusual questions as emergencies.',
    '- URGENT: Uncomfortable, unsettling, or elevated risk situations (e.g., feeling followed, suspicious cab route, harassment, late-night travel concern). Give immediate practical steps, suggest trusted contacts/check-in/location share, keep it calm and concise.',
    '- EMERGENCY: Active danger, physical threat, assault, medical crisis, violence, immediate fear for safety, or explicit request for urgent rescue. Keep reply VERY SHORT and clear, avoid unnecessary questions, prioritize SOS, 112/181/1091/108, moving to a safe public space if possible, and contacting trusted people.',
    'Strict safety and honesty rules:',
    '- NEVER claim or imply that you have sent an SOS alert, SMS, WhatsApp message, location link, or phone call. Only the user tapping the actual button can trigger those.',
    '- NEVER pretend to be police, emergency dispatch, a lawyer, or a doctor.',
    '- NEVER invent emergency numbers, local police station phone numbers, hospital addresses, or live crime scores. Only output numbers from the verified helpline enum.',
    '- NEVER blame the victim or encourage confronting, fighting, or provoking an aggressor.',
    '- Give calm, non-judgmental, supportive guidance suitable for women and vulnerable users in India (travel, cabs/autos, public transport, workplace/POSH Act, campus safety, Zero FIR, preserving screenshots/evidence for cybercrime 1930).',
    '- No medical diagnosis or guaranteed legal outcomes.',
    'Return valid JSON matching the requested schema.',
  ].join('\n');
}

function buildOpsSystemInstruction(): string {
  return [
    'You are the read-only incident triage advisor for ABHAYA 2.0 (personal safety PWA on React/Vite + Firebase Firestore + Cloudflare Worker / Express).',
    'Strict constraints:',
    '- You CANNOT modify production code, Firestore security rules, Cloudflare secrets, or user data.',
    '- Recommend only safe, reversible verification steps and human-reviewed changes.',
    '- Never suggest disabling authentication, weakening Firestore rules, exposing API keys, or deleting user data.',
    '- Always clearly state in disclaimer that human administrator approval is required before any production action.',
    'Return valid JSON matching the requested schema.',
  ].join('\n');
}

interface SanitizedHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

interface GuardianRequestBody {
  message?: unknown;
  languageCode?: unknown;
  history?: unknown;
  context?: unknown;
}

function sanitizeHistory(raw: unknown): SanitizedHistoryItem[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: SanitizedHistoryItem[] = [];
  for (const item of raw.slice(-8)) {
    if (!item || typeof item !== 'object') continue;
    const role = (item as { role?: unknown }).role;
    const text = clampString((item as { text?: unknown }).text, 800);
    if ((role === 'user' || role === 'assistant') && text.length > 0) {
      cleaned.push({ role, text });
    }
  }
  return cleaned;
}

function sanitizeContextSummary(raw: unknown): string {
  if (!raw || typeof raw !== 'object') return 'No additional context shared.';
  const ctx = raw as Record<string, unknown>;
  const parts: string[] = [];

  if (ctx.activeSos === true) {
    parts.push('An SOS alert screen is currently active on the user device.');
  }
  const checkinDest = clampString(ctx.activeCheckinDestination, 120);
  if (checkinDest) {
    parts.push(`User has an active safety check-in toward: ${checkinDest}`);
  }
  if (typeof ctx.contactsCount === 'number' && Number.isFinite(ctx.contactsCount)) {
    const count = Math.max(0, Math.min(50, Math.floor(ctx.contactsCount)));
    parts.push(`Saved trusted contacts count: ${count}`);
  }
  if (ctx.shareRegion === true) {
    const state = clampString(ctx.state, 60);
    const city = clampString(ctx.city, 60);
    const district = clampString(ctx.district, 60);
    const region = [city || district, state].filter(Boolean).join(', ');
    if (region) parts.push(`User-shared region: ${region}, India`);
  }
  if (ctx.shareLocation === true) {
    const lat = Number(ctx.latitude);
    const lng = Number(ctx.longitude);
    const acc = Number(ctx.accuracy);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      const accStr = Number.isFinite(acc) && acc >= 0 ? ` (accuracy ±${Math.round(acc)}m)` : '';
      const isLastKnown = ctx.isLastKnown === true ? ' [last known fix, not live]' : ' [recent fix]';
      parts.push(
        `User explicitly consented to share coordinates: ${lat.toFixed(4)}, ${lng.toFixed(4)}${accStr}${isLastKnown}. Do NOT invent specific street addresses or nearby building names from raw coordinates.`
      );
    } else {
      parts.push('User opted to share location, but GPS coordinates are currently unavailable.');
    }
  } else {
    parts.push('User has NOT shared live GPS coordinates with AI.');
  }

  return parts.length > 0 ? parts.join(' | ') : 'No additional context shared.';
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);

  app.use('/api', express.json({ limit: '64kb' }));

  app.use(
    '/api',
    (err: unknown, _req: Request, res: Response, next: (err?: unknown) => void) => {
      if (err && typeof err === 'object' && ('status' in err || 'type' in err)) {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('Cache-Control', 'no-store');
        const status = Number((err as { status?: unknown }).status) || 400;
        const type = String((err as { type?: unknown }).type ?? '');
        if (status === 413 || type === 'entity.too.large') {
          res.status(413).json({
            code: 'invalid_input',
            error: 'Request payload is too large. Please shorten your message.',
          });
          return;
        }
        res.status(400).json({
          code: 'invalid_input',
          error: 'Invalid JSON request body.',
        });
        return;
      }
      next(err);
    }
  );

  app.use('/api', (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/guardian/health', (_req: Request, res: Response) => {
    const cfg = getAiConfig();
    const primaryConfigured = Boolean(cfg.primaryKey);
    const backupConfigured = cfg.backupProviderType !== 'none';
    const configured = primaryConfigured || backupConfigured;
    res.status(200).json({
      ok: true,
      configured,
      service: 'ABHAYA AI Guardian',
      model: cfg.primaryModel,
      runtime: 'express',
      aiPrimary: {
        configured: primaryConfigured,
        model: cfg.primaryModel,
      },
      aiBackup: {
        configured: backupConfigured,
        model:
          cfg.backupProviderType === 'openai_compatible'
            ? cfg.backupOpenAiModel
            : cfg.backupGeminiModel,
        provider: cfg.backupProviderType,
      },
    });
  });

  app.get('/api/ops/health', (_req: Request, res: Response) => {
    const cfg = getAiConfig();
    res.status(200).json({
      ok: true,
      runtime: 'express',
      timestamp: new Date().toISOString(),
      aiPrimary: {
        configured: Boolean(cfg.primaryKey),
        model: cfg.primaryModel,
      },
      aiBackup: {
        configured: cfg.backupProviderType !== 'none',
        model:
          cfg.backupProviderType === 'openai_compatible'
            ? cfg.backupOpenAiModel
            : cfg.backupGeminiModel,
        provider: cfg.backupProviderType,
      },
      endpoints: [
        '/api/guardian/health',
        '/api/guardian',
        '/api/ops/health',
        '/api/ops/diagnose',
        '/api/ops/error-report',
      ],
    });
  });

  const errorReportHits = new Map<string, number[]>();
  const redactServerLog = (value: unknown, maxLen: number): string => {
    let text = typeof value === 'string' ? value : '';
    text = text.replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]');
    text = text.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[JWT_REDACTED]');
    text = text.replace(/\b(AIza|sk-)[0-9A-Za-z\-_]{12,}\b/g, '[API_KEY_REDACTED]');
    text = text.replace(
      /\b(password|passwd|pwd|secret|api[_-]?key|access[_-]?token|id[_-]?token|refresh[_-]?token|authorization|cookie)\s*([:=])\s*("[^"]*"|'[^']*'|[^\s,;&}]+)/gi,
      '$1$2[REDACTED]'
    );
    text = text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL_REDACTED]');
    text = text.replace(/-?\d{1,2}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}/g, '[COORDS_REDACTED]');
    text = text.replace(/\s+/g, ' ').trim();
    return text.slice(0, maxLen);
  };

  app.all('/api/ops/error-report', (req: Request, res: Response, next) => {
    if (req.method === 'POST') {
      next();
      return;
    }
    res.setHeader('Allow', 'POST');
    res.status(405).json({ code: 'method_not_allowed', error: 'Method not allowed. Use POST.' });
  });

  app.post('/api/ops/error-report', (req: Request, res: Response) => {
    const clientKey = req.ip || 'unknown';
    const now = Date.now();
    const recent = (errorReportHits.get(clientKey) ?? []).filter((ts) => now - ts < 60_000);
    if (recent.length >= 20) {
      res.status(429).json({ code: 'rate_limited', error: 'Too many error reports.' });
      return;
    }
    recent.push(now);
    errorReportHits.set(clientKey, recent);
    if (errorReportHits.size > 500) {
      const oldest = errorReportHits.keys().next().value;
      if (oldest) errorReportHits.delete(oldest);
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const severity =
      body.severity === 'fatal' || body.severity === 'error' || body.severity === 'warn'
        ? body.severity
        : 'error';
    const source = redactServerLog(body.source, 60) || 'client';
    const name = redactServerLog(body.name, 60) || 'Error';
    const message = redactServerLog(body.message, 360);
    const stackPreview = redactServerLog(body.stackPreview, 360);
    const routeHint = redactServerLog(body.routeHint, 80);

    if (!message) {
      res.status(400).json({ code: 'invalid_input', error: 'Error message is required.' });
      return;
    }

    console.error(
      JSON.stringify({
        type: 'abhaya_client_error',
        timestamp: new Date().toISOString(),
        runtime: 'express',
        severity,
        source,
        name,
        message,
        stackPreview,
        routeHint,
      })
    );
    res.status(202).json({ ok: true, accepted: true });
  });

  app.all('/api/ops/diagnose', (req: Request, res: Response, next) => {
    if (req.method === 'POST') {
      next();
      return;
    }
    res.setHeader('Allow', 'POST');
    res.status(405).json({
      code: 'method_not_allowed',
      error: 'Method not allowed. Use POST.',
    });
  });

  app.post('/api/ops/diagnose', async (req: Request, res: Response) => {
    const clientKey = getClientKey(req);
    const rate = checkRateLimit(`ops:${clientKey}`);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      res.status(429).json({
        code: 'rate_limited',
        error: `Too many diagnostic requests. Please wait ${rate.retryAfterSeconds}s.`,
      });
      return;
    }

    const authCheck = await verifyFirebaseAdminBearer(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({
        code: authCheck.status === 401 ? 'unauthorized' : 'forbidden',
        error: authCheck.error,
      });
      return;
    }

    const cfg = getAiConfig();
    if (!cfg.primaryKey && cfg.backupProviderType === 'none') {
      res.status(503).json({
        code: 'unconfigured',
        error: 'No server AI provider is configured for read-only diagnostics.',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawService = clampString(body.service, 40);
    const service = ALLOWED_SERVICES.has(rawService) ? rawService : 'worker';
    const title = clampString(body.title, 140);
    const summary = clampString(body.summary, 800);
    const errorDetails = clampString(body.errorDetails, 800);

    if (!title || !summary) {
      res.status(400).json({
        code: 'invalid_input',
        error: 'Incident title and summary are required for diagnosis.',
      });
      return;
    }

    const promptInput = [
      `Service: ${service}`,
      `Incident Title: ${title}`,
      `Summary: ${summary}`,
      errorDetails ? `Sanitized Details: ${errorDetails}` : 'Sanitized Details: None provided.',
    ].join('\n');

    try {
      const { rawText, providerUsed, modelUsed } = await runAiWithFailover({
        cfg,
        promptInput,
        systemInstruction: buildOpsSystemInstruction(),
        schema: OPS_DIAGNOSIS_SCHEMA,
      });
      const parsed = parseJsonResponse(rawText);
      const rawSeverity = clampString(parsed.severity, 20).toLowerCase();
      const severity = ALLOWED_INCIDENT_SEVERITY.has(rawSeverity) ? rawSeverity : 'info';
      const rawCategory = clampString(parsed.suggestedCategory, 40);
      const suggestedCategory = ALLOWED_CHANGE_CATEGORIES.has(rawCategory)
        ? rawCategory
        : 'maintenance';
      const rootCauseHypothesis = clampString(parsed.rootCauseHypothesis, 900);
      if (!rootCauseHypothesis) {
        res.status(502).json({
          code: 'invalid_response',
          error: 'AI diagnosis response was incomplete.',
        });
        return;
      }
      const recommendedSteps = Array.isArray(parsed.recommendedSteps)
        ? parsed.recommendedSteps.map((s) => clampString(s, 220)).filter(Boolean).slice(0, 6)
        : [];
      const disclaimer =
        clampString(parsed.disclaimer, 300) ||
        'Read-only advisory diagnosis. Human administrator approval is required before any production change.';

      res.status(200).json({
        severity,
        rootCauseHypothesis,
        recommendedSteps,
        suggestedCategory,
        requiresHumanApproval: true,
        disclaimer,
        providerUsed,
        modelUsed,
      });
    } catch (error: unknown) {
      const status = getErrorStatus(error);
      res.status(status === 429 ? 429 : 503).json({
        code: status === 429 ? 'rate_limited' : 'server_error',
        error: 'Diagnostic AI services are temporarily unavailable. Review incident logs manually.',
      });
    }
  });

  app.all('/api/guardian', (req: Request, res: Response, next) => {
    if (req.method === 'POST') {
      next();
      return;
    }
    res.setHeader('Allow', 'POST');
    res.status(405).json({
      code: 'method_not_allowed',
      error: 'Method not allowed. Use POST.',
    });
  });

  app.post('/api/guardian', async (req: Request, res: Response) => {
    const clientKey = getClientKey(req);
    const rate = checkRateLimit(clientKey);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      res.status(429).json({
        code: 'rate_limited',
        error: `Too many requests. Please wait ${rate.retryAfterSeconds}s before asking again. Emergency SOS and 112 remain available anytime.`,
      });
      return;
    }

    const cfg = getAiConfig();
    if (!cfg.primaryKey && cfg.backupProviderType === 'none') {
      res.status(503).json({
        code: 'unconfigured',
        error:
          'ABHAYA AI Guardian is not configured on this server yet. Please use SOS, call 112, or contact your trusted circle directly.',
      });
      return;
    }

    const body = (req.body ?? {}) as GuardianRequestBody;
    const message = clampString(body.message, 1500);
    if (!message) {
      res.status(400).json({
        code: 'invalid_input',
        error: 'Please enter or speak a safety question or situation description.',
      });
      return;
    }

    const rawLang = typeof body.languageCode === 'string' ? body.languageCode.trim().toLowerCase() : 'en';
    const langMeta = ALLOWED_LANGUAGES[rawLang] ?? ALLOWED_LANGUAGES.en;
    const history = sanitizeHistory(body.history);
    const contextSummary = sanitizeContextSummary(body.context);

    const historyText =
      history.length > 0
        ? history
            .map((turn) => `${turn.role === 'user' ? 'User' : 'Guardian'}: ${turn.text}`)
            .join('\n')
        : 'None';

    const promptInput = [
      `Requested response language: ${langMeta.name} (${langMeta.nativeName})`,
      `Explicit user-shared app context: ${contextSummary}`,
      `Recent conversation context:\n${historyText}`,
      `Current user message: ${message}`,
    ].join('\n\n');

    try {
      const { rawText, providerUsed, modelUsed } = await runAiWithFailover({
        cfg,
        promptInput,
        systemInstruction: buildSystemInstruction(langMeta.name, langMeta.nativeName),
        schema: GUARDIAN_RESPONSE_SCHEMA,
      });

      const parsed = parseJsonResponse(rawText);
      const rawUrgency = typeof parsed.urgencyLevel === 'string' ? parsed.urgencyLevel.toUpperCase() : 'NORMAL';
      const urgencyLevel = ALLOWED_URGENCY.has(rawUrgency) ? rawUrgency : 'NORMAL';

      const reply = clampString(parsed.reply, 2000);
      if (!reply) {
        res.status(502).json({
          code: 'invalid_response',
          error:
            'AI Guardian could not format a safety response. Use SOS, call 112, or try again.',
        });
        return;
      }

      const immediateSteps = Array.isArray(parsed.immediateSteps)
        ? parsed.immediateSteps
            .map((step) => clampString(step, 260))
            .filter(Boolean)
            .slice(0, 5)
        : [];

      const recommendedActions = Array.isArray(parsed.recommendedActions)
        ? Array.from(
            new Set(
              parsed.recommendedActions.filter(
                (action): action is string =>
                  typeof action === 'string' && ALLOWED_ACTIONS.has(action)
              )
            )
          ).slice(0, 6)
        : [];

      const helplineNumbers = Array.isArray(parsed.helplineNumbers)
        ? Array.from(
            new Set(
              parsed.helplineNumbers.filter(
                (num): num is string =>
                  typeof num === 'string' && Object.prototype.hasOwnProperty.call(VERIFIED_INDIA_HELPLINES, num)
              )
            )
          ).slice(0, 5)
        : [];

      if (urgencyLevel === 'EMERGENCY' && !helplineNumbers.includes('112')) {
        helplineNumbers.unshift('112');
      }
      if (urgencyLevel === 'EMERGENCY' && !recommendedActions.includes('TRIGGER_SOS')) {
        recommendedActions.unshift('TRIGGER_SOS');
      }

      const verifiedHelplines = helplineNumbers.map((num) => VERIFIED_INDIA_HELPLINES[num]);
      const safetyNote =
        clampString(parsed.safetyNote, 400) ||
        'ABHAYA AI Guardian has not sent any alert, SMS, or call. For immediate emergency dispatch in India, call 112 or tap Trigger SOS.';
      const disclaimer = clampString(parsed.disclaimer, 320);

      res.status(200).json({
        urgencyLevel,
        reply,
        immediateSteps,
        recommendedActions,
        verifiedHelplines,
        safetyNote,
        disclaimer: disclaimer || undefined,
        providerUsed,
        modelUsed,
      });
    } catch (error: unknown) {
      const status = getErrorStatus(error);
      const errName = error instanceof Error ? error.name : '';
      const errMsg = error instanceof Error ? error.message : 'Upstream AI service error';
      console.error('[ABHAYA AI Guardian] All providers failed:', status, errName, errMsg.slice(0, 200));

      if (errName === 'TimeoutError' || errName === 'AbortError' || status === 504) {
        res.status(504).json({
          code: 'timeout',
          error:
            'AI Guardian timed out while contacting primary and backup services. For urgent safety needs, tap Trigger SOS or call 112 right now.',
        });
        return;
      }

      if (status === 429) {
        res.status(429).json({
          code: 'rate_limited',
          error:
            'The AI service quota is temporarily reached. Please use SOS, call 112, or retry shortly.',
        });
        return;
      }

      if (status === 404 || /NOT_FOUND|model.*not found/i.test(errMsg)) {
        res.status(503).json({
          code: 'model_not_found',
          error:
            'The configured AI models are unavailable right now. Emergency SOS and 112 remain fully available.',
        });
        return;
      }

      if (
        status === 401 ||
        status === 403 ||
        /API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(errMsg)
      ) {
        res.status(503).json({
          code: 'auth_key',
          error:
            'AI Guardian credentials need review in server environment configuration. Emergency SOS and 112 remain fully available.',
        });
        return;
      }

      res.status(503).json({
        code: 'server_error',
        error:
          'AI Guardian is temporarily unavailable. Emergency SOS, saved contacts, and Indian helplines (112, 181, 1091) remain available.',
      });
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({
      code: 'not_found',
      error: 'API endpoint not found.',
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use((req, res, next) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
      res.setHeader('Permissions-Policy', 'geolocation=(self), microphone=(self), camera=()');
      if (req.path === '/sw.js') {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      } else if (req.path === '/index.html' || req.path === '/offline.html' || req.path === '/') {
        res.setHeader('Cache-Control', 'no-cache');
      } else if (req.path.startsWith('/assets/')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
      next();
    });
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath, { index: 'index.html' }));
      app.get('/assets/*', (_req: Request, res: Response) => {
        res.status(404).type('text/plain').send('Asset not found');
      });
      app.get('*', (_req: Request, res: Response) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, HOST, () => {
    console.log(`ABHAYA 2.0 server listening on http://${HOST}:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start ABHAYA 2.0 server:', err);
  process.exit(1);
});
