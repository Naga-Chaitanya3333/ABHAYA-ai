import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type {
  AdminAuditLogRecord,
  AdminRecord,
  AdminRole,
  AuditSeverity,
  BackupRecord,
  BackupStatus,
  BackupType,
  ChangeRequestCategory,
  ChangeRequestRecord,
  ChangeRequestRisk,
  IncidentSeverity,
  IncidentStatus,
  MonitoredService,
  SystemIncidentRecord,
} from '../types/safety';
import { clampString, safeId } from '../utils/validation';
import { OperationType, db, handleFirestoreError } from './firebase';

export const PRIMARY_ADMIN_EMAIL = 'akhilnag87@gmail.com';

export interface AdminActor {
  uid: string;
  email: string;
  role: AdminRole;
}

function toMillis(value: unknown, fallback = Date.now()): number {
  if (value instanceof Timestamp) {
    return value.toMillis();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'object' && value !== null && 'seconds' in value) {
    const seconds = Number((value as { seconds: unknown }).seconds);
    if (Number.isFinite(seconds)) return seconds * 1000;
  }
  return fallback;
}

function isValidFirestoreId(raw: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(raw);
}

// ---------------------------------------------------------------------------
// Audit Logging (Append-Only, Immutable)
// ---------------------------------------------------------------------------
export async function logAdminAction(
  actor: AdminActor,
  entry: {
    action: string;
    targetType: string;
    targetId?: string;
    summary: string;
    severity?: AuditSeverity;
  }
): Promise<AdminAuditLogRecord> {
  const id = safeId('audit');
  const path = `adminAuditLogs/${id}`;
  const payload = {
    actorUid: actor.uid,
    actorEmail: clampString(actor.email.toLowerCase(), 160),
    actorRole: actor.role,
    action: clampString(entry.action, 80) || 'admin_action',
    targetType: clampString(entry.targetType, 60) || 'system',
    targetId: clampString(entry.targetId ?? '', 128),
    summary: clampString(entry.summary, 400) || 'Administrative action recorded',
    severity: entry.severity ?? 'info',
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'adminAuditLogs', id), payload);
    return {
      id,
      actorUid: payload.actorUid,
      actorEmail: payload.actorEmail,
      actorRole: payload.actorRole,
      action: payload.action,
      targetType: payload.targetType,
      targetId: payload.targetId,
      summary: payload.summary,
      severity: payload.severity,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listAdminAuditLogs(max = 50): Promise<AdminAuditLogRecord[]> {
  const bounded = Math.max(1, Math.min(100, Math.floor(max)));
  const path = 'adminAuditLogs';
  try {
    const q = query(
      collection(db, 'adminAuditLogs'),
      orderBy('createdAt', 'desc'),
      limit(bounded)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        actorUid: String(data.actorUid ?? ''),
        actorEmail: String(data.actorEmail ?? ''),
        actorRole:
          data.actorRole === 'primary_admin' ? 'primary_admin' : 'replacement_tech_admin',
        action: String(data.action ?? ''),
        targetType: String(data.targetType ?? ''),
        targetId: String(data.targetId ?? ''),
        summary: String(data.summary ?? ''),
        severity:
          data.severity === 'critical' || data.severity === 'warning'
            ? data.severity
            : 'info',
        createdAtMs: toMillis(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ---------------------------------------------------------------------------
// Admin RBAC Membership
// ---------------------------------------------------------------------------
export async function fetchAdminRecord(uid: string): Promise<AdminRecord | null> {
  if (!isValidFirestoreId(uid)) return null;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      uid: String(data.uid ?? uid),
      email: String(data.email ?? ''),
      displayName: String(data.displayName ?? ''),
      role: data.role === 'primary_admin' ? 'primary_admin' : 'replacement_tech_admin',
      status: data.status === 'revoked' ? 'revoked' : 'active',
      grantedBy: String(data.grantedBy ?? ''),
      notes: String(data.notes ?? ''),
      createdAtMs: toMillis(data.createdAt),
      updatedAtMs: toMillis(data.updatedAt),
    };
  } catch {
    // Non-admin accounts legitimately receive permission-denied or offline errors here.
    return null;
  }
}

export async function bootstrapPrimaryAdmin(user: {
  uid: string;
  email: string;
  displayName?: string | null;
}): Promise<AdminRecord> {
  const email = user.email.trim().toLowerCase();
  if (email !== PRIMARY_ADMIN_EMAIL) {
    throw new Error('Only the designated primary administrator email can bootstrap this role.');
  }
  const path = `admins/${user.uid}`;
  const displayName = clampString(user.displayName || 'Primary Administrator', 100);
  const payload = {
    uid: user.uid,
    email,
    displayName,
    role: 'primary_admin' as const,
    status: 'active' as const,
    grantedBy: email,
    notes: 'Bootstrapped primary administrator',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'admins', user.uid), payload);
    const now = Date.now();
    await logAdminAction(
      { uid: user.uid, email, role: 'primary_admin' },
      {
        action: 'primary_admin_bootstrapped',
        targetType: 'admin',
        targetId: user.uid,
        summary: `Primary admin role initialized for ${email}.`,
        severity: 'warning',
      }
    ).catch(() => {});
    return {
      uid: user.uid,
      email,
      displayName,
      role: 'primary_admin',
      status: 'active',
      grantedBy: email,
      notes: payload.notes,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listAdmins(max = 50): Promise<AdminRecord[]> {
  const bounded = Math.max(1, Math.min(100, Math.floor(max)));
  const path = 'admins';
  try {
    const q = query(collection(db, 'admins'), limit(bounded));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid ?? d.id),
          email: String(data.email ?? ''),
          displayName: String(data.displayName ?? ''),
          role:
            data.role === 'primary_admin'
              ? ('primary_admin' as const)
              : ('replacement_tech_admin' as const),
          status: data.status === 'revoked' ? ('revoked' as const) : ('active' as const),
          grantedBy: String(data.grantedBy ?? ''),
          notes: String(data.notes ?? ''),
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
        };
      })
      .sort((a, b) => a.role.localeCompare(b.role) || b.updatedAtMs - a.updatedAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertReplacementAdmin(
  actor: AdminActor,
  input: {
    uid: string;
    email: string;
    displayName: string;
    notes?: string;
  }
): Promise<AdminRecord> {
  if (actor.role !== 'primary_admin') {
    throw new Error('Only the Primary Administrator can appoint replacement technical admins.');
  }
  const cleanUid = input.uid.trim();
  const cleanEmail = input.email.trim().toLowerCase();
  const cleanName = clampString(input.displayName, 100);
  const cleanNotes = clampString(input.notes ?? '', 300);

  if (!isValidFirestoreId(cleanUid)) {
    throw new Error('Enter a valid Firebase User UID (letters, numbers, _ or - only).');
  }
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Enter a valid administrator email address.');
  }
  if (!cleanName) {
    throw new Error('Enter a display name for the replacement technical admin.');
  }

  const path = `admins/${cleanUid}`;
  try {
    const existingSnap = await getDoc(doc(db, 'admins', cleanUid));
    if (existingSnap.exists()) {
      await updateDoc(doc(db, 'admins', cleanUid), {
        displayName: cleanName,
        role: 'replacement_tech_admin',
        status: 'active',
        notes: cleanNotes,
        updatedAt: serverTimestamp(),
      });
      await logAdminAction(actor, {
        action: 'replacement_admin_reactivated',
        targetType: 'admin',
        targetId: cleanUid,
        summary: `Updated replacement technical admin ${cleanEmail}.`,
        severity: 'warning',
      }).catch(() => {});
      const prev = existingSnap.data();
      return {
        uid: cleanUid,
        email: String(prev.email ?? cleanEmail),
        displayName: cleanName,
        role: 'replacement_tech_admin',
        status: 'active',
        grantedBy: String(prev.grantedBy ?? actor.email),
        notes: cleanNotes,
        createdAtMs: toMillis(prev.createdAt),
        updatedAtMs: Date.now(),
      };
    }

    const payload = {
      uid: cleanUid,
      email: cleanEmail,
      displayName: cleanName,
      role: 'replacement_tech_admin' as const,
      status: 'active' as const,
      grantedBy: clampString(actor.email.toLowerCase(), 160),
      notes: cleanNotes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'admins', cleanUid), payload);
    await logAdminAction(actor, {
      action: 'replacement_admin_appointed',
      targetType: 'admin',
      targetId: cleanUid,
      summary: `Appointed replacement technical admin ${cleanEmail}.`,
      severity: 'warning',
    }).catch(() => {});
    const now = Date.now();
    return {
      uid: cleanUid,
      email: cleanEmail,
      displayName: cleanName,
      role: 'replacement_tech_admin',
      status: 'active',
      grantedBy: payload.grantedBy,
      notes: cleanNotes,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function revokeAdmin(
  actor: AdminActor,
  target: Pick<AdminRecord, 'uid' | 'email' | 'displayName' | 'role' | 'notes'>
): Promise<void> {
  if (actor.role !== 'primary_admin') {
    throw new Error('Only the Primary Administrator can revoke administrator access.');
  }
  if (target.email.toLowerCase() === PRIMARY_ADMIN_EMAIL) {
    throw new Error('The primary bootstrap account cannot be revoked here.');
  }
  const path = `admins/${target.uid}`;
  try {
    await updateDoc(doc(db, 'admins', target.uid), {
      displayName: clampString(target.displayName, 100),
      role: target.role,
      status: 'revoked',
      notes: clampString(target.notes || 'Access revoked', 300),
      updatedAt: serverTimestamp(),
    });
    await logAdminAction(actor, {
      action: 'admin_revoked',
      targetType: 'admin',
      targetId: target.uid,
      summary: `Revoked ${target.role} access for ${target.email}.`,
      severity: 'critical',
    }).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// System Incidents
// ---------------------------------------------------------------------------
export async function listSystemIncidents(max = 50): Promise<SystemIncidentRecord[]> {
  const bounded = Math.max(1, Math.min(100, Math.floor(max)));
  const path = 'systemIncidents';
  try {
    const q = query(
      collection(db, 'systemIncidents'),
      orderBy('createdAt', 'desc'),
      limit(bounded)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        service: String(data.service ?? 'worker') as MonitoredService,
        severity:
          data.severity === 'critical' || data.severity === 'degraded'
            ? data.severity
            : 'info',
        status:
          data.status === 'acknowledged' || data.status === 'resolved'
            ? data.status
            : 'open',
        title: String(data.title ?? ''),
        summary: String(data.summary ?? ''),
        reportedByUid: String(data.reportedByUid ?? ''),
        reportedByEmail: String(data.reportedByEmail ?? ''),
        aiDiagnosis: String(data.aiDiagnosis ?? ''),
        resolutionNote: String(data.resolutionNote ?? ''),
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSystemIncident(
  actor: AdminActor,
  input: {
    service: MonitoredService;
    severity: IncidentSeverity;
    title: string;
    summary: string;
  }
): Promise<SystemIncidentRecord> {
  const id = safeId('inc');
  const path = `systemIncidents/${id}`;
  const title = clampString(input.title, 140);
  const summary = clampString(input.summary, 800);
  if (!title || !summary) {
    throw new Error('Incident title and summary are required.');
  }
  const payload = {
    service: input.service,
    severity: input.severity,
    status: 'open' as const,
    title,
    summary,
    reportedByUid: actor.uid,
    reportedByEmail: clampString(actor.email.toLowerCase(), 160),
    aiDiagnosis: '',
    resolutionNote: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'systemIncidents', id), payload);
    await logAdminAction(actor, {
      action: 'incident_reported',
      targetType: 'incident',
      targetId: id,
      summary: `[${input.severity}] ${input.service}: ${title}`,
      severity: input.severity === 'critical' ? 'critical' : 'warning',
    }).catch(() => {});
    const now = Date.now();
    return {
      id,
      service: input.service,
      severity: input.severity,
      status: 'open',
      title,
      summary,
      reportedByUid: actor.uid,
      reportedByEmail: payload.reportedByEmail,
      aiDiagnosis: '',
      resolutionNote: '',
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSystemIncident(
  actor: AdminActor,
  incidentId: string,
  patch: {
    status: IncidentStatus;
    severity: IncidentSeverity;
    aiDiagnosis: string;
    resolutionNote: string;
  }
): Promise<void> {
  const path = `systemIncidents/${incidentId}`;
  try {
    await updateDoc(doc(db, 'systemIncidents', incidentId), {
      status: patch.status,
      severity: patch.severity,
      aiDiagnosis: clampString(patch.aiDiagnosis, 1500),
      resolutionNote: clampString(patch.resolutionNote, 500),
      updatedAt: serverTimestamp(),
    });
    await logAdminAction(actor, {
      action: `incident_${patch.status}`,
      targetType: 'incident',
      targetId: incidentId,
      summary: `Incident marked ${patch.status} (${patch.severity}).`,
      severity: patch.status === 'resolved' ? 'info' : 'warning',
    }).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Human-Approval Change Requests
// ---------------------------------------------------------------------------
export async function listChangeRequests(max = 50): Promise<ChangeRequestRecord[]> {
  const bounded = Math.max(1, Math.min(100, Math.floor(max)));
  const path = 'changeRequests';
  try {
    const q = query(
      collection(db, 'changeRequests'),
      orderBy('createdAt', 'desc'),
      limit(bounded)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title ?? ''),
        category: String(data.category ?? 'maintenance') as ChangeRequestCategory,
        description: String(data.description ?? ''),
        riskLevel:
          data.riskLevel === 'high' || data.riskLevel === 'medium'
            ? data.riskLevel
            : 'low',
        status:
          data.status === 'approved' || data.status === 'rejected'
            ? data.status
            : 'pending',
        proposedByUid: String(data.proposedByUid ?? ''),
        proposedByEmail: String(data.proposedByEmail ?? ''),
        proposedByRole:
          data.proposedByRole === 'primary_admin'
            ? 'primary_admin'
            : 'replacement_tech_admin',
        reviewerUid: String(data.reviewerUid ?? ''),
        reviewerEmail: String(data.reviewerEmail ?? ''),
        reviewNote: String(data.reviewNote ?? ''),
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createChangeRequest(
  actor: AdminActor,
  input: {
    title: string;
    category: ChangeRequestCategory;
    description: string;
    riskLevel: ChangeRequestRisk;
  }
): Promise<ChangeRequestRecord> {
  const id = safeId('chg');
  const path = `changeRequests/${id}`;
  const title = clampString(input.title, 140);
  const description = clampString(input.description, 1000);
  if (!title || !description) {
    throw new Error('Change request title and description are required.');
  }
  const payload = {
    title,
    category: input.category,
    description,
    riskLevel: input.riskLevel,
    status: 'pending' as const,
    proposedByUid: actor.uid,
    proposedByEmail: clampString(actor.email.toLowerCase(), 160),
    proposedByRole: actor.role,
    reviewerUid: '',
    reviewerEmail: '',
    reviewNote: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'changeRequests', id), payload);
    await logAdminAction(actor, {
      action: 'change_request_proposed',
      targetType: 'change_request',
      targetId: id,
      summary: `Proposed [${input.riskLevel}] ${input.category}: ${title}`,
      severity: input.riskLevel === 'high' ? 'warning' : 'info',
    }).catch(() => {});
    const now = Date.now();
    return {
      id,
      title,
      category: input.category,
      description,
      riskLevel: input.riskLevel,
      status: 'pending',
      proposedByUid: actor.uid,
      proposedByEmail: payload.proposedByEmail,
      proposedByRole: actor.role,
      reviewerUid: '',
      reviewerEmail: '',
      reviewNote: '',
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function reviewChangeRequest(
  actor: AdminActor,
  requestId: string,
  decision: 'approved' | 'rejected',
  reviewNote: string
): Promise<void> {
  if (actor.role !== 'primary_admin') {
    throw new Error('Only the Primary Administrator can approve or reject change requests.');
  }
  const path = `changeRequests/${requestId}`;
  try {
    await updateDoc(doc(db, 'changeRequests', requestId), {
      status: decision,
      reviewerUid: actor.uid,
      reviewerEmail: clampString(actor.email.toLowerCase(), 160),
      reviewNote: clampString(reviewNote, 500),
      updatedAt: serverTimestamp(),
    });
    await logAdminAction(actor, {
      action: `change_request_${decision}`,
      targetType: 'change_request',
      targetId: requestId,
      summary: `Change request ${decision}${reviewNote ? `: ${clampString(reviewNote, 120)}` : '.'}`,
      severity: decision === 'approved' ? 'warning' : 'info',
    }).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Backup & Restore Verification Metadata (No PII Stored Here)
// ---------------------------------------------------------------------------
export async function listBackupRecords(max = 50): Promise<BackupRecord[]> {
  const bounded = Math.max(1, Math.min(100, Math.floor(max)));
  const path = 'backupRecords';
  try {
    const q = query(
      collection(db, 'backupRecords'),
      orderBy('createdAt', 'desc'),
      limit(bounded)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        backupType: String(data.backupType ?? 'firestore_export') as BackupType,
        scope: String(data.scope ?? ''),
        targetRef: String(data.targetRef ?? ''),
        checksum: String(data.checksum ?? ''),
        status:
          data.status === 'verified' ||
          data.status === 'failed' ||
          data.status === 'restore_tested'
            ? data.status
            : 'scheduled',
        notes: String(data.notes ?? ''),
        recordedByUid: String(data.recordedByUid ?? ''),
        recordedByEmail: String(data.recordedByEmail ?? ''),
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createBackupRecord(
  actor: AdminActor,
  input: {
    backupType: BackupType;
    scope: string;
    targetRef: string;
    checksum?: string;
    status?: BackupStatus;
    notes?: string;
  }
): Promise<BackupRecord> {
  const id = safeId('bkp');
  const path = `backupRecords/${id}`;
  const scope = clampString(input.scope, 120);
  const targetRef = clampString(input.targetRef, 240);
  if (!scope || !targetRef) {
    throw new Error('Backup scope and target location reference are required.');
  }
  const payload = {
    backupType: input.backupType,
    scope,
    targetRef,
    checksum: clampString(input.checksum ?? '', 128),
    status: input.status ?? 'scheduled',
    notes: clampString(input.notes ?? '', 500),
    recordedByUid: actor.uid,
    recordedByEmail: clampString(actor.email.toLowerCase(), 160),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'backupRecords', id), payload);
    await logAdminAction(actor, {
      action: 'backup_recorded',
      targetType: 'backup',
      targetId: id,
      summary: `Logged ${input.backupType} (${payload.status}) for ${scope}.`,
      severity: payload.status === 'failed' ? 'warning' : 'info',
    }).catch(() => {});
    const now = Date.now();
    return {
      id,
      backupType: input.backupType,
      scope,
      targetRef,
      checksum: payload.checksum,
      status: payload.status,
      notes: payload.notes,
      recordedByUid: actor.uid,
      recordedByEmail: payload.recordedByEmail,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBackupRecord(
  actor: AdminActor,
  backupId: string,
  patch: {
    status: BackupStatus;
    checksum: string;
    notes: string;
  }
): Promise<void> {
  const path = `backupRecords/${backupId}`;
  try {
    await updateDoc(doc(db, 'backupRecords', backupId), {
      status: patch.status,
      checksum: clampString(patch.checksum, 128),
      notes: clampString(patch.notes, 500),
      updatedAt: serverTimestamp(),
    });
    await logAdminAction(actor, {
      action: `backup_${patch.status}`,
      targetType: 'backup',
      targetId: backupId,
      summary: `Updated backup status to ${patch.status}.`,
      severity: patch.status === 'failed' ? 'warning' : 'info',
    }).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
