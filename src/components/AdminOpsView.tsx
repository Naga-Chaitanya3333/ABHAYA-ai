import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Database,
  Download,
  Lock,
  RefreshCw,
  Shield,
  ShieldAlert,
  Sparkles,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import {
  PRIMARY_ADMIN_EMAIL,
  bootstrapPrimaryAdmin,
  createBackupRecord,
  createChangeRequest,
  createSystemIncident,
  listAdminAuditLogs,
  listAdmins,
  listBackupRecords,
  listChangeRequests,
  listSystemIncidents,
  reviewChangeRequest,
  revokeAdmin,
  updateBackupRecord,
  updateSystemIncident,
  upsertReplacementAdmin,
  type AdminActor,
} from '../services/adminService';
import { firebaseConfig, testFirestoreConnection } from '../services/firebase';
import {
  buildSanitizedConfigManifest,
  computeSha256Hex,
  fetchOpsHealth,
  requestOpsDiagnosis,
} from '../services/opsService';
import type {
  AdminAuditLogRecord,
  AdminRecord,
  BackupRecord,
  BackupStatus,
  BackupType,
  ChangeRequestCategory,
  ChangeRequestRecord,
  ChangeRequestRisk,
  IncidentSeverity,
  IncidentStatus,
  MonitoredService,
  OpsBackendHealth,
  OpsDiagnosisResponse,
  SystemIncidentRecord,
} from '../types/safety';
import { formatFirestoreErrorForUser, formatTimestamp } from '../utils/validation';

type OpsTab = 'health' | 'incidents' | 'backups' | 'approvals' | 'roles';

interface ServiceProbe {
  id: MonitoredService;
  status: 'ok' | 'degraded' | 'offline' | 'unconfigured';
  detail: string;
  latencyMs?: number;
}

export function AdminOpsView() {
  const {
    user,
    isVerified,
    adminRole,
    isAdmin,
    isPrimaryAdmin,
    canBootstrapPrimaryAdmin,
    refreshAdminRole,
  } = useAuth();
  const { languageMeta, t } = useLanguage();

  const [activeTab, setActiveTab] = useState<OpsTab>('health');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Health tab state
  const [probes, setProbes] = useState<ServiceProbe[]>([]);
  const [backendHealth, setBackendHealth] = useState<OpsBackendHealth | null>(null);
  const [probing, setProbing] = useState(false);
  const [lastCheckedMs, setLastCheckedMs] = useState<number | null>(null);

  // Firestore operational lists
  const [incidents, setIncidents] = useState<SystemIncidentRecord[]>([]);
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [requests, setRequests] = useState<ChangeRequestRecord[]>([]);
  const [admins, setAdmins] = useState<AdminRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRecord[]>([]);
  const [loadingLists, setLoadingLists] = useState(false);

  // Incident form + AI diagnosis
  const [incService, setIncService] = useState<MonitoredService>('worker');
  const [incSeverity, setIncSeverity] = useState<IncidentSeverity>('degraded');
  const [incTitle, setIncTitle] = useState('');
  const [incSummary, setIncSummary] = useState('');
  const [diagnosingId, setDiagnosingId] = useState<string | null>(null);
  const [latestDiagnosis, setLatestDiagnosis] = useState<OpsDiagnosisResponse | null>(null);

  // Backup form
  const [bkpType, setBkpType] = useState<BackupType>('firestore_export');
  const [bkpScope, setBkpScope] = useState('users + ops metadata');
  const [bkpTargetRef, setBkpTargetRef] = useState('');
  const [bkpChecksum, setBkpChecksum] = useState('');
  const [bkpNotes, setBkpNotes] = useState('');

  // Change request form
  const [reqTitle, setReqTitle] = useState('');
  const [reqCategory, setReqCategory] = useState<ChangeRequestCategory>('maintenance');
  const [reqRisk, setReqRisk] = useState<ChangeRequestRisk>('medium');
  const [reqDescription, setReqDescription] = useState('');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  // Replacement admin form
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminNotes, setNewAdminNotes] = useState('');

  const actor: AdminActor | null =
    user && user.email && adminRole
      ? {
          uid: user.uid,
          email: user.email,
          role: adminRole,
        }
      : null;

  const runHealthChecks = useCallback(async () => {
    setProbing(true);
    setError('');
    try {
      const [dbProbe, opsProbe] = await Promise.all([
        testFirestoreConnection(),
        fetchOpsHealth(),
      ]);

      setBackendHealth(opsProbe.health);
      const swSupported = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
      const online = typeof navigator !== 'undefined' ? navigator.onLine : true;

      const results: ServiceProbe[] = [
        {
          id: 'auth',
          status: user && isVerified ? 'ok' : user ? 'degraded' : 'offline',
          detail:
            user && isVerified
              ? t('adminProbeAuthVerified')
              : user
                ? t('adminProbeAuthUnverified')
                : t('adminProbeSignedOut'),
        },
        {
          id: 'firestore',
          status: dbProbe.reachable ? 'ok' : 'offline',
          detail: dbProbe.detail,
          latencyMs: dbProbe.latencyMs,
        },
        {
          id: 'worker',
          status: opsProbe.reachable && opsProbe.health?.ok ? 'ok' : 'offline',
          detail: opsProbe.health
            ? `${opsProbe.health.runtime}`
            : opsProbe.error || t('adminProbeUnreachable'),
          latencyMs: opsProbe.latencyMs,
        },
        {
          id: 'ai_primary',
          status: !opsProbe.reachable
            ? 'offline'
            : opsProbe.health?.aiPrimary.configured
              ? 'ok'
              : 'unconfigured',
          detail: opsProbe.health?.aiPrimary.configured
            ? opsProbe.health.aiPrimary.model
            : t('adminProbeKeyMissing'),
        },
        {
          id: 'ai_backup',
          status: !opsProbe.reachable
            ? 'offline'
            : opsProbe.health?.aiBackup.configured
              ? 'ok'
              : 'unconfigured',
          detail: opsProbe.health?.aiBackup.configured
            ? `${opsProbe.health.aiBackup.provider}: ${opsProbe.health.aiBackup.model}`
            : t('adminProbeBackupOptional'),
        },
        {
          id: 'sos',
          status: 'ok',
          detail: t('adminProbeSosReady'),
        },
        {
          id: 'pwa',
          status: online && swSupported ? 'ok' : online ? 'degraded' : 'offline',
          detail: swSupported ? t('adminProbeSwSupported') : t('adminProbeSwUnavailable'),
        },
      ];
      setProbes(results);
      setLastCheckedMs(Date.now());
    } finally {
      setProbing(false);
    }
  }, [isVerified, t, user]);

  const loadOperationalData = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingLists(true);
    try {
      const [incList, bkpList, reqList, admList, logList] = await Promise.allSettled([
        listSystemIncidents(50),
        listBackupRecords(50),
        listChangeRequests(50),
        listAdmins(50),
        listAdminAuditLogs(50),
      ]);
      if (incList.status === 'fulfilled') setIncidents(incList.value);
      if (bkpList.status === 'fulfilled') setBackups(bkpList.value);
      if (reqList.status === 'fulfilled') setRequests(reqList.value);
      if (admList.status === 'fulfilled') setAdmins(admList.value);
      if (logList.status === 'fulfilled') setAuditLogs(logList.value);
    } finally {
      setLoadingLists(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin && !canBootstrapPrimaryAdmin) return;
    void runHealthChecks();
    if (isAdmin && !canBootstrapPrimaryAdmin) {
      void loadOperationalData();
    }
  }, [canBootstrapPrimaryAdmin, isAdmin, loadOperationalData, runHealthChecks]);

  if (!user || (!isAdmin && !canBootstrapPrimaryAdmin)) {
    return (
      <section className="abhaya-panel rounded-2xl p-8 max-w-xl mx-auto text-center space-y-4">
        <Lock className="w-8 h-8 text-amber-300 mx-auto" />
        <h1 className="text-xl font-semibold text-white">{t('adminAccessDeniedTitle')}</h1>
        <p className="text-sm text-slate-400 leading-relaxed">{t('adminAccessDeniedDesc')}</p>
      </section>
    );
  }

  const handleBootstrap = async () => {
    if (!user?.email) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await bootstrapPrimaryAdmin({
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
      });
      await refreshAdminRole();
      await loadOperationalData();
      setNotice(t('adminBootstrapSuccess'));
    } catch (err) {
      setError(formatFirestoreErrorForUser(err, t('adminErrGeneric')));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateIncident = async (e: FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await createSystemIncident(actor, {
        service: incService,
        severity: incSeverity,
        title: incTitle,
        summary: incSummary,
      });
      setIncTitle('');
      setIncSummary('');
      await loadOperationalData();
      setNotice(t('adminIncidentSaved'));
    } catch (err) {
      setError(formatFirestoreErrorForUser(err, t('adminErrGeneric')));
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateIncidentStatus = async (
    item: SystemIncidentRecord,
    nextStatus: IncidentStatus
  ) => {
    if (!actor) return;
    setBusy(true);
    setError('');
    try {
      await updateSystemIncident(actor, item.id, {
        status: nextStatus,
        severity: item.severity,
        aiDiagnosis: item.aiDiagnosis,
        resolutionNote: item.resolutionNote,
      });
      await loadOperationalData();
    } catch (err) {
      setError(formatFirestoreErrorForUser(err, t('adminErrGeneric')));
    } finally {
      setBusy(false);
    }
  };

  const handleDiagnoseIncident = async (item: SystemIncidentRecord) => {
    if (!user || !actor) return;
    setDiagnosingId(item.id);
    setError('');
    setNotice('');
    try {
      const idToken = await user.getIdToken();
      const diagnosis = await requestOpsDiagnosis(idToken, {
        service: item.service,
        title: item.title,
        summary: item.summary,
      });
      setLatestDiagnosis(diagnosis);
      const formatted = `[${diagnosis.providerUsed}:${diagnosis.modelUsed}] ${diagnosis.rootCauseHypothesis} | Steps: ${diagnosis.recommendedSteps.join('; ')}`;
      await updateSystemIncident(actor, item.id, {
        status: item.status,
        severity: diagnosis.severity,
        aiDiagnosis: formatted,
        resolutionNote: item.resolutionNote,
      });
      await loadOperationalData();
      setNotice(t('adminDiagnosisReady'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminErrGeneric'));
    } finally {
      setDiagnosingId(null);
    }
  };

  const handleDownloadManifest = async () => {
    setError('');
    try {
      const manifest = buildSanitizedConfigManifest();
      const json = JSON.stringify(manifest, null, 2);
      const checksum = await computeSha256Hex(json);
      setBkpType('config_checksum');
      setBkpScope('sanitized_config_manifest');
      setBkpTargetRef(`abhaya-config-manifest-${manifest.exportedAt.slice(0, 10)}.json`);
      setBkpChecksum(checksum);

      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `abhaya-config-manifest-${manifest.exportedAt.slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice(t('adminManifestDownloaded'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminErrGeneric'));
    }
  };

  const handleCopyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setNotice(t('copied'));
    } catch {
      setError(t('copyFailed'));
    }
  };

  const handleCreateBackup = async (e: FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await createBackupRecord(actor, {
        backupType: bkpType,
        scope: bkpScope,
        targetRef: bkpTargetRef,
        checksum: bkpChecksum,
        status: bkpChecksum ? 'verified' : 'scheduled',
        notes: bkpNotes,
      });
      setBkpTargetRef('');
      setBkpChecksum('');
      setBkpNotes('');
      await loadOperationalData();
      setNotice(t('adminBackupSaved'));
    } catch (err) {
      setError(formatFirestoreErrorForUser(err, t('adminErrGeneric')));
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateBackupStatus = async (item: BackupRecord, status: BackupStatus) => {
    if (!actor) return;
    setBusy(true);
    setError('');
    try {
      await updateBackupRecord(actor, item.id, {
        status,
        checksum: item.checksum,
        notes: item.notes,
      });
      await loadOperationalData();
    } catch (err) {
      setError(formatFirestoreErrorForUser(err, t('adminErrGeneric')));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateChangeRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await createChangeRequest(actor, {
        title: reqTitle,
        category: reqCategory,
        description: reqDescription,
        riskLevel: reqRisk,
      });
      setReqTitle('');
      setReqDescription('');
      await loadOperationalData();
      setNotice(t('adminApprovalSubmitted'));
    } catch (err) {
      setError(formatFirestoreErrorForUser(err, t('adminErrGeneric')));
    } finally {
      setBusy(false);
    }
  };

  const handleReviewRequest = async (
    requestId: string,
    decision: 'approved' | 'rejected'
  ) => {
    if (!actor || !isPrimaryAdmin) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await reviewChangeRequest(actor, requestId, decision, reviewNotes[requestId] ?? '');
      await loadOperationalData();
      setNotice(
        decision === 'approved' ? t('adminApprovalApproved') : t('adminApprovalRejected')
      );
    } catch (err) {
      setError(formatFirestoreErrorForUser(err, t('adminErrGeneric')));
    } finally {
      setBusy(false);
    }
  };

  const handleAddReplacementAdmin = async (e: FormEvent) => {
    e.preventDefault();
    if (!actor || !isPrimaryAdmin) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await upsertReplacementAdmin(actor, {
        uid: newAdminUid,
        email: newAdminEmail,
        displayName: newAdminName,
        notes: newAdminNotes,
      });
      setNewAdminUid('');
      setNewAdminEmail('');
      setNewAdminName('');
      setNewAdminNotes('');
      await loadOperationalData();
      setNotice(t('adminRoleSaved'));
    } catch (err) {
      setError(formatFirestoreErrorForUser(err, t('adminErrGeneric')));
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeAdmin = async (target: AdminRecord) => {
    if (!actor || !isPrimaryAdmin) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await revokeAdmin(actor, target);
      await loadOperationalData();
      setNotice(t('adminRoleRevoked'));
    } catch (err) {
      setError(formatFirestoreErrorForUser(err, t('adminErrGeneric')));
    } finally {
      setBusy(false);
    }
  };

  const statusTone = (status: ServiceProbe['status']) => {
    if (status === 'ok') return 'border-emerald-500/40 bg-emerald-950/35 text-emerald-200';
    if (status === 'degraded' || status === 'unconfigured') {
      return 'border-amber-500/40 bg-amber-950/35 text-amber-200';
    }
    return 'border-red-500/40 bg-red-950/35 text-red-200';
  };

  const exportCmd = `bash scripts/backup-firestore.sh export gs://YOUR_BACKUP_BUCKET/abhaya`;
  const restoreCmd = `bash scripts/backup-firestore.sh restore gs://YOUR_BACKUP_BUCKET/abhaya/TIMESTAMP --confirm-restore`;

  const serviceLabels: Record<MonitoredService, string> = {
    auth: t('adminServiceAuth'),
    firestore: t('adminServiceFirestore'),
    ai_primary: t('adminServiceAiPrimary'),
    ai_backup: t('adminServiceAiBackup'),
    worker: t('adminServiceWorker'),
    sos: t('adminServiceSos'),
    pwa: t('adminServicePwa'),
  };

  const tabs: { id: OpsTab; label: string; icon: typeof Activity }[] = [
    { id: 'health', label: t('adminTabHealth'), icon: Activity },
    { id: 'incidents', label: t('adminTabIncidents'), icon: AlertTriangle },
    { id: 'backups', label: t('adminTabBackups'), icon: Database },
    { id: 'approvals', label: t('adminTabApprovals'), icon: ClipboardCheck },
    { id: 'roles', label: t('adminTabRoles'), icon: Users },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <p className="text-xs font-medium text-violet-300 flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5" />
            <span>
              {isPrimaryAdmin ? t('adminRolePrimary') : t('adminRoleReplacement')}
            </span>
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold text-white mt-1">
            {t('adminTitle')}
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-2xl">{t('adminSubtitle')}</p>
        </div>

        <button
          type="button"
          onClick={() => {
            void runHealthChecks();
            if (isAdmin && !canBootstrapPrimaryAdmin) void loadOperationalData();
          }}
          disabled={probing || loadingLists}
          className="min-h-[42px] px-4 rounded-lg bg-[#131C31] hover:bg-[#1C2742] border border-white/12 text-xs font-medium text-white inline-flex items-center gap-2 self-start sm:self-auto disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${probing || loadingLists ? 'animate-spin' : ''}`} />
          <span>{t('adminRefreshAll')}</span>
        </button>
      </div>

      {/* First-time Primary Admin Firestore bootstrap banner */}
      {canBootstrapPrimaryAdmin && (
        <div className="rounded-xl border border-violet-500/45 bg-violet-950/35 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-white">{t('adminBootstrapTitle')}</p>
            <p className="text-xs text-slate-200/90 leading-relaxed">
              {t('adminBootstrapDesc', { email: PRIMARY_ADMIN_EMAIL })}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleBootstrap()}
            className="min-h-[42px] px-5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold whitespace-nowrap self-start sm:self-center disabled:opacity-60"
          >
            {t('adminBootstrapBtn')}
          </button>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {notice && (
        <div role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Privacy / Human-approval guard notice */}
      <div className="rounded-xl bg-[#131C31]/80 border border-white/10 px-4 py-3 text-xs text-slate-300 flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
        <p className="leading-relaxed">{t('adminGuardNotice')}</p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3" role="tablist">
        {tabs.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(id)}
              className={`min-h-[40px] px-4 rounded-lg text-xs font-medium inline-flex items-center gap-2 transition-colors ${
                active
                  ? 'bg-violet-600 text-white'
                  : 'bg-[#131C31] hover:bg-[#1C2742] text-slate-300 border border-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Service Health */}
      {activeTab === 'health' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>
              {t('adminProjectLabel')}: <span className="font-mono text-slate-200">{firebaseConfig.projectId}</span>
            </span>
            {lastCheckedMs && (
              <span className="tabular-nums">
                {formatTimestamp(lastCheckedMs, languageMeta.bcp47)}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {probes.map((p) => (
              <div
                key={p.id}
                className={`rounded-xl border p-4 space-y-1.5 ${statusTone(p.status)}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-white">{serviceLabels[p.id]}</p>
                  <span className="text-[11px] font-mono uppercase">{p.status}</span>
                </div>
                <p className="text-xs opacity-90 break-words">{p.detail}</p>
                {typeof p.latencyMs === 'number' && (
                  <p className="text-[11px] font-mono opacity-80 tabular-nums">{p.latencyMs} ms</p>
                )}
              </div>
            ))}
          </div>

          <div className="rounded-xl abhaya-surface p-5 space-y-2 text-xs text-slate-300">
            <p className="font-semibold text-white">{t('adminUptimeHonestyTitle')}</p>
            <p className="leading-relaxed text-slate-400">{t('adminUptimeHonestyDesc')}</p>
            {backendHealth && (
              <p className="font-mono text-[11px] text-slate-400 pt-1">
                Endpoints: {backendHealth.endpoints.join(' · ')}
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Incidents & Read-Only AI Diagnosis */}
      {activeTab === 'incidents' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleCreateIncident} className="lg:col-span-5 abhaya-panel rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-white">{t('adminReportIncidentTitle')}</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">{t('adminFieldService')}</label>
                <select
                  value={incService}
                  onChange={(e) => setIncService(e.target.value as MonitoredService)}
                  className="w-full h-10 px-2.5 rounded-lg bg-[#0B1120] border border-white/15 text-xs text-white"
                >
                  {(Object.keys(serviceLabels) as MonitoredService[]).map((s) => (
                    <option key={s} value={s}>{serviceLabels[s]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">{t('adminFieldSeverity')}</label>
                <select
                  value={incSeverity}
                  onChange={(e) => setIncSeverity(e.target.value as IncidentSeverity)}
                  className="w-full h-10 px-2.5 rounded-lg bg-[#0B1120] border border-white/15 text-xs text-white"
                >
                  <option value="info">info</option>
                  <option value="degraded">degraded</option>
                  <option value="critical">critical</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">{t('adminFieldTitle')}</label>
              <input
                type="text"
                required
                maxLength={140}
                value={incTitle}
                onChange={(e) => setIncTitle(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">{t('adminFieldSummary')}</label>
              <textarea
                required
                rows={3}
                maxLength={800}
                value={incSummary}
                onChange={(e) => setIncSummary(e.target.value)}
                className="w-full p-3 rounded-lg bg-[#0B1120] border border-white/15 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              disabled={busy || canBootstrapPrimaryAdmin}
              className="min-h-[42px] px-5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold disabled:opacity-60"
            >
              {t('adminSubmitIncident')}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            {latestDiagnosis && (
              <div className="rounded-xl border border-violet-500/45 bg-violet-950/30 p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-violet-300" />
                    <span>{t('adminDiagnosisTitle')}</span>
                  </span>
                  <span className="font-mono text-[11px] text-violet-200">
                    {latestDiagnosis.providerUsed}: {latestDiagnosis.modelUsed}
                  </span>
                </div>
                <p className="text-slate-200 leading-relaxed">{latestDiagnosis.rootCauseHypothesis}</p>
                {latestDiagnosis.recommendedSteps.length > 0 && (
                  <ul className="list-disc ps-4 text-slate-300 space-y-1">
                    {latestDiagnosis.recommendedSteps.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ul>
                )}
                <p className="text-[11px] text-amber-200/90 italic">{latestDiagnosis.disclaimer}</p>
              </div>
            )}

            {incidents.length === 0 ? (
              <div className="abhaya-surface rounded-xl p-6 text-xs text-slate-400">
                {t('adminNoIncidents')}
              </div>
            ) : (
              incidents.map((item) => (
                <article key={item.id} className="abhaya-surface rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-white">{item.title}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {serviceLabels[item.service]} · {item.severity} · {item.status} ·{' '}
                        {formatTimestamp(item.createdAtMs, languageMeta.bcp47)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={diagnosingId === item.id}
                        onClick={() => void handleDiagnoseIncident(item)}
                        className="min-h-[32px] px-2.5 rounded-lg bg-violet-600/25 hover:bg-violet-600/40 border border-violet-400/40 text-[11px] text-violet-100 inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>
                          {diagnosingId === item.id ? t('loadingText') : t('adminRunAiDiagnosis')}
                        </span>
                      </button>
                      {item.status === 'open' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleUpdateIncidentStatus(item, 'acknowledged')}
                          className="min-h-[32px] px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] text-white"
                        >
                          {t('adminAcknowledge')}
                        </button>
                      )}
                      {item.status !== 'resolved' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleUpdateIncidentStatus(item, 'resolved')}
                          className="min-h-[32px] px-2.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 text-[11px] text-emerald-200"
                        >
                          {t('adminResolve')}
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{item.summary}</p>
                  {item.aiDiagnosis && (
                    <p className="text-[11px] text-violet-200/90 bg-[#0B1120] border border-white/10 rounded-lg p-2.5 leading-relaxed">
                      {item.aiDiagnosis}
                    </p>
                  )}
                </article>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Backups & Recovery */}
      {activeTab === 'backups' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="abhaya-surface rounded-2xl p-5 space-y-3">
              <h2 className="text-base font-semibold text-white">{t('adminBackupToolsTitle')}</h2>
              <p className="text-xs text-slate-400 leading-relaxed">{t('adminBackupToolsDesc')}</p>
              <button
                type="button"
                onClick={() => void handleDownloadManifest()}
                className="min-h-[42px] px-4 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>{t('adminDownloadManifest')}</span>
              </button>

              <div className="space-y-2 pt-2 border-t border-white/10 text-xs">
                <div className="flex items-center justify-between gap-2 bg-[#0B1120] border border-white/10 rounded-lg p-2.5">
                  <code className="text-[11px] text-slate-200 truncate">{exportCmd}</code>
                  <button
                    type="button"
                    onClick={() => void handleCopyCommand(exportCmd)}
                    aria-label={t('copy')}
                    className="p-1.5 rounded bg-white/10 hover:bg-white/15 text-white shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 bg-[#0B1120] border border-white/10 rounded-lg p-2.5">
                  <code className="text-[11px] text-slate-200 truncate">{restoreCmd}</code>
                  <button
                    type="button"
                    onClick={() => void handleCopyCommand(restoreCmd)}
                    aria-label={t('copy')}
                    className="p-1.5 rounded bg-white/10 hover:bg-white/15 text-white shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </section>

            <form onSubmit={handleCreateBackup} className="abhaya-panel rounded-2xl p-5 space-y-3">
              <h2 className="text-base font-semibold text-white">{t('adminLogBackupTitle')}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={bkpType}
                  onChange={(e) => setBkpType(e.target.value as BackupType)}
                  className="h-10 px-2.5 rounded-lg bg-[#0B1120] border border-white/15 text-xs text-white"
                >
                  <option value="firestore_export">firestore_export</option>
                  <option value="config_checksum">config_checksum</option>
                  <option value="local_user_snapshot">local_user_snapshot</option>
                </select>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={bkpScope}
                  onChange={(e) => setBkpScope(e.target.value)}
                  placeholder={t('adminBackupScopePlaceholder')}
                  className="h-10 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-xs text-white"
                />
              </div>
              <input
                type="text"
                required
                maxLength={240}
                value={bkpTargetRef}
                onChange={(e) => setBkpTargetRef(e.target.value)}
                placeholder={t('adminBackupRefPlaceholder')}
                className="w-full h-10 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-xs text-white"
              />
              <input
                type="text"
                maxLength={128}
                value={bkpChecksum}
                onChange={(e) => setBkpChecksum(e.target.value)}
                placeholder={t('adminBackupChecksumPlaceholder')}
                className="w-full h-10 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-xs font-mono text-white"
              />
              <input
                type="text"
                maxLength={500}
                value={bkpNotes}
                onChange={(e) => setBkpNotes(e.target.value)}
                placeholder={t('adminFieldNotes')}
                className="w-full h-10 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-xs text-white"
              />
              <button
                type="submit"
                disabled={busy || canBootstrapPrimaryAdmin}
                className="min-h-[42px] px-5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold disabled:opacity-60"
              >
                {t('adminSaveBackupBtn')}
              </button>
            </form>
          </div>

          <div className="space-y-3">
            {backups.length === 0 ? (
              <div className="abhaya-surface rounded-xl p-6 text-xs text-slate-400">
                {t('adminNoBackups')}
              </div>
            ) : (
              backups.map((b) => (
                <div key={b.id} className="abhaya-surface rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-semibold text-white truncate">{b.scope}</p>
                    <p className="text-[11px] font-mono text-slate-400 truncate">{b.targetRef}</p>
                    <p className="text-[11px] text-slate-400">
                      {b.backupType} · {b.status} · {formatTimestamp(b.createdAtMs, languageMeta.bcp47)}
                    </p>
                    {b.checksum && (
                      <p className="text-[10px] font-mono text-emerald-300/90 break-all">
                        SHA-256: {b.checksum}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleUpdateBackupStatus(b, 'verified')}
                      className="min-h-[34px] px-3 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] text-white"
                    >
                      {t('adminMarkVerified')}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleUpdateBackupStatus(b, 'restore_tested')}
                      className="min-h-[34px] px-3 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 text-[11px] text-emerald-200"
                    >
                      {t('adminMarkRestoreTested')}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Human-Approval Queue */}
      {activeTab === 'approvals' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleCreateChangeRequest} className="lg:col-span-5 abhaya-panel rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-white">{t('adminProposeChangeTitle')}</h2>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={reqCategory}
                onChange={(e) => setReqCategory(e.target.value as ChangeRequestCategory)}
                className="h-10 px-2.5 rounded-lg bg-[#0B1120] border border-white/15 text-xs text-white"
              >
                <option value="maintenance">maintenance</option>
                <option value="security_rules">security_rules</option>
                <option value="secret_rotation">secret_rotation</option>
                <option value="deployment">deployment</option>
                <option value="role_change">role_change</option>
                <option value="backup_restore">backup_restore</option>
              </select>
              <select
                value={reqRisk}
                onChange={(e) => setReqRisk(e.target.value as ChangeRequestRisk)}
                className="h-10 px-2.5 rounded-lg bg-[#0B1120] border border-white/15 text-xs text-white"
              >
                <option value="low">low</option>
                <option value="medium">medium</option>
                <option value="high">high</option>
              </select>
            </div>
            <input
              type="text"
              required
              maxLength={140}
              value={reqTitle}
              onChange={(e) => setReqTitle(e.target.value)}
              placeholder={t('adminFieldTitle')}
              className="w-full h-10 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-xs text-white"
            />
            <textarea
              required
              rows={3}
              maxLength={1000}
              value={reqDescription}
              onChange={(e) => setReqDescription(e.target.value)}
              placeholder={t('adminFieldSummary')}
              className="w-full p-3 rounded-lg bg-[#0B1120] border border-white/15 text-xs text-white"
            />
            <button
              type="submit"
              disabled={busy || canBootstrapPrimaryAdmin}
              className="min-h-[42px] px-5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold disabled:opacity-60"
            >
              {t('adminProposeBtn')}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {requests.length === 0 ? (
              <div className="abhaya-surface rounded-xl p-6 text-xs text-slate-400">
                {t('adminNoApprovals')}
              </div>
            ) : (
              requests.map((r) => (
                <article key={r.id} className="abhaya-surface rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-white">{r.title}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {r.category} · risk: {r.riskLevel} · {r.status} · {r.proposedByEmail}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{r.description}</p>
                  {r.status === 'pending' && isPrimaryAdmin && (
                    <div className="space-y-2 pt-2 border-t border-white/10">
                      <input
                        type="text"
                        maxLength={500}
                        value={reviewNotes[r.id] ?? ''}
                        onChange={(e) =>
                          setReviewNotes((prev) => ({ ...prev, [r.id]: e.target.value }))
                        }
                        placeholder={t('adminReviewNotePlaceholder')}
                        className="w-full h-9 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-xs text-white"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReviewRequest(r.id, 'approved')}
                          className="min-h-[34px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{t('adminApproveBtn')}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReviewRequest(r.id, 'rejected')}
                          className="min-h-[34px] px-3.5 rounded-lg bg-red-600/80 hover:bg-red-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>{t('adminRejectBtn')}</span>
                        </button>
                      </div>
                    </div>
                  )}
                  {r.status !== 'pending' && (
                    <p className="text-[11px] text-slate-400">
                      {r.reviewerEmail} · {r.reviewNote || r.status}
                    </p>
                  )}
                </article>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 5: Roles & Immutable Audit Log */}
      {activeTab === 'roles' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {isPrimaryAdmin ? (
              <form
                onSubmit={handleAddReplacementAdmin}
                className="lg:col-span-5 abhaya-panel rounded-2xl p-5 space-y-3"
              >
                <h2 className="text-base font-semibold text-white inline-flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-violet-300" />
                  <span>{t('adminAppointTitle')}</span>
                </h2>
                <p className="text-xs text-slate-400 leading-relaxed">{t('adminAppointDesc')}</p>
                <input
                  type="text"
                  required
                  value={newAdminUid}
                  onChange={(e) => setNewAdminUid(e.target.value)}
                  placeholder={t('adminUidPlaceholder')}
                  className="w-full h-10 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-xs font-mono text-white"
                />
                <input
                  type="email"
                  required
                  value={newAdminEmail}
                  onChange={(e) => setNewAdminEmail(e.target.value)}
                  placeholder={t('authEmail')}
                  className="w-full h-10 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-xs text-white"
                />
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={newAdminName}
                  onChange={(e) => setNewAdminName(e.target.value)}
                  placeholder={t('authFullName')}
                  className="w-full h-10 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-xs text-white"
                />
                <input
                  type="text"
                  maxLength={300}
                  value={newAdminNotes}
                  onChange={(e) => setNewAdminNotes(e.target.value)}
                  placeholder={t('adminFieldNotes')}
                  className="w-full h-10 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={busy || canBootstrapPrimaryAdmin}
                  className="min-h-[42px] px-5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold disabled:opacity-60"
                >
                  {t('adminAppointBtn')}
                </button>
              </form>
            ) : (
              <div className="lg:col-span-5 abhaya-surface rounded-2xl p-5 text-xs text-slate-300 space-y-2">
                <p className="font-semibold text-white">{t('adminReplacementScopeTitle')}</p>
                <p className="leading-relaxed text-slate-400">{t('adminReplacementScopeDesc')}</p>
              </div>
            )}

            <div className="lg:col-span-7 space-y-3">
              <h2 className="text-base font-semibold text-white">{t('adminRosterTitle')}</h2>
              {admins.length === 0 ? (
                <div className="abhaya-surface rounded-xl p-5 text-xs text-slate-400">
                  {t('adminNoAdmins')}
                </div>
              ) : (
                admins.map((a) => (
                  <div
                    key={a.uid}
                    className="abhaya-surface rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{a.displayName}</p>
                      <p className="text-xs text-slate-300 truncate">{a.email}</p>
                      <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                        {a.role} · {a.status} · {a.uid}
                      </p>
                    </div>
                    {isPrimaryAdmin &&
                      a.status === 'active' &&
                      a.email.toLowerCase() !== PRIMARY_ADMIN_EMAIL && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRevokeAdmin(a)}
                          className="min-h-[34px] px-3.5 rounded-lg bg-red-600/80 hover:bg-red-600 text-white text-xs font-semibold shrink-0"
                        >
                          {t('adminRevokeBtn')}
                        </button>
                      )}
                  </div>
                ))
              )}
            </div>
          </div>

          <section className="abhaya-surface rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-semibold text-white">{t('adminAuditTitle')}</h2>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-slate-400">{t('adminNoAuditLogs')}</p>
            ) : (
              <div className="divide-y divide-white/8">
                {auditLogs.map((log) => (
                  <div key={log.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="text-slate-100 font-medium break-words">{log.summary}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {log.action} · {log.actorEmail} ({log.actorRole})
                      </p>
                    </div>
                    <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                      {formatTimestamp(log.createdAtMs, languageMeta.bcp47)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
