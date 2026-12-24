import type { LanguageCode } from '../i18n/languages';

export type NavSection =
  | 'dashboard'
  | 'guardian'
  | 'sos'
  | 'contacts'
  | 'checkin'
  | 'location'
  | 'medical'
  | 'history'
  | 'safety'
  | 'settings'
  | 'admin';

export type BloodType =
  | ''
  | 'A+'
  | 'A-'
  | 'B+'
  | 'B-'
  | 'AB+'
  | 'AB-'
  | 'O+'
  | 'O-'
  | 'Unknown';

export type TransportMode = 'walking' | 'cab' | 'transit' | 'driving' | 'other';
export type SosStatus = 'active' | 'resolved' | 'false_alarm';
export type SosTriggerMethod = 'button' | 'checkin_overdue' | 'quick_action';
export type CheckinStatus = 'active' | 'overdue' | 'safe' | 'escalated' | 'cancelled';
export type LocationShareStatus = 'active' | 'stopped' | 'completed';
export type ActivityCategory = 'sos' | 'checkin' | 'contact' | 'location' | 'account' | 'medical';

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  mobile: string;
  city: string;
  district?: string;
  state: string;
  preferredLanguage?: LanguageCode;
  role: 'user';
  shareLocationInSos: boolean;
  includeMedicalInSos: boolean;
  autoSirenOnSos: boolean;
  defaultCheckinMinutes: number;
  sosCountdownSeconds: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MedicalCard {
  ownerId: string;
  bloodType: BloodType;
  allergies: string;
  medications: string;
  conditions: string;
  homeAddress: string;
  emergencyNote: string;
  updatedAt?: unknown;
}

export type EmergencyContactType = 'family' | 'trusted_person' | 'emergency_service';
export type EmergencyContactSlot = 1 | 2 | 3;

export type SosContactChannel = 'call' | 'sms' | 'whatsapp';
export type SosContactAttemptStatus =
  | 'not_initiated'
  | 'dialer_opened'
  | 'sms_draft_opened'
  | 'whatsapp_opened'
  | 'user_confirmed';

export interface SosContactAttempt {
  slotKey: string;
  status: SosContactAttemptStatus;
  channel?: SosContactChannel;
  updatedAtMs: number;
}

export interface EmergencyContact {
  id: string;
  ownerId: string;
  name: string;
  relationship: string;
  phone: string;
  email: string;
  isPrimary: boolean;
  priority: number;
  notes: string;
  contactType?: EmergencyContactType;
  slot?: EmergencyContactSlot;
  createdAtMs?: number;
}

export interface GeoLocationData {
  latitude: number;
  longitude: number;
  accuracy: number;
  speed: number | null;
  heading: number | null;
  timestamp: number;
}

export interface LocationShareRecord {
  id: string;
  ownerId: string;
  label: string;
  status: LocationShareStatus;
  latitude: number;
  longitude: number;
  accuracy: number;
  destinationName: string;
  destinationLat?: number;
  destinationLng?: number;
  sharedWithSummary: string;
  reminderMinutes: number;
  createdAtMs: number;
  updatedAtMs: number;
  endedAtMs?: number;
}

export interface SosAlertRecord {
  id: string;
  ownerId: string;
  status: SosStatus;
  triggerMethod: SosTriggerMethod;
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  addressNote: string;
  messageSent: string;
  contactsNotifiedCount: number;
  resolutionNote: string;
  createdAtMs: number;
  resolvedAtMs?: number;
}

export interface SafetyCheckinRecord {
  id: string;
  ownerId: string;
  destination: string;
  transportMode: TransportMode;
  durationMinutes: number;
  buddyContactName: string;
  buddyContactPhone: string;
  status: CheckinStatus;
  notes: string;
  dueAtMs: number;
  createdAtMs: number;
}

export interface ActivityLogRecord {
  id: string;
  ownerId: string;
  category: ActivityCategory;
  title: string;
  detail: string;
  createdAtMs: number;
}

export interface IndiaHelpline {
  id: string;
  name: string;
  number: string;
  category: 'national' | 'women' | 'medical' | 'support';
  availability: string;
  description: string;
}

export interface SafetyTipItem {
  id: string;
  category: 'commute' | 'digital' | 'legal' | 'travel' | 'elder';
  title: string;
  summary: string;
  steps: string[];
}

export type GuardianUrgency = 'NORMAL' | 'URGENT' | 'EMERGENCY';

export type GuardianActionId =
  | 'TRIGGER_SOS'
  | 'CALL_112'
  | 'CALL_181'
  | 'CALL_1091'
  | 'CALL_108'
  | 'CALL_1930'
  | 'SHARE_LOCATION'
  | 'OPEN_CONTACTS'
  | 'START_CHECKIN'
  | 'FAKE_CALL'
  | 'OPEN_SIREN'
  | 'SAFETY_TIPS';

export interface GuardianVerifiedHelpline {
  number: string;
  name: string;
}

export interface GuardianStructuredResponse {
  urgencyLevel: GuardianUrgency;
  reply: string;
  immediateSteps: string[];
  recommendedActions: GuardianActionId[];
  verifiedHelplines: GuardianVerifiedHelpline[];
  safetyNote: string;
  disclaimer?: string;
  providerUsed?: 'primary' | 'backup';
  modelUsed?: string;
}

export interface GuardianMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  languageCode: LanguageCode;
  createdAtMs: number;
  structured?: GuardianStructuredResponse;
}

export interface GuardianConsentContext {
  shareLocation: boolean;
  shareRegion: boolean;
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  isLastKnown?: boolean;
  state?: string;
  city?: string;
  district?: string;
  contactsCount?: number;
  activeSos?: boolean;
  activeCheckinDestination?: string;
}

// ---------------------------------------------------------------------------
// Admin RBAC, Maintenance, Monitoring & Backup Types
// ---------------------------------------------------------------------------
export type AdminRole = 'primary_admin' | 'replacement_tech_admin';
export type AdminStatus = 'active' | 'revoked';

export interface AdminRecord {
  uid: string;
  email: string;
  displayName: string;
  role: AdminRole;
  status: AdminStatus;
  grantedBy: string;
  notes: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type AuditSeverity = 'info' | 'warning' | 'critical';

export interface AdminAuditLogRecord {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: AdminRole;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  severity: AuditSeverity;
  createdAtMs: number;
}

export type MonitoredService =
  | 'auth'
  | 'firestore'
  | 'ai_primary'
  | 'ai_backup'
  | 'worker'
  | 'sos'
  | 'pwa';

export type IncidentSeverity = 'info' | 'degraded' | 'critical';
export type IncidentStatus = 'open' | 'acknowledged' | 'resolved';

export interface SystemIncidentRecord {
  id: string;
  service: MonitoredService;
  severity: IncidentSeverity;
  status: IncidentStatus;
  title: string;
  summary: string;
  reportedByUid: string;
  reportedByEmail: string;
  aiDiagnosis: string;
  resolutionNote: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type ChangeRequestCategory =
  | 'security_rules'
  | 'secret_rotation'
  | 'deployment'
  | 'role_change'
  | 'backup_restore'
  | 'maintenance';

export type ChangeRequestRisk = 'low' | 'medium' | 'high';
export type ChangeRequestStatus = 'pending' | 'approved' | 'rejected';

export interface ChangeRequestRecord {
  id: string;
  title: string;
  category: ChangeRequestCategory;
  description: string;
  riskLevel: ChangeRequestRisk;
  status: ChangeRequestStatus;
  proposedByUid: string;
  proposedByEmail: string;
  proposedByRole: AdminRole;
  reviewerUid: string;
  reviewerEmail: string;
  reviewNote: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type BackupType = 'firestore_export' | 'local_user_snapshot' | 'config_checksum';
export type BackupStatus = 'scheduled' | 'verified' | 'failed' | 'restore_tested';

export interface BackupRecord {
  id: string;
  backupType: BackupType;
  scope: string;
  targetRef: string;
  checksum: string;
  status: BackupStatus;
  notes: string;
  recordedByUid: string;
  recordedByEmail: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface OpsDiagnosisResponse {
  severity: IncidentSeverity;
  rootCauseHypothesis: string;
  recommendedSteps: string[];
  suggestedCategory: ChangeRequestCategory;
  requiresHumanApproval: true;
  disclaimer: string;
  providerUsed: 'primary' | 'backup';
  modelUsed: string;
}

export interface OpsBackendHealth {
  ok: boolean;
  runtime: string;
  timestamp: string;
  aiPrimary: {
    configured: boolean;
    model: string;
  };
  aiBackup: {
    configured: boolean;
    model: string;
    provider: 'gemini' | 'openai_compatible' | 'none';
  };
  endpoints: string[];
}
