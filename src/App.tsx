import {
  LayoutDashboard,
  Settings,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AbhayaLogo } from './components/AbhayaLogo';
import { DashboardView } from './components/DashboardView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';

const AuthModal = lazy(() =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal }))
);
const CheckinView = lazy(() =>
  import('./components/CheckinView').then((m) => ({ default: m.CheckinView }))
);
const ContactsView = lazy(() =>
  import('./components/ContactsView').then((m) => ({ default: m.ContactsView }))
);
const FakeCallOverlay = lazy(() =>
  import('./components/FakeCallOverlay').then((m) => ({ default: m.FakeCallOverlay }))
);
const GuardianView = lazy(() =>
  import('./components/GuardianView').then((m) => ({ default: m.GuardianView }))
);
const HistoryView = lazy(() =>
  import('./components/HistoryView').then((m) => ({ default: m.HistoryView }))
);
const LanguageSelectorModal = lazy(() =>
  import('./components/LanguageSelectorModal').then((m) => ({
    default: m.LanguageSelectorModal,
  }))
);
const LocationView = lazy(() =>
  import('./components/LocationView').then((m) => ({ default: m.LocationView }))
);
const MedicalCardView = lazy(() =>
  import('./components/MedicalCardView').then((m) => ({ default: m.MedicalCardView }))
);
const OnboardingModal = lazy(() =>
  import('./components/OnboardingModal').then((m) => ({ default: m.OnboardingModal }))
);
const SafetyTipsView = lazy(() =>
  import('./components/SafetyTipsView').then((m) => ({ default: m.SafetyTipsView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const AdminOpsView = lazy(() =>
  import('./components/AdminOpsView').then((m) => ({ default: m.AdminOpsView }))
);
const SosModule = lazy(() =>
  import('./components/SosModule').then((m) => ({ default: m.SosModule }))
);

function ViewLoadingFallback({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-[260px] flex items-center justify-center rounded-2xl abhaya-surface p-8 text-sm text-slate-400"
    >
      {label}
    </div>
  );
}
import { useAuth } from './context/AuthContext';
import { useLanguage } from './context/LanguageContext';
import { FAKE_CALL_PRESETS } from './data/indiaData';
import { useLocationTracker } from './hooks/useLocationTracker';
import type { LanguageCode } from './i18n/languages';
import { safetyAudio } from './services/audioService';
import {
  createCheckin,
  createContact,
  createLocationShare,
  createSosAlert,
  deleteContact,
  deleteLocationShare,
  endLocationShare,
  fetchMedicalCard,
  finalizeCheckin,
  listActivity,
  listCheckins,
  listContacts,
  listLocationShares,
  listSosAlerts,
  logActivity,
  resolveSosAlert,
  saveMedicalCard,
  setContactPrimary,
  updateActiveSosLocation,
  updateCheckinProgress,
  updateContact,
  updateLocationShareCoords,
  updateUserPreferredLanguage,
  updateUserPrivacySettings,
  updateUserProfileDetails,
} from './services/databaseService';
import {
  createSosRequestId,
  shouldAllowSosTrigger,
  type SosCloudSyncStatus,
} from './utils/sosReliability';
import type {
  ActivityCategory,
  ActivityLogRecord,
  EmergencyContact,
  EmergencyContactSlot,
  GeoLocationData,
  LocationShareRecord,
  MedicalCard,
  NavSection,
  SafetyCheckinRecord,
  SosAlertRecord,
  TransportMode,
  UserProfile,
} from './types/safety';
import { formatMapsUrl, formatTimestamp, safeId } from './utils/validation';

const STORAGE_KEY_PREFIX = 'abhaya2_local_';

function loadLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PREFIX + key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveLocal<T>(key: string, value: T): void {
  try {
    localStorage.setItem(STORAGE_KEY_PREFIX + key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

export default function App() {
  const {
    user,
    profile,
    authReady,
    isVerified,
    isAdmin,
    canBootstrapPrimaryAdmin,
    setProfile,
    refreshVerification,
    resendVerificationEmail,
    logout,
  } = useAuth();
  const { languageMeta, setLanguage, t } = useLanguage();

  const canCloudSync = Boolean(user && isVerified);
  const uid = user?.uid ?? null;

  const [section, setSection] = useState<NavSection>('dashboard');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [languageModalOpen, setLanguageModalOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);

  // Local profile fallback when signed out
  const [localProfile, setLocalProfile] = useState<UserProfile>(() =>
    loadLocal<UserProfile>('profile', {
      uid: 'local',
      fullName: '',
      email: '',
      mobile: '',
      city: '',
      district: '',
      state: 'Karnataka',
      preferredLanguage: 'en',
      role: 'user',
      shareLocationInSos: true,
      includeMedicalInSos: true,
      autoSirenOnSos: false,
      defaultCheckinMinutes: 30,
      sosCountdownSeconds: 3,
    })
  );

  const effectiveProfile = profile ?? localProfile;

  // Domain State
  const [contacts, setContacts] = useState<EmergencyContact[]>(() =>
    loadLocal<EmergencyContact[]>('contacts', [])
  );
  const [medicalCard, setMedicalCard] = useState<MedicalCard | null>(() =>
    loadLocal<MedicalCard | null>('medical', null)
  );
  const [sosAlerts, setSosAlerts] = useState<SosAlertRecord[]>(() =>
    loadLocal<SosAlertRecord[]>('sosAlerts', [])
  );
  const [checkins, setCheckins] = useState<SafetyCheckinRecord[]>(() =>
    loadLocal<SafetyCheckinRecord[]>('checkins', [])
  );
  const [locationShares, setLocationShares] = useState<LocationShareRecord[]>(() =>
    loadLocal<LocationShareRecord[]>('locationShares', [])
  );
  const [activity, setActivity] = useState<ActivityLogRecord[]>(() =>
    loadLocal<ActivityLogRecord[]>('activity', [])
  );
  const [checkedItems, setCheckedItems] = useState<string[]>(() =>
    loadLocal<string[]>('checklist', [])
  );

  // Emergency interactive states
  const [addressNote, setAddressNote] = useState('');
  const [countdown, setCountdown] = useState<number | null>(null);
  const [sirenActive, setSirenActive] = useState(false);
  const [strobeActive, setStrobeActive] = useState(false);
  const [strobeFlashWhite, setStrobeFlashWhite] = useState(false);
  const [syncWarning, setSyncWarning] = useState('');
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactsError, setContactsError] = useState('');
  const [shareReminderDue, setShareReminderDue] = useState(false);

  // Fake call state
  const [fakeCallActive, setFakeCallActive] = useState<
    (typeof FAKE_CALL_PRESETS)[number] | null
  >(null);
  const [fakeCallDelayLeft, setFakeCallDelayLeft] = useState<number | null>(null);
  const pendingFakeCallRef = useRef<(typeof FAKE_CALL_PRESETS)[number] | null>(null);
  const isActivatingSosRef = useRef(false);
  const lastSosTriggerAtRef = useRef(0);
  const [sosCloudSyncStatus, setSosCloudSyncStatus] = useState<SosCloudSyncStatus>('local_only');
  const hadSyncErrorRef = useRef(false);
  const [syncRetryTick, setSyncRetryTick] = useState(0);

  const tracker = useLocationTracker();

  const activeSos = useMemo(
    () => sosAlerts.find((a) => a.status === 'active') ?? null,
    [sosAlerts]
  );

  const activeCheckin = useMemo(
    () => checkins.find((c) => c.status === 'active' || c.status === 'overdue') ?? null,
    [checkins]
  );

  const activeShare = useMemo(
    () => locationShares.find((s) => s.status === 'active') ?? null,
    [locationShares]
  );

  const [checkinSecondsLeft, setCheckinSecondsLeft] = useState<number>(0);

  // Apply cloud preferredLanguage on profile load if set; reset tracker on sign-out so re-login re-applies cleanly
  const appliedLangRef = useRef<string>('');
  useEffect(() => {
    if (!user) {
      appliedLangRef.current = '';
      return;
    }
    if (profile?.preferredLanguage && profile.preferredLanguage !== appliedLangRef.current) {
      appliedLangRef.current = profile.preferredLanguage;
      setLanguage(profile.preferredLanguage);
    }
  }, [user, profile?.preferredLanguage, setLanguage]);

  // Reset scroll position when switching views so users always land at the top (especially on mobile)
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [section]);

  const retryLoadContacts = useCallback(async () => {
    if (!user) return;
    setContactsLoading(true);
    setContactsError('');
    try {
      const cloudContacts = await listContacts(user.uid);
      setContacts(cloudContacts);
    } catch {
      setContactsError(
        'Could not load your saved contacts from cloud storage right now. Check your connection and try again.'
      );
    } finally {
      setContactsLoading(false);
    }
  }, [user]);

  // Hydrate Firestore data when authenticated
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setContactsLoading(false);
      setContactsError('');
      setContacts(loadLocal<EmergencyContact[]>('contacts', []));
      setMedicalCard(loadLocal<MedicalCard | null>('medical', null));
      setSosAlerts(loadLocal<SosAlertRecord[]>('sosAlerts', []));
      setCheckins(loadLocal<SafetyCheckinRecord[]>('checkins', []));
      setLocationShares(loadLocal<LocationShareRecord[]>('locationShares', []));
      setActivity(loadLocal<ActivityLogRecord[]>('activity', []));
      return;
    }

    let cancelled = false;
    const loadCloudData = async () => {
      setSyncWarning('');
      setContactsLoading(true);
      setContactsError('');
      let hadError = false;
      let contactsLoadFailed = false;
      const safeLoad = async <T,>(
        fn: () => Promise<T>,
        fallback: T,
        onFail?: () => void
      ): Promise<T> => {
        try {
          return await fn();
        } catch {
          hadError = true;
          onFail?.();
          return fallback;
        }
      };
      const [
        cloudContacts,
        cloudMedical,
        cloudAlerts,
        cloudCheckins,
        cloudShares,
        cloudActivity,
      ] = await Promise.all([
        safeLoad(() => listContacts(user.uid), [], () => {
          contactsLoadFailed = true;
        }),
        safeLoad(() => fetchMedicalCard(user.uid), null),
        safeLoad(() => listSosAlerts(user.uid), []),
        safeLoad(() => listCheckins(user.uid), []),
        safeLoad(() => listLocationShares(user.uid), []),
        safeLoad(() => listActivity(user.uid), []),
      ]);
      if (cancelled) return;
      setContacts(cloudContacts);
      setContactsLoading(false);
      if (contactsLoadFailed) {
        setContactsError(
          'Could not load your saved contacts from cloud storage right now. Check your connection and tap Retry.'
        );
      }
      setMedicalCard(cloudMedical);
      setSosAlerts(cloudAlerts);
      setCheckins(cloudCheckins);
      setLocationShares(cloudShares);
      setActivity(cloudActivity);
      if (hadError) {
        hadSyncErrorRef.current = true;
        setSyncWarning(
          'Some cloud safety records could not be loaded right now. Local emergency tools, SOS, and 112 remain available.'
        );
      } else {
        hadSyncErrorRef.current = false;
      }
    };

    void loadCloudData();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, syncRetryTick]);

  // Automatically re-sync cloud records when internet connectivity returns after a sync failure
  useEffect(() => {
    if (!authReady || !user) return;
    const handleOnline = () => {
      if (hadSyncErrorRef.current) {
        setSyncRetryTick((tick) => tick + 1);
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [authReady, user]);

  // Persist local snapshots when not cloud syncing
  useEffect(() => {
    if (!canCloudSync) saveLocal('contacts', contacts);
  }, [contacts, canCloudSync]);

  useEffect(() => {
    if (!canCloudSync) saveLocal('medical', medicalCard);
  }, [medicalCard, canCloudSync]);

  useEffect(() => {
    if (!canCloudSync) saveLocal('sosAlerts', sosAlerts);
  }, [sosAlerts, canCloudSync]);

  useEffect(() => {
    if (!canCloudSync) saveLocal('checkins', checkins);
  }, [checkins, canCloudSync]);

  useEffect(() => {
    if (!canCloudSync) saveLocal('locationShares', locationShares);
  }, [locationShares, canCloudSync]);

  useEffect(() => {
    if (!canCloudSync) saveLocal('activity', activity);
  }, [activity, canCloudSync]);

  useEffect(() => {
    saveLocal('checklist', checkedItems);
  }, [checkedItems]);

  useEffect(() => {
    return () => {
      safetyAudio.stopSiren();
      safetyAudio.stopRingtone();
    };
  }, []);

  useEffect(() => {
    if (!strobeActive) {
      setStrobeFlashWhite(false);
      return;
    }
    const id = window.setInterval(() => {
      setStrobeFlashWhite((prev) => !prev);
    }, 180);
    return () => window.clearInterval(id);
  }, [strobeActive]);

  const recordActivity = useCallback(
    async (category: ActivityCategory, title: string, detail: string) => {
      const localEntry: ActivityLogRecord = {
        id: safeId('act'),
        ownerId: uid ?? 'local',
        category,
        title,
        detail,
        createdAtMs: Date.now(),
      };
      if (canCloudSync && uid) {
        try {
          const saved = await logActivity(uid, category, title, detail);
          setActivity((prev) => [saved, ...prev].slice(0, 30));
          return;
        } catch {
          // fallback locally
        }
      }
      setActivity((prev) => [localEntry, ...prev].slice(0, 30));
    },
    [canCloudSync, uid]
  );

  // Persist language change to profile when cloud syncing
  const handleSelectLanguage = useCallback(
    (code: LanguageCode) => {
      appliedLangRef.current = code;
      setLanguage(code);
      if (canCloudSync && uid) {
        void updateUserPreferredLanguage(uid, code).catch(() => {});
        if (profile) setProfile({ ...profile, preferredLanguage: code });
      } else {
        const next = { ...localProfile, preferredLanguage: code };
        setLocalProfile(next);
        saveLocal('profile', next);
      }
    },
    [canCloudSync, localProfile, profile, setLanguage, setProfile, uid]
  );

  // Localized SOS alert message text
  const alertMessage = useMemo(() => {
    const lines: string[] = [];
    const sender = effectiveProfile.fullName || 'ABHAYA 2.0 User';
    lines.push(`${t('sosAlertHeader')} ${sender}. ${t('sosAlertBody')}`);
    lines.push(`${formatTimestamp(Date.now(), languageMeta.bcp47)}`);
    if (effectiveProfile.shareLocationInSos && (tracker.location || tracker.lastKnownLocation)) {
      const point = tracker.location ?? tracker.lastKnownLocation!;
      lines.push(
        `${t('sosLocationLine')}: ${formatMapsUrl(point.latitude, point.longitude)} (±${point.accuracy}m)`
      );
    }
    if (addressNote.trim()) {
      lines.push(`${t('sosLandmarkLine')}: ${addressNote.trim()}`);
    }
    if (effectiveProfile.includeMedicalInSos && medicalCard) {
      const medBits = [
        medicalCard.bloodType ? `Blood: ${medicalCard.bloodType}` : '',
        medicalCard.allergies ? `Allergies: ${medicalCard.allergies}` : '',
        medicalCard.conditions ? `Conditions: ${medicalCard.conditions}` : '',
      ].filter(Boolean);
      if (medBits.length > 0) {
        lines.push(`${t('sosMedicalLine')}: ${medBits.join(', ')}`);
      }
    }
    lines.push(t('sosAlertFooter'));
    return lines.join('\n').slice(0, 980);
  }, [
    effectiveProfile.fullName,
    effectiveProfile.shareLocationInSos,
    effectiveProfile.includeMedicalInSos,
    tracker.location,
    tracker.lastKnownLocation,
    addressNote,
    medicalCard,
    languageMeta.bcp47,
    t,
  ]);

  const activateSos = useCallback(
    async (triggerMethod: 'button' | 'checkin_overdue' | 'quick_action' = 'button') => {
      if (isActivatingSosRef.current || activeSos) return;
      isActivatingSosRef.current = true;
      try {
        safetyAudio.playCountdownBeep(true);
        safetyAudio.vibrate([400, 200, 400, 200, 600]);
        setSection('sos');

        if (effectiveProfile.autoSirenOnSos) {
          const started = safetyAudio.startSiren();
          if (started) setSirenActive(true);
        }

        const freshLoc = effectiveProfile.shareLocationInSos
          ? await tracker.requestOnce()
          : null;
        if (effectiveProfile.shareLocationInSos) {
          tracker.startWatching();
        }

        // Honest count: browser SOS activation never delivers carrier SMS or calls automatically.
        const contactsNotifiedCount = 0;
        const lat = freshLoc?.latitude ?? tracker.location?.latitude ?? tracker.lastKnownLocation?.latitude;
        const lng = freshLoc?.longitude ?? tracker.location?.longitude ?? tracker.lastKnownLocation?.longitude;
        const acc = freshLoc?.accuracy ?? tracker.location?.accuracy ?? tracker.lastKnownLocation?.accuracy;

        const updatedMsg = (() => {
          if (typeof lat === 'number' && typeof lng === 'number') {
            return `${t('sosAlertHeader')} ${effectiveProfile.fullName || 'ABHAYA User'}. ${t('sosLocationLine')}: ${formatMapsUrl(lat, lng)}${addressNote.trim() ? ` · ${addressNote.trim()}` : ''}`.slice(0, 980);
          }
          return alertMessage;
        })();

        const requestId = createSosRequestId();

        if (canCloudSync && uid) {
          setSosCloudSyncStatus('syncing');
          try {
            const created = await createSosAlert(uid, {
              id: requestId,
              triggerMethod,
              latitude: lat,
              longitude: lng,
              accuracy: acc,
              addressNote: addressNote.trim() || 'Emergency SOS activated',
              messageSent: updatedMsg,
              contactsNotifiedCount,
            });
            setSosAlerts((prev) => [created, ...prev]);
            setSosCloudSyncStatus('synced');
            await recordActivity(
              'sos',
              'Emergency SOS activated',
              addressNote.trim() || 'SOS alert opened on this device. Contact alerts require your tap.'
            );
            return;
          } catch {
            setSosCloudSyncStatus('pending_retry');
          }
        } else {
          setSosCloudSyncStatus('local_only');
        }

        const localAlert: SosAlertRecord = {
          id: requestId,
          ownerId: uid ?? 'local',
          status: 'active',
          triggerMethod,
          latitude: lat,
          longitude: lng,
          accuracy: acc,
          addressNote: addressNote.trim() || 'Emergency SOS activated',
          messageSent: updatedMsg,
          contactsNotifiedCount,
          resolutionNote: '',
          createdAtMs: Date.now(),
        };
        setSosAlerts((prev) => [localAlert, ...prev]);
        await recordActivity(
          'sos',
          'Emergency SOS activated',
          addressNote.trim() || 'Emergency alert active on this device.'
        );
      } finally {
        isActivatingSosRef.current = false;
      }
    },
    [
      activeSos,
      addressNote,
      alertMessage,
      canCloudSync,
      effectiveProfile.autoSirenOnSos,
      effectiveProfile.fullName,
      effectiveProfile.shareLocationInSos,
      recordActivity,
      t,
      tracker,
      uid,
    ]
  );

  // Sync updated GPS fix onto active cloud SOS
  const lastSyncedCoordRef = useRef<string>('');
  useEffect(() => {
    if (!canCloudSync || !uid || !activeSos || !tracker.location) return;
    const coordKey = `${tracker.location.latitude.toFixed(4)},${tracker.location.longitude.toFixed(4)}`;
    if (lastSyncedCoordRef.current === coordKey) return;
    lastSyncedCoordRef.current = coordKey;
    void updateActiveSosLocation(uid, activeSos.id, {
      latitude: tracker.location.latitude,
      longitude: tracker.location.longitude,
      accuracy: tracker.location.accuracy,
      messageSent: alertMessage,
    }).catch(() => {});
  }, [activeSos, alertMessage, canCloudSync, tracker.location, uid]);

  // Sync updated GPS fix onto active location share session
  const lastShareCoordRef = useRef<string>('');
  useEffect(() => {
    if (!activeShare || !tracker.location) return;
    const coordKey = `${activeShare.id}:${tracker.location.latitude.toFixed(4)},${tracker.location.longitude.toFixed(4)}`;
    if (lastShareCoordRef.current === coordKey) return;
    lastShareCoordRef.current = coordKey;
    setLocationShares((prev) =>
      prev.map((s) =>
        s.id === activeShare.id
          ? {
              ...s,
              latitude: tracker.location!.latitude,
              longitude: tracker.location!.longitude,
              accuracy: tracker.location!.accuracy,
              updatedAtMs: Date.now(),
            }
          : s
      )
    );
    if (canCloudSync && uid) {
      void updateLocationShareCoords(uid, activeShare.id, {
        latitude: tracker.location.latitude,
        longitude: tracker.location.longitude,
        accuracy: tracker.location.accuracy,
      }).catch(() => {});
    }
  }, [activeShare, canCloudSync, tracker.location, uid]);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      setCountdown(null);
      void activateSos('button');
      return;
    }
    safetyAudio.playCountdownBeep(false);
    safetyAudio.vibrate(150);
    const id = window.setTimeout(() => {
      setCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [activateSos, countdown]);

  useEffect(() => {
    if (fakeCallDelayLeft === null) return;
    if (fakeCallDelayLeft <= 0) {
      setFakeCallDelayLeft(null);
      if (pendingFakeCallRef.current) {
        setFakeCallActive(pendingFakeCallRef.current);
        pendingFakeCallRef.current = null;
      }
      return;
    }
    const id = window.setTimeout(() => {
      setFakeCallDelayLeft((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [fakeCallDelayLeft]);

  useEffect(() => {
    if (!activeCheckin) {
      setCheckinSecondsLeft(0);
      return;
    }
    const tick = () => {
      const remaining = Math.floor((activeCheckin.dueAtMs - Date.now()) / 1000);
      setCheckinSecondsLeft(remaining);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [activeCheckin]);

  useEffect(() => {
    if (!activeCheckin || activeCheckin.status === 'overdue' || checkinSecondsLeft > 0) return;
    if (Date.now() < activeCheckin.dueAtMs) return;

    safetyAudio.playCountdownBeep(true);
    safetyAudio.vibrate([300, 200, 300]);
    setCheckins((prev) =>
      prev.map((c) => (c.id === activeCheckin.id ? { ...c, status: 'overdue' } : c))
    );
    if (canCloudSync && uid) {
      void updateCheckinProgress(uid, activeCheckin.id, {
        status: 'overdue',
        dueAtMs: activeCheckin.dueAtMs,
        durationMinutes: activeCheckin.durationMinutes,
        notes: activeCheckin.notes,
      }).catch(() => {});
    }
  }, [activeCheckin, canCloudSync, checkinSecondsLeft, uid]);

  // Live check-in reminder timer during active location share sessions (while tab is open)
  useEffect(() => {
    setShareReminderDue(false);
    if (!activeShare || activeShare.reminderMinutes <= 0) return;
    const intervalMs = activeShare.reminderMinutes * 60 * 1000;
    const id = window.setInterval(() => {
      setShareReminderDue(true);
      safetyAudio.playCountdownBeep(false);
      safetyAudio.vibrate([200, 100, 200]);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [activeShare]);

  const handleStartSosTrigger = () => {
    setSection('sos');
    const guard = shouldAllowSosTrigger({
      hasActiveSos: Boolean(activeSos),
      countdownActive: countdown !== null,
      isActivating: isActivatingSosRef.current,
      lastTriggerAtMs: lastSosTriggerAtRef.current,
    });
    if (!guard.allowed) return;
    lastSosTriggerAtRef.current = Date.now();
    const secs = effectiveProfile.sosCountdownSeconds;
    if (secs <= 0) {
      void activateSos('button');
    } else {
      setCountdown(secs);
    }
  };

  const handleRetrySosSync = async () => {
    if (!activeSos || !canCloudSync || !uid) return;
    setSosCloudSyncStatus('syncing');
    try {
      await createSosAlert(uid, {
        id: activeSos.id,
        triggerMethod: activeSos.triggerMethod,
        latitude: activeSos.latitude,
        longitude: activeSos.longitude,
        accuracy: activeSos.accuracy,
        addressNote: activeSos.addressNote,
        messageSent: activeSos.messageSent,
        contactsNotifiedCount: activeSos.contactsNotifiedCount,
      });
      setSosCloudSyncStatus('synced');
      setSyncWarning('');
    } catch {
      setSosCloudSyncStatus('pending_retry');
      setSyncWarning(
        'Cloud sync could not be confirmed yet. Your SOS alert stays active on this device—use Call 112 or SMS directly.'
      );
    }
  };

  const handleResolveSos = async (
    alertId: string,
    status: 'resolved' | 'false_alarm',
    note: string
  ) => {
    if (sirenActive) {
      safetyAudio.stopSiren();
      setSirenActive(false);
    }
    setStrobeActive(false);
    tracker.stopWatching();
    try {
      localStorage.removeItem(`abhaya2_sos_attempts_${alertId}`);
    } catch {
      // ignore storage errors
    }

    if (canCloudSync && uid) {
      try {
        await resolveSosAlert(uid, alertId, status, note);
      } catch {
        setSyncWarning(
          'SOS alert was closed on this device, but cloud sync could not confirm the update right now.'
        );
      }
    }
    setSosAlerts((prev) =>
      prev.map((a) =>
        a.id === alertId
          ? { ...a, status, resolutionNote: note, resolvedAtMs: Date.now() }
          : a
      )
    );
    await recordActivity(
      'sos',
      status === 'resolved' ? 'SOS resolved safely' : 'SOS marked false alarm',
      note || 'Alert closed.'
    );
  };

  const handleToggleSiren = () => {
    if (sirenActive) {
      safetyAudio.stopSiren();
      setSirenActive(false);
    } else {
      const ok = safetyAudio.startSiren();
      setSirenActive(ok);
    }
  };

  const handleScheduleFakeCall = (
    preset: (typeof FAKE_CALL_PRESETS)[number],
    delaySeconds: number
  ) => {
    if (delaySeconds <= 0) {
      setFakeCallActive(preset);
    } else {
      pendingFakeCallRef.current = preset;
      setFakeCallDelayLeft(delaySeconds);
    }
  };

  // Location Share Handlers
  const handleStartShare = async (input: {
    label: string;
    coords: GeoLocationData;
    destinationName: string;
    destinationLat?: number;
    destinationLng?: number;
    sharedWithSummary: string;
    reminderMinutes: number;
  }) => {
    if (canCloudSync && uid) {
      const created = await createLocationShare(uid, {
        label: input.label,
        latitude: input.coords.latitude,
        longitude: input.coords.longitude,
        accuracy: input.coords.accuracy,
        destinationName: input.destinationName,
        destinationLat: input.destinationLat,
        destinationLng: input.destinationLng,
        sharedWithSummary: input.sharedWithSummary,
        reminderMinutes: input.reminderMinutes,
      });
      setLocationShares((prev) => [created, ...prev]);
    } else {
      const now = Date.now();
      const localShare: LocationShareRecord = {
        id: safeId('loc'),
        ownerId: uid ?? 'local',
        label: input.label,
        status: 'active',
        latitude: input.coords.latitude,
        longitude: input.coords.longitude,
        accuracy: input.coords.accuracy,
        destinationName: input.destinationName,
        destinationLat: input.destinationLat,
        destinationLng: input.destinationLng,
        sharedWithSummary: input.sharedWithSummary,
        reminderMinutes: input.reminderMinutes,
        createdAtMs: now,
        updatedAtMs: now,
      };
      setLocationShares((prev) => [localShare, ...prev]);
    }
    await recordActivity(
      'location',
      'Live location sharing started',
      input.destinationName || input.sharedWithSummary || 'Consent-based session active'
    );
  };

  const handleEndShare = async (shareId: string, status: 'stopped' | 'completed') => {
    if (canCloudSync && uid) {
      await endLocationShare(uid, shareId, status);
    }
    const now = Date.now();
    setLocationShares((prev) =>
      prev.map((s) => (s.id === shareId ? { ...s, status, endedAtMs: now, updatedAtMs: now } : s))
    );
    await recordActivity(
      'location',
      status === 'completed' ? 'Journey completed safely' : 'Location sharing stopped',
      'Session revoked.'
    );
  };

  const handleDeleteShare = async (shareId: string) => {
    if (canCloudSync && uid) {
      await deleteLocationShare(uid, shareId);
    }
    setLocationShares((prev) => prev.filter((s) => s.id !== shareId));
  };

  const handleClearShareHistory = async () => {
    if (canCloudSync && uid) {
      const stopped = locationShares.filter((s) => s.status !== 'active');
      await Promise.all(stopped.map((s) => deleteLocationShare(uid, s.id).catch(() => {})));
    }
    setLocationShares((prev) => prev.filter((s) => s.status === 'active'));
  };

  // Contact CRUD handlers (strictly enforcing 3 primary slots without losing legacy records)
  const sortContacts = (list: EmergencyContact[]) =>
    [...list].sort(
      (a, b) =>
        Number(b.isPrimary) - Number(a.isPrimary) ||
        (a.slot ?? 99) - (b.slot ?? 99) ||
        a.priority - b.priority
    );

  const handleSaveContact = async (
    data: Omit<EmergencyContact, 'id' | 'ownerId' | 'createdAtMs'>,
    editingId?: string
  ) => {
    const conflicting = data.isPrimary && data.slot
      ? contacts.filter((c) => c.id !== editingId && c.isPrimary && c.slot === data.slot)
      : [];

    if (canCloudSync && uid && conflicting.length > 0) {
      const results = await Promise.allSettled(
        conflicting.map((c) => setContactPrimary(uid, c.id, false))
      );
      if (results.some((r) => r.status === 'rejected')) {
        setSyncWarning(
          'Your contact was saved, but updating the previous slot holder in cloud storage failed. Please refresh Contacts to confirm slot order.'
        );
      }
    }

    const demoteConflicting = (list: EmergencyContact[]) =>
      list.map((c) =>
        conflicting.some((old) => old.id === c.id) ? { ...c, isPrimary: false } : c
      );

    if (editingId) {
      if (canCloudSync && uid) {
        await updateContact(uid, editingId, data);
      }
      setContacts((prev) =>
        sortContacts(
          demoteConflicting(prev).map((c) => (c.id === editingId ? { ...c, ...data } : c))
        )
      );
      await recordActivity('contact', 'Contact updated', `${data.name} (${data.relationship})`);
    } else {
      if (canCloudSync && uid) {
        const created = await createContact(uid, data);
        setContacts((prev) => sortContacts([...demoteConflicting(prev), created]));
      } else {
        const created: EmergencyContact = {
          ...data,
          id: safeId('cnt'),
          ownerId: uid ?? 'local',
          createdAtMs: Date.now(),
        };
        setContacts((prev) => sortContacts([...demoteConflicting(prev), created]));
      }
      await recordActivity('contact', 'Trusted contact added', `${data.name} (${data.relationship})`);
    }
  };

  const handleDeleteContact = async (contactId: string) => {
    const target = contacts.find((c) => c.id === contactId);
    if (canCloudSync && uid) {
      await deleteContact(uid, contactId);
    }
    setContacts((prev) => prev.filter((c) => c.id !== contactId));
    if (target) {
      await recordActivity('contact', 'Contact removed', target.name);
    }
  };

  const handleAssignToSlot = async (contactId: string, slot: EmergencyContactSlot) => {
    const target = contacts.find((c) => c.id === contactId);
    if (target?.contactType === 'emergency_service' && slot !== 3) {
      throw new Error('Official Emergency Helpline 112 can only be assigned to Primary Contact 3.');
    }
    const conflicting = contacts.filter((c) => c.id !== contactId && c.isPrimary && c.slot === slot);
    if (canCloudSync && uid) {
      if (conflicting.length > 0) {
        const results = await Promise.allSettled(
          conflicting.map((c) => setContactPrimary(uid, c.id, false))
        );
        if (results.some((r) => r.status === 'rejected')) {
          setSyncWarning(
            'Could not clear the previous slot holder in cloud storage. Please refresh Contacts to verify your 3 slots.'
          );
        }
      }
      await setContactPrimary(uid, contactId, true, slot);
    }
    setContacts((prev) =>
      sortContacts(
        prev.map((c) => {
          if (c.id === contactId) return { ...c, isPrimary: true, slot, priority: slot };
          if (conflicting.some((old) => old.id === c.id)) return { ...c, isPrimary: false };
          return c;
        })
      )
    );
    if (target) {
      await recordActivity('contact', 'Primary slot updated', `${target.name} assigned to Contact ${slot}`);
    }
  };

  // Check-in handlers
  const handleStartCheckin = async (input: {
    destination: string;
    transportMode: TransportMode;
    durationMinutes: number;
    buddyContactName: string;
    buddyContactPhone: string;
    notes: string;
  }) => {
    if (canCloudSync && uid) {
      const created = await createCheckin(uid, input);
      setCheckins((prev) => [created, ...prev]);
    } else {
      const localChk: SafetyCheckinRecord = {
        ...input,
        id: safeId('chk'),
        ownerId: uid ?? 'local',
        status: 'active',
        dueAtMs: Date.now() + input.durationMinutes * 60 * 1000,
        createdAtMs: Date.now(),
      };
      setCheckins((prev) => [localChk, ...prev]);
    }
    await recordActivity(
      'checkin',
      'Safety check-in started',
      `${input.destination} · ${input.durationMinutes} min`
    );
  };

  const handleExtendCheckin = async (extraMinutes: number) => {
    if (!activeCheckin) return;
    const baseTime = Math.max(Date.now(), activeCheckin.dueAtMs);
    const nextDueAtMs = baseTime + extraMinutes * 60 * 1000;
    const nextDuration = Math.min(240, activeCheckin.durationMinutes + extraMinutes);
    if (canCloudSync && uid) {
      await updateCheckinProgress(uid, activeCheckin.id, {
        status: 'active',
        dueAtMs: nextDueAtMs,
        durationMinutes: nextDuration,
        notes: activeCheckin.notes,
      });
    }
    setCheckins((prev) =>
      prev.map((c) =>
        c.id === activeCheckin.id
          ? { ...c, status: 'active', dueAtMs: nextDueAtMs, durationMinutes: nextDuration }
          : c
      )
    );
  };

  const handleFinalizeCheckin = async (
    status: 'safe' | 'escalated' | 'cancelled',
    note: string
  ) => {
    if (!activeCheckin) return;
    if (canCloudSync && uid) {
      await finalizeCheckin(uid, activeCheckin.id, status, note);
    }
    setCheckins((prev) =>
      prev.map((c) => (c.id === activeCheckin.id ? { ...c, status, notes: note } : c))
    );
    await recordActivity(
      'checkin',
      status === 'safe'
        ? 'Arrived safely'
        : status === 'escalated'
          ? 'Check-in escalated to SOS'
          : 'Check-in cancelled',
      activeCheckin.destination
    );
  };

  const handleSaveMedical = async (data: Omit<MedicalCard, 'ownerId' | 'updatedAt'>) => {
    if (canCloudSync && uid) {
      await saveMedicalCard(uid, data);
    }
    setMedicalCard({ ...data, ownerId: uid ?? 'local' });
    await recordActivity(
      'medical',
      'Medical safety card updated',
      data.bloodType ? `Blood group ${data.bloodType}` : 'Health details saved'
    );
  };

  const handleSaveProfile = async (details: {
    fullName: string;
    mobile: string;
    city: string;
    district: string;
    state: string;
  }) => {
    if (canCloudSync && uid) {
      await updateUserProfileDetails(uid, details);
      setProfile(profile ? { ...profile, ...details } : null);
    } else {
      const next = { ...localProfile, ...details };
      setLocalProfile(next);
      saveLocal('profile', next);
      if (profile) setProfile({ ...profile, ...details });
    }
    await recordActivity('account', 'Profile updated', `${details.fullName} · ${details.state}`);
  };

  const handleSavePrivacy = async (settings: {
    shareLocationInSos: boolean;
    includeMedicalInSos: boolean;
    autoSirenOnSos: boolean;
    defaultCheckinMinutes: number;
    sosCountdownSeconds: number;
  }) => {
    if (canCloudSync && uid) {
      await updateUserPrivacySettings(uid, settings);
      setProfile(profile ? { ...profile, ...settings } : null);
    } else {
      const next = { ...localProfile, ...settings };
      setLocalProfile(next);
      saveLocal('profile', next);
      if (profile) setProfile({ ...profile, ...settings });
    }
    await recordActivity('account', 'Privacy preferences saved', 'SOS alert settings updated.');
  };

  const handleCompleteOnboarding = async (res: {
    language: LanguageCode;
    state: string;
    district: string;
  }) => {
    handleSelectLanguage(res.language);
    if (canCloudSync && uid) {
      await updateUserProfileDetails(uid, {
        fullName: effectiveProfile.fullName || 'ABHAYA User',
        mobile: effectiveProfile.mobile || '',
        city: effectiveProfile.city || '',
        district: res.district,
        state: res.state,
      }).catch(() => {});
      if (profile) setProfile({ ...profile, state: res.state, district: res.district, preferredLanguage: res.language });
    } else {
      const next = {
        ...localProfile,
        state: res.state,
        district: res.district,
        preferredLanguage: res.language,
      };
      setLocalProfile(next);
      saveLocal('profile', next);
    }
    setOnboardingOpen(false);
  };

  const primaryNav: { id: NavSection; label: string }[] = [
    { id: 'dashboard', label: t('navDashboard') },
    { id: 'guardian', label: t('navGuardian') },
    { id: 'sos', label: t('navSos') },
    { id: 'contacts', label: t('navContacts') },
    { id: 'checkin', label: t('navCheckin') },
    { id: 'location', label: t('navLocation') },
  ];

  const firstName = effectiveProfile.fullName?.split(' ')[0] || '';

  return (
    <div className="min-h-screen bg-[#0B1120] text-[#F1F5F9] flex flex-col">
      {/* Screen Strobe Overlay */}
      {strobeActive && (
        <div
          className={`fixed inset-0 z-50 flex flex-col items-center justify-center p-8 transition-colors duration-75 ${
            strobeFlashWhite ? 'bg-white text-slate-950' : 'bg-red-600 text-white'
          }`}
          role="dialog"
          aria-modal="true"
          aria-label="Emergency screen strobe active"
        >
          <h2 className="text-4xl font-display font-bold mb-6 text-center">
            {t('strobeBanner')}
          </h2>
          <button
            type="button"
            onClick={() => setStrobeActive(false)}
            className="min-h-[52px] px-8 rounded-xl bg-slate-950 text-white text-base font-semibold shadow-xl"
          >
            {t('stopStrobe')}
          </button>
        </div>
      )}

      {/* Fake Call Overlay */}
      {fakeCallActive && (
        <Suspense fallback={null}>
          <FakeCallOverlay
            callerName={fakeCallActive.name}
            callerLabel={fakeCallActive.label}
            callerNumber={fakeCallActive.number}
            onClose={() => setFakeCallActive(null)}
          />
        </Suspense>
      )}

      {/* Language Selector Modal (English + 22 Scheduled Indian Languages) */}
      {languageModalOpen && (
        <Suspense fallback={null}>
          <LanguageSelectorModal
            onClose={() => setLanguageModalOpen(false)}
            onSelectLanguage={handleSelectLanguage}
          />
        </Suspense>
      )}

      {/* Optional Region & Language Onboarding Modal */}
      {onboardingOpen && (
        <Suspense fallback={null}>
          <OnboardingModal
            initialState={effectiveProfile.state || 'Karnataka'}
            onComplete={(res) => void handleCompleteOnboarding(res)}
            onClose={() => setOnboardingOpen(false)}
          />
        </Suspense>
      )}

      {/* Authentication Modal */}
      {authModalOpen && (
        <Suspense fallback={null}>
          <AuthModal initialMode={authModalMode} onClose={() => setAuthModalOpen(false)} />
        </Suspense>
      )}

      {/* Top Bar — Strict 3-Zone Contract */}
      <header className="sticky top-0 z-30 h-16 bg-[#0B1120]/90 backdrop-blur-md border-b border-white/8">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setSection('dashboard')}
            className="flex items-center gap-2.5 text-lg font-display font-bold tracking-wider whitespace-nowrap shrink-0 cursor-pointer group"
          >
            <AbhayaLogo size={32} className="transition-transform group-hover:scale-105" />
            <span className="bg-gradient-to-b from-white via-slate-100 to-slate-400 bg-clip-text text-transparent">
              {t('appName')}
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-6" aria-label="Primary">
            {primaryNav.map((item) => {
              const isActive = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`py-1 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                    isActive
                      ? item.id === 'sos'
                        ? 'text-red-300 border-red-500'
                        : 'text-white border-violet-500'
                      : 'text-slate-400 hover:text-white border-transparent'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="header" />
            {user ? (
              <button
                type="button"
                onClick={() => setSection('settings')}
                className="min-h-[38px] px-4 rounded-lg bg-[#131C31] hover:bg-[#1C2742] border border-white/12 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors"
              >
                {firstName || t('navSettings')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthModalMode('login');
                  setAuthModalOpen(true);
                }}
                className="min-h-[38px] px-4 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors"
              >
                {t('navSignIn')}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-24 md:pb-12">
        {syncWarning && (
          <div
            role="alert"
            className="mb-6 rounded-xl bg-amber-950/45 border border-amber-500/45 px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <p className="text-xs text-amber-100 leading-relaxed">{syncWarning}</p>
            <button
              type="button"
              onClick={() => setSyncWarning('')}
              className="text-xs font-medium text-amber-200 hover:text-white underline whitespace-nowrap self-start sm:self-auto"
            >
              {t('dismiss')}
            </button>
          </div>
        )}

        {shareReminderDue && activeShare && (
          <div
            role="alert"
            className="mb-6 rounded-xl bg-violet-950/60 border border-violet-400/55 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <p className="text-sm font-medium text-white">
              {t('shareReminderText', {
                minutes: activeShare.reminderMinutes,
                dest: activeShare.destinationName || activeShare.label,
              })}
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShareReminderDue(false)}
                className="min-h-[36px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
              >
                {t('iAmSafe')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShareReminderDue(false);
                  handleStartSosTrigger();
                }}
                className="min-h-[36px] px-3.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold"
              >
                {t('triggerSos')}
              </button>
            </div>
          </div>
        )}

        {activeSos && section !== 'sos' && (
          <div className="mb-6 rounded-xl bg-red-950/70 border border-red-500/60 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm font-medium text-red-100">{t('sosActiveTitle')}</p>
            <button
              type="button"
              onClick={() => setSection('sos')}
              className="min-h-[38px] px-4 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold whitespace-nowrap self-start sm:self-auto"
            >
              {t('openActiveSos')}
            </button>
          </div>
        )}

        {section === 'dashboard' && (
          <DashboardView
            profile={effectiveProfile}
            isSignedIn={Boolean(user)}
            activeSos={activeSos}
            activeCheckin={activeCheckin}
            activeShare={activeShare}
            checkinSecondsLeft={checkinSecondsLeft}
            contacts={contacts}
            medicalCard={medicalCard}
            location={tracker.location ?? tracker.lastKnownLocation}
            activity={activity}
            onNavigate={setSection}
            onQuickSos={handleStartSosTrigger}
            onOpenAuth={(mode) => {
              setAuthModalMode(mode);
              setAuthModalOpen(true);
            }}
            onOpenLanguage={() => setLanguageModalOpen(true)}
            onOpenOnboarding={() => setOnboardingOpen(true)}
          />
        )}

        <Suspense fallback={<ViewLoadingFallback label={t('loadingText')} />}>
          {section === 'guardian' && (
            <GuardianView
              profile={effectiveProfile}
              contacts={contacts}
              location={tracker.location}
              lastKnownLocation={tracker.lastKnownLocation}
              locationStatus={tracker.status}
              activeSos={activeSos}
              activeCheckin={activeCheckin}
              alertMessage={alertMessage}
              onTriggerSos={handleStartSosTrigger}
              onNavigate={setSection}
              onOpenLanguage={() => setLanguageModalOpen(true)}
              onRequestLocation={tracker.requestOnce}
              onStartQuickFakeCall={() => setFakeCallActive(FAKE_CALL_PRESETS[0])}
              onToggleSiren={handleToggleSiren}
            />
          )}

          {section === 'sos' && (
            <SosModule
              activeSos={activeSos}
              countdown={countdown}
              countdownSecondsSetting={effectiveProfile.sosCountdownSeconds}
              sirenActive={sirenActive}
              strobeActive={strobeActive}
              location={tracker.location ?? tracker.lastKnownLocation}
              isLastKnownLocation={!tracker.location && Boolean(tracker.lastKnownLocation)}
              locationStatus={tracker.status}
              locationError={tracker.errorMessage}
              contacts={contacts}
              alertMessage={alertMessage}
              addressNote={addressNote}
              onAddressNoteChange={setAddressNote}
              onStartSos={handleStartSosTrigger}
              onCancelCountdown={() => setCountdown(null)}
              onResolveSos={(status, note) => {
                if (activeSos) void handleResolveSos(activeSos.id, status, note);
              }}
              onToggleSiren={handleToggleSiren}
              onToggleStrobe={() => setStrobeActive((v) => !v)}
              onLocateNow={() => void tracker.requestOnce()}
              onScheduleFakeCall={handleScheduleFakeCall}
              fakeCallDelayLeft={fakeCallDelayLeft}
              onCancelFakeCall={() => {
                setFakeCallDelayLeft(null);
                pendingFakeCallRef.current = null;
              }}
              onManageContacts={() => setSection('contacts')}
              sosCloudSyncStatus={sosCloudSyncStatus}
              onRetrySosSync={() => void handleRetrySosSync()}
            />
          )}

          {section === 'contacts' && (
            <ContactsView
              contacts={contacts}
              isSignedIn={Boolean(user)}
              isVerified={isVerified}
              isLoading={contactsLoading}
              loadError={contactsError}
              onRetryLoad={() => void retryLoadContacts()}
              onSaveContact={handleSaveContact}
              onDeleteContact={handleDeleteContact}
              onAssignToSlot={handleAssignToSlot}
              onOpenAuth={() => {
                setAuthModalMode('login');
                setAuthModalOpen(true);
              }}
              defaultShareText={alertMessage}
            />
          )}

          {section === 'checkin' && (
            <CheckinView
              activeCheckin={activeCheckin}
              secondsLeft={checkinSecondsLeft}
              defaultDurationMinutes={effectiveProfile.defaultCheckinMinutes}
              contacts={contacts}
              checkedItems={checkedItems}
              onToggleChecklist={(id) =>
                setCheckedItems((prev) =>
                  prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                )
              }
              onStartCheckin={handleStartCheckin}
              onExtendCheckin={handleExtendCheckin}
              onFinalizeCheckin={handleFinalizeCheckin}
              onEscalateToSos={() => void activateSos('checkin_overdue')}
            />
          )}

          {section === 'location' && (
            <LocationView
              location={tracker.location}
              lastKnownLocation={tracker.lastKnownLocation}
              status={tracker.status}
              errorMessage={tracker.errorMessage}
              isWatching={tracker.isWatching}
              contacts={contacts}
              activeShare={activeShare}
              locationShares={locationShares}
              onRequestOnce={tracker.requestOnce}
              onStartWatching={tracker.startWatching}
              onStopWatching={tracker.stopWatching}
              onClearLastKnown={tracker.clearLastKnownLocation}
              onStartShare={handleStartShare}
              onEndShare={handleEndShare}
              onDeleteShare={handleDeleteShare}
              onClearShareHistory={handleClearShareHistory}
            />
          )}

          {section === 'medical' && (
            <MedicalCardView
              card={medicalCard}
              fullName={effectiveProfile.fullName}
              onSave={handleSaveMedical}
            />
          )}

          {section === 'history' && (
            <HistoryView
              sosAlerts={sosAlerts}
              checkins={checkins}
              locationShares={locationShares}
              activity={activity}
              onResolveAlert={handleResolveSos}
            />
          )}

          {section === 'safety' && <SafetyTipsView />}

          {section === 'settings' && (
            <SettingsView
              profile={effectiveProfile}
              isSignedIn={Boolean(user)}
              isVerified={isVerified}
              onSaveProfile={handleSaveProfile}
              onSavePrivacy={handleSavePrivacy}
              onResendVerification={resendVerificationEmail}
              onRefreshVerification={refreshVerification}
              onLogout={logout}
              onOpenAuth={() => {
                setAuthModalMode('login');
                setAuthModalOpen(true);
              }}
              onOpenLanguageModal={() => setLanguageModalOpen(true)}
              onNavigate={setSection}
              showAdminOps={isAdmin || canBootstrapPrimaryAdmin}
            />
          )}

          {section === 'admin' && <AdminOpsView />}
        </Suspense>
      </main>

      <footer className="hidden md:block border-t border-white/8 py-6">
        <div className="max-w-7xl mx-auto px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <div className="flex items-center gap-3">
            <span className="font-display font-semibold text-slate-200">{t('appName')}</span>
            <span aria-hidden="true">·</span>
            <span>{t('tagline')}</span>
          </div>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setLanguageModalOpen(true)}
              className="hover:text-white transition-colors whitespace-nowrap"
            >
              {languageMeta.nativeName}
            </button>
            <button
              type="button"
              onClick={() => setSection('medical')}
              className="hover:text-white transition-colors whitespace-nowrap"
            >
              {t('navMedical')}
            </button>
            <button
              type="button"
              onClick={() => setSection('history')}
              className="hover:text-white transition-colors whitespace-nowrap"
            >
              {t('navHistory')}
            </button>
            <button
              type="button"
              onClick={() => setSection('safety')}
              className="hover:text-white transition-colors whitespace-nowrap"
            >
              {t('navSafety')}
            </button>
            <button
              type="button"
              onClick={() => setSection('settings')}
              className="hover:text-white transition-colors whitespace-nowrap"
            >
              {t('navSettings')}
            </button>
            <a href="tel:112" className="text-red-300 hover:text-red-200 font-mono whitespace-nowrap">
              {t('call112')}
            </a>
          </div>
        </div>
      </footer>

      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0B1120]/95 backdrop-blur-md border-t border-white/10 pb-safe"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-5 h-14 items-center">
          {(
            [
              ['dashboard', t('navHome'), LayoutDashboard],
              ['guardian', t('navGuardian'), Sparkles],
              ['sos', t('navSos'), ShieldAlert],
              ['contacts', t('navContacts'), Users],
              ['settings', t('navMore'), Settings],
            ] as const
          ).map(([id, label, Icon]) => {
            const active =
              section === id ||
              (id === 'settings' &&
                ['medical', 'history', 'safety', 'location', 'checkin', 'admin'].includes(section));
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                className={`h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                  id === 'sos'
                    ? active
                      ? 'text-red-400'
                      : 'text-red-300/90'
                    : active
                      ? 'text-violet-300'
                      : 'text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="truncate max-w-[68px]">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <OfflineIndicator />
    </div>
  );
}
