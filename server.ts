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
const MODEL_NAME = 'gemini-helium';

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

  // Periodically prune stale IP keys so memory stays bounded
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

function createAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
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
    'ABHAYA 2.0 features you can help users navigate:',
    '- SOS (one-tap alert, siren, screen strobe, discreet fake call, SMS/WhatsApp alert builder)',
    '- Contacts (save trusted family/friends with primary flags)',
    '- Location (consent-based OpenStreetMap live sharing with start/stop/revoke)',
    '- Check-in (timed walk-with-me check-in timer)',
    '- Medical ID (blood group, allergies, emergency note)',
    '- Safety tips (Indian legal rights like Zero FIR, POSH Act, commute and digital safety)',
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

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Bounded JSON parsing for API requests
  app.use('/api', express.json({ limit: '64kb' }));

  // Return clean JSON errors on malformed payloads instead of Express HTML traces
  app.use(
    '/api',
    (
      err: unknown,
      _req: Request,
      res: Response,
      next: (err?: unknown) => void
    ) => {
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

  // Defensive headers for API endpoints
  app.use('/api', (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/guardian/health', (_req: Request, res: Response) => {
    const configured = Boolean(process.env.GEMINI_API_KEY?.trim());
    res.status(200).json({
      ok: true,
      configured,
      service: 'ABHAYA AI Guardian',
      model: MODEL_NAME,
      runtime: 'express',
    });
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

    const ai = createAiClient();
    if (!ai) {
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

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const interactionPromise = ai.interactions.create({
        model: MODEL_NAME,
        input: promptInput,
        system_instruction: buildSystemInstruction(langMeta.name, langMeta.nativeName),
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: GUARDIAN_RESPONSE_SCHEMA,
        },
        store: false,
      });

      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          const timeoutErr = new Error('AI Guardian upstream timeout');
          timeoutErr.name = 'TimeoutError';
          reject(timeoutErr);
        }, 20_000);
      });

      const interaction = await Promise.race([interactionPromise, timeoutPromise]);
      const rawText = extractInteractionOutputText(interaction);
      if (!rawText) {
        res.status(502).json({
          code: 'invalid_response',
          error:
            'AI Guardian returned an empty response. Use SOS, call 112, or try again in a moment.',
        });
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        // Fallback if model returned fenced JSON
        const stripped = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
        parsed = JSON.parse(stripped) as Record<string, unknown>;
      }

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

      // Always ensure 112 is offered for EMERGENCY urgency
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
      });
    } catch (error: unknown) {
      const status =
        typeof error === 'object' && error !== null && 'status' in error
          ? Number((error as { status: unknown }).status)
          : 500;
      const errName = error instanceof Error ? error.name : '';
      const errMsg = error instanceof Error ? error.message : 'Upstream AI service error';
      console.error('[ABHAYA AI Guardian] Request failed:', status, errName, errMsg.slice(0, 200));

      if (errName === 'TimeoutError' || errName === 'AbortError' || status === 504) {
        res.status(504).json({
          code: 'timeout',
          error:
            'AI Guardian timed out while contacting the service. For urgent safety needs, tap Trigger SOS or call 112 right now.',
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
            'The configured AI model is unavailable right now. Emergency SOS and 112 remain fully available.',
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
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({
      code: 'not_found',
      error: 'API endpoint not found.',
    });
  });

  // Mount Vite middleware in development, static dist files in production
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
