export type CrashSeverity = 'warn' | 'error' | 'fatal';

export interface SanitizedCrashEvent {
  id: string;
  severity: CrashSeverity;
  source: string;
  name: string;
  message: string;
  stackPreview: string;
  routeHint: string;
  timestampMs: number;
}

const MAX_BUFFER_EVENTS = 25;
const STORAGE_KEY = 'abhaya2_sanitized_errors';
const DEDUPE_WINDOW_MS = 15_000;
const MAX_REPORTS_PER_MINUTE = 8;

const memoryBuffer: SanitizedCrashEvent[] = [];
const recentFingerprints = new Map<string, number>();
let reportTimestamps: number[] = [];
let globalHandlersInstalled = false;

/**
 * Redacts passwords, tokens, API keys, emails, phone numbers, coordinates,
 * and URL query strings so sensitive personal information never enters logs.
 */
export function redactSensitiveText(input: string, maxLen = 400): string {
  if (!input) return '';
  let text = String(input);

  // Strip Bearer tokens & JWTs
  text = text.replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]');
  text = text.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[JWT_REDACTED]');

  // Strip common API key / secret prefixes
  text = text.replace(/\bAIza[0-9A-Za-z\-_]{16,}\b/g, '[API_KEY_REDACTED]');
  text = text.replace(/\bsk-[0-9A-Za-z\-_]{12,}\b/g, '[API_KEY_REDACTED]');

  // Strip explicit key=value or key: value secrets
  text = text.replace(
    /\b(password|passwd|pwd|secret|api[_-]?key|access[_-]?token|id[_-]?token|refresh[_-]?token|authorization|cookie)\s*([:=])\s*("[^"]*"|'[^']*'|[^\s,;&}]+)/gi,
    '$1$2[REDACTED]'
  );

  // Strip email addresses
  text = text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL_REDACTED]');

  // Strip latitude/longitude coordinate pairs
  text = text.replace(/-?\d{1,2}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}/g, '[COORDS_REDACTED]');

  // Strip phone numbers (Indian & international formats, 10–13 digits)
  text = text.replace(/(?:\+?\d[\d\s\-()]{8,16}\d)/g, (match) => {
    const digits = match.replace(/\D/g, '');
    return digits.length >= 10 && digits.length <= 13 ? '[PHONE_REDACTED]' : match;
  });

  // Strip URL query strings (may contain tokens or search terms)
  text = text.replace(/(https?:\/\/[^\s?#]+)\?[^\s#]*/gi, '$1?[QUERY_REDACTED]');

  // Normalize whitespace & clamp length
  text = text.replace(/\s+/g, ' ').trim();
  if (text.length > maxLen) {
    text = `${text.slice(0, maxLen - 1)}…`;
  }
  return text;
}

function makeEventId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `err_${Date.now()}_${rand}`;
}

function getSafeRouteHint(): string {
  if (typeof window === 'undefined' || !window.location) return 'server-or-test';
  const path = window.location.pathname || '/';
  return redactSensitiveText(path, 80);
}

export function createSanitizedCrashEvent(
  severity: CrashSeverity,
  source: string,
  error: unknown,
  contextNote = ''
): SanitizedCrashEvent {
  let name = 'Error';
  let rawMessage = '';
  let rawStack = '';

  if (error instanceof Error) {
    name = redactSensitiveText(error.name || 'Error', 60);
    rawMessage = error.message || error.name || 'Unknown error';
    rawStack = error.stack ? error.stack.split('\n').slice(0, 4).join(' | ') : '';
  } else if (typeof error === 'string') {
    rawMessage = error;
  } else if (error !== null && typeof error === 'object') {
    try {
      rawMessage = JSON.stringify(error);
    } catch {
      rawMessage = Object.prototype.toString.call(error);
    }
  } else {
    rawMessage = String(error ?? 'Unknown error');
  }

  const combined = contextNote ? `${contextNote}: ${rawMessage}` : rawMessage;

  return {
    id: makeEventId(),
    severity,
    source: redactSensitiveText(source || 'app', 60),
    name,
    message: redactSensitiveText(combined, 360),
    stackPreview: redactSensitiveText(rawStack, 360),
    routeHint: getSafeRouteHint(),
    timestampMs: Date.now(),
  };
}

function persistBuffer(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(memoryBuffer.slice(0, MAX_BUFFER_EVENTS)));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function getRecentCrashEvents(): SanitizedCrashEvent[] {
  if (memoryBuffer.length > 0) return [...memoryBuffer];
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_BUFFER_EVENTS) as SanitizedCrashEvent[];
  } catch {
    return [];
  }
}

export function clearCrashEvents(): void {
  memoryBuffer.length = 0;
  recentFingerprints.clear();
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }
}

function shouldSendRemoteReport(event: SanitizedCrashEvent): boolean {
  if (event.severity === 'warn') return false;
  if (typeof window === 'undefined' || typeof fetch !== 'function') return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;

  const now = Date.now();
  reportTimestamps = reportTimestamps.filter((ts) => now - ts < 60_000);
  if (reportTimestamps.length >= MAX_REPORTS_PER_MINUTE) return false;

  const fingerprint = `${event.source}:${event.name}:${event.message}`;
  const prev = recentFingerprints.get(fingerprint);
  if (prev && now - prev < DEDUPE_WINDOW_MS) return false;
  recentFingerprints.set(fingerprint, now);
  if (recentFingerprints.size > 50) {
    const oldestKey = recentFingerprints.keys().next().value;
    if (oldestKey) recentFingerprints.delete(oldestKey);
  }
  reportTimestamps.push(now);
  return true;
}

export function reportCrash(
  severity: CrashSeverity,
  source: string,
  error: unknown,
  contextNote = ''
): SanitizedCrashEvent {
  const event = createSanitizedCrashEvent(severity, source, error, contextNote);

  memoryBuffer.unshift(event);
  if (memoryBuffer.length > MAX_BUFFER_EVENTS) {
    memoryBuffer.length = MAX_BUFFER_EVENTS;
  }
  persistBuffer();

  if (shouldSendRemoteReport(event)) {
    try {
      void fetch('/api/ops/error-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          severity: event.severity,
          source: event.source,
          name: event.name,
          message: event.message,
          stackPreview: event.stackPreview,
          routeHint: event.routeHint,
        }),
        keepalive: true,
      }).catch(() => {
        // Never allow error reporting failures to crash the app
      });
    } catch {
      // ignore
    }
  }

  return event;
}

export function installGlobalCrashHandlers(): void {
  if (globalHandlersInstalled || typeof window === 'undefined') return;
  globalHandlersInstalled = true;

  window.addEventListener('error', (evt) => {
    const err = evt.error ?? evt.message ?? 'Uncaught runtime error';
    reportCrash('error', 'window.error', err);
  });

  window.addEventListener('unhandledrejection', (evt) => {
    reportCrash('error', 'window.unhandledrejection', evt.reason ?? 'Unhandled promise rejection');
  });
}
