interface StaticAssetBinding {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  ASSETS: StaticAssetBinding;
  GEMINI_API_KEY?: string;
}

const MODEL_NAME = 'gemini-helium';
const MAX_BODY_BYTES = 64 * 1024;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const rateBuckets = new Map<string, number[]>();

const API_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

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
    urgencyLevel: { type: 'string', enum: ['NORMAL', 'URGENT', 'EMERGENCY'] },
    reply: { type: 'string' },
    immediateSteps: { type: 'array', items: { type: 'string' } },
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
    },
    helplineNumbers: {
      type: 'array',
      items: {
        type: 'string',
        enum: ['112', '181', '1091', '100', '108', '1930', '1098', '14567', '139', '7827170170'],
      },
    },
    safetyNote: { type: 'string' },
    disclaimer: { type: 'string' },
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

function jsonResponse(
  body: unknown,
  status: number,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...API_HEADERS, ...extraHeaders },
  });
}

function clampString(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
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

function buildSystemInstruction(languageName: string, nativeName: string): string {
  return [
    'You are ABHAYA AI GUARDIAN, the intelligent, multilingual, privacy-first personal safety assistant built into ABHAYA 2.0 (India).',
    'Primary mission: Help users—especially women, students, elderly people, families, and travelers—understand potentially unsafe situations and reach appropriate assistance quickly.',
    `Language requirement: Respond STRICTLY in ${languageName} (${nativeName}) using its natural script for reply, immediateSteps, safetyNote, and disclaimer. Always keep Indian emergency phone numbers in standard digits (e.g., 112, 181, 1091, 100, 108, 1930, 1098, 14567, 139, 7827170170).`,
    'Urgency classification rules:',
    '- NORMAL: General safety planning, app navigation, travel prep, legal awareness, digital safety questions. Do NOT treat routine or mildly unusual questions as emergencies.',
    '- URGENT: Uncomfortable, unsettling, or elevated risk situations. Give immediate practical steps, suggest trusted contacts/check-in/location share, keep it calm and concise.',
    '- EMERGENCY: Active danger, physical threat, assault, medical crisis, violence, immediate fear for safety, or explicit request for urgent rescue. Keep reply VERY SHORT and clear, prioritize SOS, 112/181/1091/108, moving to a safe public space, and contacting trusted people.',
    'Strict safety and honesty rules:',
    '- NEVER claim or imply that you have sent an SOS alert, SMS, WhatsApp message, location link, or phone call. Only the user tapping the actual button can trigger those.',
    '- NEVER pretend to be police, emergency dispatch, a lawyer, or a doctor.',
    '- NEVER invent emergency numbers, local police station phone numbers, hospital addresses, or live crime scores. Only output numbers from the verified helpline enum.',
    '- NEVER blame the victim or encourage confronting or provoking an aggressor.',
    '- Return valid JSON matching the requested schema.',
  ].join('\n');
}

function sanitizeHistory(raw: unknown): { role: 'user' | 'assistant'; text: string }[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: { role: 'user' | 'assistant'; text: string }[] = [];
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

function extractOutputText(data: unknown): string {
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

async function handleGuardianPost(request: Request, env: Env): Promise<Response> {
  const clientKey =
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown';

  const rate = checkRateLimit(clientKey);
  if (!rate.allowed) {
    return jsonResponse(
      {
        code: 'rate_limited',
        error: `Too many requests. Please wait ${rate.retryAfterSeconds}s before asking again. Emergency SOS and 112 remain available anytime.`,
      },
      429,
      { 'Retry-After': String(rate.retryAfterSeconds) }
    );
  }

  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return jsonResponse(
      {
        code: 'unconfigured',
        error:
          'ABHAYA AI Guardian is not configured on Cloudflare yet. Add GEMINI_API_KEY under Workers Settings > Variables and Secrets, or use SOS and call 112 directly.',
      },
      503
    );
  }

  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return jsonResponse(
      {
        code: 'invalid_input',
        error: 'Request payload is too large. Please shorten your message.',
      },
      413
    );
  }

  let body: {
    message?: unknown;
    languageCode?: unknown;
    history?: unknown;
    context?: unknown;
  };
  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
      return jsonResponse(
        {
          code: 'invalid_input',
          error: 'Request payload is too large. Please shorten your message.',
        },
        413
      );
    }
    body = JSON.parse(rawBody);
  } catch {
    return jsonResponse(
      {
        code: 'invalid_input',
        error: 'Invalid JSON request body.',
      },
      400
    );
  }

  const message = clampString(body?.message, 1500);
  if (!message) {
    return jsonResponse(
      {
        code: 'invalid_input',
        error: 'Please enter or speak a safety question or situation description.',
      },
      400
    );
  }

  const rawLang =
    typeof body.languageCode === 'string' ? body.languageCode.trim().toLowerCase() : 'en';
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

  const upstreamController = new AbortController();
  const upstreamTimer = setTimeout(() => upstreamController.abort(), 20_000);
  try {
    const upstream = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
        'User-Agent': 'aistudio-build',
      },
      signal: upstreamController.signal,
      body: JSON.stringify({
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
      }),
    });

    if (!upstream.ok) {
      let upstreamErrText = '';
      try {
        upstreamErrText = (await upstream.text()).slice(0, 400);
      } catch {
        upstreamErrText = '';
      }
      if (upstream.status === 429) {
        return jsonResponse(
          {
            code: 'rate_limited',
            error:
              'The AI service quota is temporarily reached. Please use SOS, call 112, or retry shortly.',
          },
          429
        );
      }
      if (
        upstream.status === 401 ||
        upstream.status === 403 ||
        /API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(upstreamErrText)
      ) {
        return jsonResponse(
          {
            code: 'auth_key',
            error:
              'AI Guardian credentials need review in Cloudflare Variables and Secrets. Emergency SOS and 112 remain fully available.',
          },
          503
        );
      }
      if (upstream.status === 404 || /NOT_FOUND|model.*not found/i.test(upstreamErrText)) {
        return jsonResponse(
          {
            code: 'model_not_found',
            error:
              'The configured AI model is unavailable right now. Emergency SOS and 112 remain fully available.',
          },
          503
        );
      }
      return jsonResponse(
        {
          code: 'server_error',
          error:
            'AI Guardian is temporarily unavailable. Emergency SOS, saved contacts, and Indian helplines (112, 181, 1091) remain available.',
        },
        503
      );
    }

    const upstreamJson = await upstream.json();
    const rawText = extractOutputText(upstreamJson);
    if (!rawText) {
      return jsonResponse(
        {
          code: 'invalid_response',
          error:
            'AI Guardian returned an empty response. Use SOS, call 112, or try again in a moment.',
        },
        502
      );
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      const stripped = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
      parsed = JSON.parse(stripped) as Record<string, unknown>;
    }

    const rawUrgency =
      typeof parsed.urgencyLevel === 'string' ? parsed.urgencyLevel.toUpperCase() : 'NORMAL';
    const urgencyLevel = ALLOWED_URGENCY.has(rawUrgency) ? rawUrgency : 'NORMAL';

    const reply = clampString(parsed.reply, 2000);
    if (!reply) {
      return jsonResponse(
        {
          code: 'invalid_response',
          error:
            'AI Guardian could not format a safety response. Use SOS, call 112, or try again.',
        },
        502
      );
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
                typeof num === 'string' &&
                Object.prototype.hasOwnProperty.call(VERIFIED_INDIA_HELPLINES, num)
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

    return jsonResponse(
      {
        urgencyLevel,
        reply,
        immediateSteps,
        recommendedActions,
        verifiedHelplines,
        safetyNote,
        disclaimer: disclaimer || undefined,
      },
      200
    );
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      return jsonResponse(
        {
          code: 'timeout',
          error:
            'AI Guardian timed out while contacting the service. For urgent safety needs, tap Trigger SOS or call 112 right now.',
        },
        504
      );
    }
    return jsonResponse(
      {
        code: 'server_error',
        error:
          'AI Guardian is temporarily unavailable. Emergency SOS, saved contacts, and Indian helplines (112, 181, 1091) remain available.',
      },
      503
    );
  } finally {
    clearTimeout(upstreamTimer);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname.startsWith('/api/')) {
      if (pathname === '/api/guardian/health') {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          return jsonResponse(
            { code: 'method_not_allowed', error: 'Method not allowed.' },
            405,
            { Allow: 'GET, HEAD' }
          );
        }
        const configured = Boolean(env.GEMINI_API_KEY?.trim());
        return jsonResponse(
          {
            ok: true,
            configured,
            service: 'ABHAYA AI Guardian',
            model: MODEL_NAME,
            runtime: 'cloudflare-worker',
          },
          200
        );
      }

      if (pathname === '/api/guardian') {
        if (request.method !== 'POST') {
          return jsonResponse(
            { code: 'method_not_allowed', error: 'Method not allowed. Use POST.' },
            405,
            { Allow: 'POST' }
          );
        }
        return handleGuardianPost(request, env);
      }

      return jsonResponse(
        { code: 'not_found', error: 'API route not found.' },
        404
      );
    }

    return env.ASSETS.fetch(request);
  },
};
