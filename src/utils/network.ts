export type NetworkErrorKind =
  | 'offline'
  | 'timeout'
  | 'unavailable'
  | 'rate_limited'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'bad_request'
  | 'server_error'
  | 'invalid_response';

export interface ResilientFetchOptions extends RequestInit {
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
  retryNonIdempotent?: boolean;
}

export function classifyHttpStatus(status: number): NetworkErrorKind {
  if (status === 400 || status === 405 || status === 422) return 'bad_request';
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 429) return 'rate_limited';
  if (status === 502 || status === 503 || status === 504) return 'unavailable';
  return 'server_error';
}

export function isRetryableHttpStatus(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

export function classifyNetworkError(err: unknown): NetworkErrorKind {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'offline';
  }
  if (err instanceof Error && err.name === 'AbortError') {
    return 'timeout';
  }
  return 'offline';
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Fetch wrapper with AbortController timeout and bounded exponential-backoff retry.
 * Retries transient network errors and HTTP 429/502/503/504 on idempotent methods
 * (or when retryNonIdempotent is explicitly opted in). Never retries 400/401/403/404.
 */
export async function resilientFetch(
  input: string,
  options: ResilientFetchOptions = {}
): Promise<Response> {
  const {
    timeoutMs = 10_000,
    retries = 1,
    retryDelayMs = 350,
    retryNonIdempotent = false,
    signal: externalSignal,
    ...fetchInit
  } = options;

  const method = (fetchInit.method || 'GET').toUpperCase();
  const canRetry = retryNonIdempotent || method === 'GET' || method === 'HEAD' || method === 'OPTIONS';
  const maxAttempts = canRetry ? Math.max(1, Math.min(4, retries + 1)) : 1;

  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const offlineErr = new Error('Device appears to be offline.');
      offlineErr.name = 'OfflineError';
      throw offlineErr;
    }

    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(input, {
        ...fetchInit,
        signal: controller.signal,
      });
      if (attempt < maxAttempts - 1 && isRetryableHttpStatus(res.status)) {
        const delay = retryDelayMs * Math.pow(2, attempt);
        await waitMs(delay);
        continue;
      }
      return res;
    } catch (err) {
      lastError = err;
      if (externalSignal?.aborted) {
        throw err;
      }
      if (attempt < maxAttempts - 1) {
        const delay = retryDelayMs * Math.pow(2, attempt);
        await waitMs(delay);
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Network request failed.');
}
