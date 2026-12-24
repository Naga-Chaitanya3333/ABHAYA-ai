import type {
  MonitoredService,
  OpsBackendHealth,
  OpsDiagnosisResponse,
} from '../types/safety';
import { firebaseConfig } from './firebase';
import { classifyHttpStatus, resilientFetch } from '../utils/network';

export async function fetchOpsHealth(): Promise<{
  health: OpsBackendHealth | null;
  latencyMs: number;
  reachable: boolean;
  error?: string;
}> {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    const res = await resilientFetch('/api/ops/health', {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      timeoutMs: 7000,
      retries: 1,
      retryDelayMs: 300,
    });
    const latencyMs = Math.max(
      1,
      Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt)
    );
    const contentType = res.headers.get('content-type') ?? '';
    if (!res.ok || !contentType.toLowerCase().includes('application/json')) {
      return {
        health: null,
        latencyMs,
        reachable: res.ok,
        error: `HTTP ${res.status}`,
      };
    }
    const data = (await res.json()) as OpsBackendHealth;
    return {
      health: data,
      latencyMs,
      reachable: true,
    };
  } catch (err: unknown) {
    const latencyMs = Math.max(
      1,
      Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt)
    );
    return {
      health: null,
      latencyMs,
      reachable: false,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function requestOpsDiagnosis(
  idToken: string,
  payload: {
    service: MonitoredService;
    title: string;
    summary: string;
    errorDetails?: string;
  }
): Promise<OpsDiagnosisResponse> {
  try {
    const res = await resilientFetch('/api/ops/diagnose', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        service: payload.service,
        title: payload.title.slice(0, 140),
        summary: payload.summary.slice(0, 800),
        errorDetails: (payload.errorDetails ?? '').slice(0, 800),
      }),
      timeoutMs: 25_000,
      retries: 0,
    });
    const contentType = res.headers.get('content-type') ?? '';
    const data = contentType.toLowerCase().includes('application/json')
      ? ((await res.json()) as Record<string, unknown>)
      : null;

    if (!res.ok) {
      const kind = classifyHttpStatus(res.status);
      const fallbackMsg =
        kind === 'unauthorized'
          ? 'Your session has expired or is unauthorized. Please sign in again and retry.'
          : kind === 'forbidden'
            ? 'Your account does not have administrator permission for AI diagnosis.'
            : `Diagnosis request failed (HTTP ${res.status}).`;
      const msg =
        data && typeof data.error === 'string' ? data.error : fallbackMsg;
      throw new Error(msg);
    }

    if (!data || typeof data.rootCauseHypothesis !== 'string') {
      throw new Error('Server returned an invalid diagnosis payload.');
    }

    return {
      severity:
        data.severity === 'critical' || data.severity === 'degraded'
          ? data.severity
          : 'info',
      rootCauseHypothesis: data.rootCauseHypothesis,
      recommendedSteps: Array.isArray(data.recommendedSteps)
        ? data.recommendedSteps.filter((s): s is string => typeof s === 'string').slice(0, 6)
        : [],
      suggestedCategory:
        data.suggestedCategory === 'security_rules' ||
        data.suggestedCategory === 'secret_rotation' ||
        data.suggestedCategory === 'deployment' ||
        data.suggestedCategory === 'role_change' ||
        data.suggestedCategory === 'backup_restore'
          ? data.suggestedCategory
          : 'maintenance',
      requiresHumanApproval: true,
      disclaimer:
        typeof data.disclaimer === 'string'
          ? data.disclaimer
          : 'Read-only advisory diagnosis. Human administrator approval is required before any production change.',
      providerUsed: data.providerUsed === 'backup' ? 'backup' : 'primary',
      modelUsed: typeof data.modelUsed === 'string' ? data.modelUsed : 'unknown',
    };
  } catch (err: unknown) {
    if (err instanceof Error) throw err;
    throw new Error('Unable to reach AI diagnosis endpoint right now.');
  }
}

export async function computeSha256Hex(text: string): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Web Crypto SHA-256 is unavailable in this browser.');
  }
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface SanitizedConfigManifest {
  app: 'ABHAYA 2.0';
  exportedAt: string;
  firebaseProjectId: string;
  firestoreDatabaseId: string;
  authDomain: string;
  containsSecrets: false;
  containsUserPii: false;
  requiredServerSecrets: string[];
  optionalBackupAiSecrets: string[];
  adminEndpoints: string[];
  backupScript: string;
  runbook: string;
}

export function buildSanitizedConfigManifest(): SanitizedConfigManifest {
  return {
    app: 'ABHAYA 2.0',
    exportedAt: new Date().toISOString(),
    firebaseProjectId: firebaseConfig.projectId,
    firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
    authDomain: firebaseConfig.authDomain,
    containsSecrets: false,
    containsUserPii: false,
    requiredServerSecrets: ['primary-gemini-key (see OPERATIONS_RUNBOOK.md)'],
    optionalBackupAiSecrets: [
      'primary-gemini-model-override',
      'backup-gemini-key',
      'backup-gemini-model',
      'backup-openai-compatible-key',
      'backup-openai-compatible-base-url',
      'backup-openai-compatible-model',
      'admin-email-allowlist',
    ],
    adminEndpoints: ['/api/guardian/health', '/api/guardian', '/api/ops/health', '/api/ops/diagnose'],
    backupScript: 'scripts/backup-firestore.sh',
    runbook: 'OPERATIONS_RUNBOOK.md',
  };
}
