import type { LanguageCode } from '../i18n/languages';
import type {
  GuardianConsentContext,
  GuardianMessage,
  GuardianStructuredResponse,
} from '../types/safety';
import { classifyNetworkError, resilientFetch } from '../utils/network';

export type GuardianErrorCode =
  | 'offline'
  | 'unconfigured'
  | 'rate_limited'
  | 'auth_key'
  | 'model_not_found'
  | 'timeout'
  | 'invalid_input'
  | 'invalid_response'
  | 'server_error';

export type GuardianConnectionStatus =
  | 'checking'
  | 'online'
  | 'offline'
  | 'unconfigured'
  | 'error';

export class GuardianServiceError extends Error {
  readonly code: GuardianErrorCode;

  constructor(code: GuardianErrorCode, message: string) {
    super(message);
    this.name = 'GuardianServiceError';
    this.code = code;
  }
}

export interface GuardianHealthStatus {
  status: Exclude<GuardianConnectionStatus, 'checking'>;
  online: boolean;
  configured: boolean;
  runtime?: string;
  model?: string;
  latencyMs?: number;
  checkedAtMs: number;
  errorCode?: GuardianErrorCode;
  aiPrimary?: { configured: boolean; model: string };
  aiBackup?: { configured: boolean; model: string; provider: 'gemini' | 'openai_compatible' | 'none' };
}

export async function checkGuardianHealth(): Promise<GuardianHealthStatus> {
  const checkedAtMs = Date.now();
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      status: 'offline',
      online: false,
      configured: false,
      checkedAtMs,
      errorCode: 'offline',
    };
  }

  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    const res = await resilientFetch('/api/guardian/health', {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      timeoutMs: 6000,
      retries: 1,
      retryDelayMs: 300,
    });
    const latencyMs = Math.max(
      1,
      Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt)
    );
    const contentType = res.headers.get('content-type') ?? '';
    if (!res.ok) {
      return {
        status: 'error',
        online: true,
        configured: false,
        latencyMs,
        checkedAtMs: Date.now(),
        errorCode: res.status === 429 ? 'rate_limited' : 'server_error',
      };
    }
    // Guard against SPA HTML fallback returning HTTP 200 instead of JSON API
    if (!contentType.toLowerCase().includes('application/json')) {
      return {
        status: 'error',
        online: true,
        configured: false,
        latencyMs,
        checkedAtMs: Date.now(),
        errorCode: 'invalid_response',
      };
    }
    const data = (await res.json()) as {
      configured?: unknown;
      runtime?: unknown;
      model?: unknown;
      aiPrimary?: { configured?: unknown; model?: unknown };
      aiBackup?: { configured?: unknown; model?: unknown; provider?: unknown };
    };
    const configured = Boolean(data.configured);
    return {
      status: configured ? 'online' : 'unconfigured',
      online: true,
      configured,
      runtime: typeof data.runtime === 'string' ? data.runtime : undefined,
      model: typeof data.model === 'string' ? data.model : undefined,
      latencyMs,
      checkedAtMs: Date.now(),
      errorCode: configured ? undefined : 'unconfigured',
      aiPrimary:
        data.aiPrimary && typeof data.aiPrimary === 'object'
          ? {
              configured: Boolean(data.aiPrimary.configured),
              model: typeof data.aiPrimary.model === 'string' ? data.aiPrimary.model : '',
            }
          : undefined,
      aiBackup:
        data.aiBackup && typeof data.aiBackup === 'object'
          ? {
              configured: Boolean(data.aiBackup.configured),
              model: typeof data.aiBackup.model === 'string' ? data.aiBackup.model : '',
              provider:
                data.aiBackup.provider === 'gemini' ||
                data.aiBackup.provider === 'openai_compatible'
                  ? data.aiBackup.provider
                  : 'none',
            }
          : undefined,
    };
  } catch (err: unknown) {
    const kind = classifyNetworkError(err);
    return {
      status: kind === 'timeout' ? 'error' : 'offline',
      online: false,
      configured: false,
      checkedAtMs: Date.now(),
      errorCode: kind === 'timeout' ? 'timeout' : 'offline',
    };
  }
}

export async function askGuardian(params: {
  message: string;
  languageCode: LanguageCode;
  history: GuardianMessage[];
  context: GuardianConsentContext;
}): Promise<GuardianStructuredResponse> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new GuardianServiceError(
      'offline',
      'You appear to be offline. AI Guardian needs an internet connection, but SOS, 112, saved contacts, and offline guidance remain available.'
    );
  }

  const trimmed = params.message.trim();
  if (!trimmed) {
    throw new GuardianServiceError(
      'invalid_input',
      'Please type or speak your question before sending.'
    );
  }

  const historyPayload = params.history.slice(-8).map((msg) => ({
    role: msg.role,
    text: msg.text.slice(0, 800),
  }));

  const contextPayload: Record<string, unknown> = {
    shareLocation: params.context.shareLocation,
    shareRegion: params.context.shareRegion,
    contactsCount: params.context.contactsCount ?? 0,
    activeSos: Boolean(params.context.activeSos),
    activeCheckinDestination: params.context.activeCheckinDestination ?? '',
  };

  if (params.context.shareRegion) {
    contextPayload.state = params.context.state ?? '';
    contextPayload.city = params.context.city ?? '';
    contextPayload.district = params.context.district ?? '';
  }

  if (
    params.context.shareLocation &&
    typeof params.context.latitude === 'number' &&
    typeof params.context.longitude === 'number'
  ) {
    contextPayload.latitude = params.context.latitude;
    contextPayload.longitude = params.context.longitude;
    contextPayload.accuracy = params.context.accuracy;
    contextPayload.isLastKnown = Boolean(params.context.isLastKnown);
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 25_000);

  try {
    const res = await fetch('/api/guardian', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        message: trimmed.slice(0, 1500),
        languageCode: params.languageCode,
        history: historyPayload,
        context: contextPayload,
      }),
      signal: controller.signal,
    });

    const contentType = res.headers.get('content-type') ?? '';
    let body: unknown = null;
    if (contentType.toLowerCase().includes('application/json')) {
      try {
        body = await res.json();
      } catch {
        body = null;
      }
    }

    if (!res.ok) {
      const errObj = (body ?? {}) as { code?: unknown; error?: unknown };
      const code = typeof errObj.code === 'string' ? errObj.code : 'server_error';
      const msg =
        typeof errObj.error === 'string'
          ? errObj.error
          : 'AI Guardian could not respond right now. Use SOS, call 112, or contact trusted help directly.';
      const mappedCode: GuardianErrorCode =
        code === 'unconfigured' ||
        code === 'rate_limited' ||
        code === 'auth_key' ||
        code === 'model_not_found' ||
        code === 'timeout' ||
        code === 'invalid_input' ||
        code === 'invalid_response'
          ? code
          : 'server_error';
      throw new GuardianServiceError(mappedCode, msg);
    }

    const data = body as Partial<GuardianStructuredResponse> | null;
    if (!data || typeof data.reply !== 'string' || !data.reply.trim()) {
      throw new GuardianServiceError(
        'invalid_response',
        'AI Guardian returned an unexpected response. Use SOS or call 112 for urgent help.'
      );
    }

    return {
      urgencyLevel:
        data.urgencyLevel === 'EMERGENCY' || data.urgencyLevel === 'URGENT'
          ? data.urgencyLevel
          : 'NORMAL',
      reply: data.reply,
      immediateSteps: Array.isArray(data.immediateSteps) ? data.immediateSteps : [],
      recommendedActions: Array.isArray(data.recommendedActions) ? data.recommendedActions : [],
      verifiedHelplines: Array.isArray(data.verifiedHelplines) ? data.verifiedHelplines : [],
      safetyNote:
        typeof data.safetyNote === 'string' && data.safetyNote.trim()
          ? data.safetyNote
          : 'ABHAYA AI Guardian has not sent any alert, SMS, or call. Call 112 or tap Trigger SOS for emergencies.',
      disclaimer: typeof data.disclaimer === 'string' ? data.disclaimer : undefined,
      providerUsed:
        data.providerUsed === 'backup' || data.providerUsed === 'primary'
          ? data.providerUsed
          : undefined,
      modelUsed: typeof data.modelUsed === 'string' ? data.modelUsed : undefined,
    };
  } catch (err: unknown) {
    if (err instanceof GuardianServiceError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new GuardianServiceError(
        'timeout',
        'AI Guardian took too long to respond. For urgent safety needs, tap Trigger SOS or call 112 right now.'
      );
    }
    throw new GuardianServiceError(
      'offline',
      'Could not reach ABHAYA AI Guardian. Check your connection—SOS and Indian helplines remain ready offline.'
    );
  } finally {
    window.clearTimeout(timeoutId);
  }
}
