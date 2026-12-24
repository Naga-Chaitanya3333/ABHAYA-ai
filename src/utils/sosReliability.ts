import type { SosContactAttemptStatus } from '../types/safety';

export type SosCloudSyncStatus = 'synced' | 'pending_retry' | 'local_only' | 'syncing';

export const DEFAULT_SOS_DEBOUNCE_MS = 3000;

/**
 * Generates an idempotent, Firestore-safe request ID for an SOS alert so retrying
 * a failed cloud write reuses the exact same document ID and prevents duplicates.
 */
export function createSosRequestId(nowMs = Date.now(), randomToken?: string): string {
  const token = (
    randomToken ??
    (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12))
  )
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 16);
  return `sos_${Math.max(0, Math.floor(nowMs))}_${token || 'req'}`;
}

export function shouldAllowSosTrigger(params: {
  hasActiveSos: boolean;
  countdownActive: boolean;
  isActivating: boolean;
  lastTriggerAtMs: number;
  nowMs?: number;
  debounceMs?: number;
}): { allowed: boolean; reason?: 'already_active' | 'countdown_active' | 'in_flight' | 'debounced' } {
  if (params.hasActiveSos) return { allowed: false, reason: 'already_active' };
  if (params.countdownActive) return { allowed: false, reason: 'countdown_active' };
  if (params.isActivating) return { allowed: false, reason: 'in_flight' };
  const now = params.nowMs ?? Date.now();
  const debounce = params.debounceMs ?? DEFAULT_SOS_DEBOUNCE_MS;
  if (params.lastTriggerAtMs > 0 && now - params.lastTriggerAtMs < debounce) {
    return { allowed: false, reason: 'debounced' };
  }
  return { allowed: true };
}

/**
 * Browser/PWA emergency actions open the device dialer/SMS/WhatsApp composer and
 * cannot observe carrier delivery. Only explicit user confirmation marks an
 * attempt as delivered/reached.
 */
export function canClaimDelivered(status: SosContactAttemptStatus | undefined): boolean {
  return status === 'user_confirmed';
}

export function isTransientCloudError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code).toLowerCase()
      : '';
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error ?? '').toLowerCase();
  if (
    code.includes('permission-denied') ||
    code.includes('unauthenticated') ||
    code.includes('invalid-argument')
  ) {
    return false;
  }
  return (
    code.includes('unavailable') ||
    code.includes('deadline-exceeded') ||
    code.includes('resource-exhausted') ||
    msg.includes('offline') ||
    msg.includes('network') ||
    msg.includes('timeout')
  );
}
