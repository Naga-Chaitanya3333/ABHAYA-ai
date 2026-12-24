import {
  AlertTriangle,
  BookOpen,
  Clock,
  Globe,
  Loader2,
  MapPin,
  MessageSquareText,
  Mic,
  MicOff,
  Phone,
  PhoneCall,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { INDIA_HELPLINES, SAFETY_TIPS } from '../data/indiaData';
import { useVoiceAssistant } from '../hooks/useVoiceAssistant';
import {
  askGuardian,
  checkGuardianHealth,
  GuardianServiceError,
  type GuardianConnectionStatus,
} from '../services/guardianService';
import type {
  EmergencyContact,
  GeoLocationData,
  GuardianActionId,
  GuardianMessage,
  GuardianUrgency,
  NavSection,
  SafetyCheckinRecord,
  SosAlertRecord,
  UserProfile,
} from '../types/safety';
import { isEmergencyServiceContact, resolvePrimaryContactSlots } from '../utils/contactSlots';
import {
  formatMapsUrl,
  formatRelativeTime,
  formatTimestamp,
  safeId,
  toSmsHref,
  toTelHref,
} from '../utils/validation';

const STORAGE_KEY_GUARDIAN = 'abhaya2_local_guardian_messages';

function loadMessages(): GuardianMessage[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_GUARDIAN);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as GuardianMessage[]).slice(-40) : [];
  } catch {
    return [];
  }
}

function saveMessages(messages: GuardianMessage[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_GUARDIAN, JSON.stringify(messages.slice(-40)));
  } catch {
    // ignore storage quota errors
  }
}

interface GuardianViewProps {
  profile: UserProfile;
  contacts: EmergencyContact[];
  location: GeoLocationData | null;
  lastKnownLocation: GeoLocationData | null;
  locationStatus: string;
  activeSos: SosAlertRecord | null;
  activeCheckin: SafetyCheckinRecord | null;
  alertMessage: string;
  onTriggerSos: () => void;
  onNavigate: (section: NavSection) => void;
  onOpenLanguage: () => void;
  onRequestLocation: () => Promise<GeoLocationData | null>;
  onStartQuickFakeCall: () => void;
  onToggleSiren: () => void;
}

export function GuardianView({
  profile,
  contacts,
  location,
  lastKnownLocation,
  locationStatus,
  activeSos,
  activeCheckin,
  alertMessage,
  onTriggerSos,
  onNavigate,
  onOpenLanguage,
  onRequestLocation,
  onStartQuickFakeCall,
  onToggleSiren,
}: GuardianViewProps) {
  const { language, languageMeta, t } = useLanguage();
  const [messages, setMessages] = useState<GuardianMessage[]>(() => loadMessages());
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorState, setErrorState] = useState<{ code: string; message: string } | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [health, setHealth] = useState<{
    status: GuardianConnectionStatus;
    online: boolean;
    configured: boolean;
    checking: boolean;
    latencyMs?: number;
  }>({
    status: 'checking',
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    configured: false,
    checking: true,
  });

  // Explicit opt-in privacy toggles (GPS sharing with AI is OFF by default)
  const [shareLocationWithAi, setShareLocationWithAi] = useState(false);
  const [shareRegionWithAi, setShareRegionWithAi] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [showOfflineTips, setShowOfflineTips] = useState(false);

  const endRef = useRef<HTMLDivElement | null>(null);
  const mountedRef = useRef(true);
  const voice = useVoiceAssistant(languageMeta.bcp47);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    saveMessages(messages);
  }, [messages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending]);

  // Monitor genuine browser online/offline state and real backend AI configuration
  const refreshHealth = useCallback(async () => {
    if (mountedRef.current) {
      setHealth((prev) => ({ ...prev, status: 'checking', checking: true }));
    }
    const result = await checkGuardianHealth();
    if (!mountedRef.current) return;
    setHealth({
      status: result.status,
      online: result.online,
      configured: result.configured,
      checking: false,
      latencyMs: result.latencyMs,
    });
  }, []);

  useEffect(() => {
    void refreshHealth();
    const onOnline = () => void refreshHealth();
    const onOffline = () =>
      setHealth({
        status: 'offline',
        online: false,
        configured: false,
        checking: false,
      });
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [refreshHealth]);

  const suggestedPrompts = useMemo(
    () => [
      { id: 'cab', label: t('guardianPromptCabLabel'), text: t('guardianPromptCabText') },
      {
        id: 'followed',
        label: t('guardianPromptFollowedLabel'),
        text: t('guardianPromptFollowedText'),
      },
      {
        id: 'workplace',
        label: t('guardianPromptWorkplaceLabel'),
        text: t('guardianPromptWorkplaceText'),
      },
      { id: 'cyber', label: t('guardianPromptCyberLabel'), text: t('guardianPromptCyberText') },
      { id: 'elder', label: t('guardianPromptElderLabel'), text: t('guardianPromptElderText') },
      { id: 'app-help', label: t('guardianPromptAppLabel'), text: t('guardianPromptAppText') },
    ],
    [t]
  );

  const effectiveLocation = location ?? lastKnownLocation;
  const isUsingLastKnown = !location && Boolean(lastKnownLocation);
  const aiUnavailable =
    !health.checking &&
    (health.status === 'offline' ||
      health.status === 'unconfigured' ||
      health.status === 'error' ||
      errorState !== null);

  const primaryContacts = useMemo(
    () => resolvePrimaryContactSlots(contacts).primaryList,
    [contacts]
  );

  const handleToggleLocationConsent = async () => {
    if (!shareLocationWithAi) {
      setShareLocationWithAi(true);
      if (!location) {
        await onRequestLocation();
      }
    } else {
      setShareLocationWithAi(false);
    }
  };

  const handleActionClick = (action: GuardianActionId) => {
    switch (action) {
      case 'TRIGGER_SOS':
        onTriggerSos();
        break;
      case 'CALL_112':
        window.location.href = 'tel:112';
        break;
      case 'CALL_181':
        window.location.href = 'tel:181';
        break;
      case 'CALL_1091':
        window.location.href = 'tel:1091';
        break;
      case 'CALL_108':
        window.location.href = 'tel:108';
        break;
      case 'CALL_1930':
        window.location.href = 'tel:1930';
        break;
      case 'SHARE_LOCATION':
        onNavigate('location');
        break;
      case 'OPEN_CONTACTS':
        onNavigate('contacts');
        break;
      case 'START_CHECKIN':
        onNavigate('checkin');
        break;
      case 'FAKE_CALL':
        onStartQuickFakeCall();
        break;
      case 'OPEN_SIREN':
        onToggleSiren();
        break;
      case 'SAFETY_TIPS':
        onNavigate('safety');
        break;
    }
  };

  const getActionMeta = (action: GuardianActionId): { label: string; tone: 'red' | 'default' } => {
    switch (action) {
      case 'TRIGGER_SOS':
        return { label: t('triggerSos'), tone: 'red' };
      case 'CALL_112':
        return { label: t('call112'), tone: 'red' };
      case 'CALL_181':
        return { label: t('guardianCall181Label'), tone: 'default' };
      case 'CALL_1091':
        return { label: t('guardianCall1091Label'), tone: 'default' };
      case 'CALL_108':
        return { label: t('guardianCall108Label'), tone: 'default' };
      case 'CALL_1930':
        return { label: t('guardianCall1930Label'), tone: 'default' };
      case 'SHARE_LOCATION':
        return { label: t('navLocation'), tone: 'default' };
      case 'OPEN_CONTACTS':
        return { label: t('navContacts'), tone: 'default' };
      case 'START_CHECKIN':
        return { label: t('navCheckin'), tone: 'default' };
      case 'FAKE_CALL':
        return { label: t('startFakeCall'), tone: 'default' };
      case 'OPEN_SIREN':
        return { label: t('soundSiren'), tone: 'default' };
      case 'SAFETY_TIPS':
        return { label: t('navSafety'), tone: 'default' };
    }
  };

  const handleSend = useCallback(
    async (textOverride?: string, isRetry = false) => {
      const prompt = (textOverride ?? input).trim();
      if (!prompt || sending) return;

      setErrorState(null);
      setLastFailedPrompt(null);
      setConfirmClear(false);
      if (!textOverride) setInput('');
      if (voice.isListening) voice.stopListening();

      const historyBefore = isRetry ? messages.slice(0, -1) : messages;
      if (!isRetry) {
        const userMsg: GuardianMessage = {
          id: safeId('g_usr'),
          role: 'user',
          text: prompt.slice(0, 1500),
          languageCode: language,
          createdAtMs: Date.now(),
        };
        setMessages((prev) => [...prev, userMsg].slice(-40));
      }
      setSending(true);

      try {
        const response = await askGuardian({
          message: prompt,
          languageCode: language,
          history: historyBefore.slice(-8),
          context: {
            shareLocation: shareLocationWithAi,
            shareRegion: shareRegionWithAi,
            latitude: shareLocationWithAi ? effectiveLocation?.latitude : undefined,
            longitude: shareLocationWithAi ? effectiveLocation?.longitude : undefined,
            accuracy: shareLocationWithAi ? effectiveLocation?.accuracy : undefined,
            isLastKnown: shareLocationWithAi ? isUsingLastKnown : undefined,
            state: shareRegionWithAi ? profile.state : undefined,
            city: shareRegionWithAi ? profile.city : undefined,
            district: shareRegionWithAi ? profile.district : undefined,
            contactsCount: contacts.length,
            activeSos: Boolean(activeSos),
            activeCheckinDestination: activeCheckin?.destination ?? '',
          },
        });

        const assistantMsg: GuardianMessage = {
          id: safeId('g_ai'),
          role: 'assistant',
          text: response.reply,
          languageCode: language,
          createdAtMs: Date.now(),
          structured: response,
        };

        setMessages((prev) => [...prev, assistantMsg].slice(-40));
        if (!mountedRef.current) return;
        setHealth((prev) => ({
          ...prev,
          status: 'online',
          online: true,
          configured: true,
          checking: false,
        }));

        if (autoSpeak && voice.isTtsSupported) {
          const spoken = [response.reply, ...response.immediateSteps.slice(0, 3)].join('. ');
          voice.speakText(assistantMsg.id, spoken);
        }
      } catch (err: unknown) {
        if (!mountedRef.current) return;
        setLastFailedPrompt(prompt);
        if (err instanceof GuardianServiceError) {
          setErrorState({ code: err.code, message: err.message });
          if (err.code === 'offline') {
            setHealth({ status: 'offline', online: false, configured: false, checking: false });
          } else if (err.code === 'unconfigured') {
            setHealth({ status: 'unconfigured', online: true, configured: false, checking: false });
          } else if (err.code === 'auth_key' || err.code === 'model_not_found') {
            setHealth({ status: 'error', online: true, configured: false, checking: false });
          }
        } else {
          setErrorState({
            code: 'server_error',
            message: t('guardianOfflineDesc'),
          });
          setHealth((prev) => ({ ...prev, status: 'error', checking: false }));
        }
      } finally {
        if (mountedRef.current) {
          setSending(false);
        }
      }
    },
    [
      activeCheckin?.destination,
      activeSos,
      autoSpeak,
      contacts.length,
      effectiveLocation,
      input,
      isUsingLastKnown,
      language,
      messages,
      profile.city,
      profile.district,
      profile.state,
      sending,
      shareLocationWithAi,
      shareRegionWithAi,
      t,
      voice,
    ]
  );

  const handleVoiceToggle = () => {
    if (voice.isListening) {
      voice.stopListening();
      return;
    }
    voice.startListening((spokenText) => {
      setInput((prev) => (prev ? `${prev} ${spokenText}` : spokenText));
    });
  };

  const handleClearConversation = () => {
    voice.stopSpeaking();
    setMessages([]);
    setErrorState(null);
    setLastFailedPrompt(null);
    setConfirmClear(false);
    try {
      localStorage.removeItem(STORAGE_KEY_GUARDIAN);
    } catch {
      // ignore
    }
  };

  const urgencyStyles: Record<
    GuardianUrgency,
    { card: string; label: string; labelClass: string }
  > = {
    NORMAL: {
      card: 'bg-[#131C31] border-white/12',
      label: t('guardianUrgencyNormal'),
      labelClass: 'text-violet-300',
    },
    URGENT: {
      card: 'bg-amber-950/35 border-amber-500/45',
      label: t('guardianUrgencyUrgent'),
      labelClass: 'text-amber-300',
    },
    EMERGENCY: {
      card: 'bg-red-950/55 border-red-500/65',
      label: t('guardianUrgencyEmergency'),
      labelClass: 'text-red-200',
    },
  };

  // Honest connection indicator (never claims Online unless verified by JSON health/API check)
  const statusMeta = (() => {
    if (health.checking) {
      return {
        label: t('guardianStatusChecking'),
        className: 'bg-slate-800/80 border-white/15 text-slate-300',
        icon: <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-300" />,
      };
    }
    if (health.status === 'online' && !errorState) {
      return {
        label: t('guardianStatusOnline'),
        className: 'bg-emerald-950/55 border-emerald-500/45 text-emerald-200',
        icon: <Wifi className="w-3.5 h-3.5 text-emerald-400" />,
      };
    }
    if (health.status === 'unconfigured') {
      return {
        label: t('guardianStatusUnconfigured'),
        className: 'bg-amber-950/55 border-amber-500/45 text-amber-200',
        icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-300" />,
      };
    }
    if (health.status === 'offline') {
      return {
        label: t('guardianStatusOffline'),
        className: 'bg-red-950/55 border-red-500/45 text-red-200',
        icon: <WifiOff className="w-3.5 h-3.5 text-red-300" />,
      };
    }
    return {
      label: t('guardianStatusError'),
      className: 'bg-amber-950/55 border-amber-500/45 text-amber-200',
      icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-300" />,
    };
  })();

  return (
    <div className="space-y-6">
      {/* Always-Ready Independent Emergency Bar (NEVER gated by AI or network) */}
      <section className="rounded-xl bg-[#131C31] border border-red-500/35 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <ShieldAlert className="w-5 h-5 text-red-400 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-white">{t('guardianImmediateBarTitle')}</p>
            <p className="text-xs text-slate-400">{t('guardianImmediateBarDesc')}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onTriggerSos}
            className="min-h-[40px] px-4 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <ShieldAlert className="w-4 h-4" />
            <span>{activeSos ? t('openActiveSos') : t('triggerSos')}</span>
          </button>
          <a
            href="tel:112"
            className="min-h-[40px] px-4 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>{t('call112')}</span>
          </a>
          <a
            href="tel:181"
            className="min-h-[40px] px-3.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Phone className="w-3.5 h-3.5" />
            <span>{t('guardianHelpline181Short')}</span>
          </a>
          <button
            type="button"
            onClick={() => onNavigate('location')}
            className="min-h-[40px] px-3.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>{t('navLocation')}</span>
          </button>
        </div>
      </section>

      {/* Title, Honest Connection State, Language & Privacy Controls */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5 text-violet-300 text-xs font-medium">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {t('appName')} · {t('guardianKicker')}
              </span>
            </span>
            <span
              role="status"
              aria-live="polite"
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-[11px] font-medium ${statusMeta.className}`}
            >
              {statusMeta.icon}
              <span>{statusMeta.label}</span>
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-semibold text-white">
            {t('guardianTitle')}
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl leading-relaxed">
            {t('guardianSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setErrorState(null);
              void refreshHealth();
            }}
            disabled={health.checking}
            title={t('guardianRetryCheck')}
            className="min-h-[40px] px-3 rounded-lg bg-[#131C31] hover:bg-[#1C2742] border border-white/12 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${health.checking ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{t('guardianRetryCheck')}</span>
          </button>

          <button
            type="button"
            onClick={onOpenLanguage}
            className="min-h-[40px] px-3.5 rounded-lg bg-[#131C31] hover:bg-[#1C2742] border border-white/12 text-xs font-medium text-slate-100 inline-flex items-center gap-2 cursor-pointer"
          >
            <Globe className="w-4 h-4 text-violet-300" />
            <span>{languageMeta.nativeName}</span>
          </button>

          {messages.length > 0 && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="min-h-[40px] px-3.5 rounded-lg bg-[#131C31] hover:bg-red-950/60 border border-white/12 hover:border-red-500/40 text-xs font-medium text-slate-300 hover:text-red-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('guardianClearChat')}</span>
            </button>
          )}

          {confirmClear && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClearConversation}
                className="min-h-[40px] px-3.5 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white cursor-pointer"
              >
                {t('confirmDelete')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[40px] px-3 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-slate-200 cursor-pointer"
              >
                {t('cancel')}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Main Split: Conversation Canvas + Consent & Offline Support Rail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Conversation Area */}
        <div className="lg:col-span-8 flex flex-col gap-4">
          {/* Explicit Offline / Unavailable Honest Fallback */}
          {aiUnavailable && (
            <section className="rounded-xl bg-[#131C31] border border-amber-500/45 p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <WifiOff className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                  <div className="space-y-1.5">
                    <span className="inline-block text-[10px] font-semibold uppercase tracking-wider text-amber-200 bg-amber-950/70 border border-amber-500/35 px-2 py-0.5 rounded">
                      {t('guardianFallbackBadge')}
                    </span>
                    <h2 className="text-sm font-semibold text-white">
                      {t('guardianOfflineTitle')}
                    </h2>
                    <p className="text-xs text-slate-200 leading-relaxed">
                      {errorState?.message ||
                        (health.status === 'offline'
                          ? t('guardianOfflineDeviceMsg')
                          : health.status === 'unconfigured'
                            ? t('guardianUnconfiguredMsg')
                            : t('guardianServiceErrorMsg'))}
                    </p>
                    <p className="text-xs text-slate-400">{t('guardianOfflineDesc')}</p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setErrorState(null);
                    void refreshHealth();
                  }}
                  className="min-h-[40px] px-4 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t('guardianRetryCheck')}</span>
                </button>
                {lastFailedPrompt && (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => void handleSend(lastFailedPrompt, true)}
                    className="min-h-[40px] px-4 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{t('guardianRetryMessage')}</span>
                  </button>
                )}
                <a
                  href="tel:112"
                  className="min-h-[40px] px-4 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
                >
                  <PhoneCall className="w-4 h-4" />
                  <span>{t('guardianEmergency112Btn')}</span>
                </a>
                <button
                  type="button"
                  onClick={() => setShowOfflineTips((v) => !v)}
                  className="min-h-[40px] px-4 rounded-lg bg-white/10 hover:bg-white/15 text-slate-100 text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>
                    {showOfflineTips
                      ? t('guardianHideOfflineSteps')
                      : t('guardianReadOfflineSteps')}
                  </span>
                </button>
              </div>

              {showOfflineTips && (
                <div className="space-y-3 pt-2 border-t border-white/10">
                  {SAFETY_TIPS.slice(0, 3).map((tip) => (
                    <div key={tip.id} className="space-y-1">
                      <p className="text-xs font-semibold text-white">{tip.title}</p>
                      <ul className="space-y-1 text-xs text-slate-300 list-disc ps-4">
                        {tip.steps.slice(0, 2).map((step, idx) => (
                          <li key={idx}>{step}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Conversation Stream */}
          <div className="abhaya-surface rounded-2xl p-4 sm:p-6 min-h-[380px] max-h-[560px] overflow-y-auto space-y-5">
            {messages.length === 0 ? (
              <div className="space-y-6 py-4">
                <div className="text-center max-w-md mx-auto space-y-2">
                  <ShieldCheck className="w-8 h-8 text-violet-300 mx-auto" />
                  <h2 className="text-base font-semibold text-white">
                    {t('guardianEmptyHeading', { lang: languageMeta.nativeName })}
                  </h2>
                  <p className="text-xs text-slate-400 leading-relaxed">{t('guardianEmptyDesc')}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {suggestedPrompts.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void handleSend(item.text)}
                      disabled={sending}
                      className="rounded-xl bg-[#0B1120]/70 hover:bg-[#1C2742] border border-white/10 hover:border-violet-400/40 p-3.5 text-start transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <p className="text-xs font-semibold text-white">{item.label}</p>
                      <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{item.text}</p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[85%] rounded-2xl bg-violet-600/25 border border-violet-400/35 px-4 py-3 text-sm text-white leading-relaxed">
                        <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                        <p className="text-[10px] text-violet-200/80 mt-1.5 text-end tabular-nums">
                          {formatRelativeTime(msg.createdAtMs, languageMeta.bcp47)}
                        </p>
                      </div>
                    </div>
                  );
                }

                const structured = msg.structured;
                const urgency = structured?.urgencyLevel ?? 'NORMAL';
                const style = urgencyStyles[urgency];
                const isSpeaking = voice.speakingMessageId === msg.id;

                return (
                  <article
                    key={msg.id}
                    className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${style.card}`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        {urgency === 'EMERGENCY' ? (
                          <ShieldAlert className="w-4 h-4 text-red-300" />
                        ) : urgency === 'URGENT' ? (
                          <AlertTriangle className="w-4 h-4 text-amber-300" />
                        ) : (
                          <ShieldCheck className="w-4 h-4 text-violet-300" />
                        )}
                        <span className={`text-xs font-semibold ${style.labelClass}`}>
                          {style.label}
                        </span>
                        {structured?.providerUsed === 'backup' && (
                          <span className="text-[10px] font-medium text-amber-200 bg-amber-950/60 border border-amber-500/35 px-1.5 py-0.5 rounded">
                            {t('guardianBackupAiBadge')}
                          </span>
                        )}
                      </div>

                      {voice.isTtsSupported && (
                        <button
                          type="button"
                          onClick={() => {
                            const spoken = structured
                              ? [structured.reply, ...structured.immediateSteps].join('. ')
                              : msg.text;
                            voice.speakText(msg.id, spoken);
                          }}
                          className="min-h-[30px] px-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {isSpeaking ? (
                            <>
                              <VolumeX className="w-3.5 h-3.5 text-violet-300" />
                              <span>{t('guardianStopSpeaking')}</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3.5 h-3.5 text-violet-300" />
                              <span>{t('guardianListen')}</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    <p className="text-sm text-slate-100 leading-relaxed whitespace-pre-wrap break-words">
                      {msg.text}
                    </p>

                    {structured && structured.immediateSteps.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <p className="text-xs font-semibold text-slate-200">
                          {t('guardianImmediateSteps')}
                        </p>
                        <ol className="space-y-1.5 text-xs text-slate-200 list-decimal ps-4 leading-relaxed">
                          {structured.immediateSteps.map((step, i) => (
                            <li key={i}>{step}</li>
                          ))}
                        </ol>
                      </div>
                    )}

                    {structured && structured.recommendedActions.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-white/10">
                        <p className="text-[11px] font-medium text-slate-400">
                          {t('guardianQuickActions')}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {structured.recommendedActions.map((action) => {
                            const meta = getActionMeta(action);
                            return (
                              <button
                                key={action}
                                type="button"
                                onClick={() => handleActionClick(action)}
                                className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                                  meta.tone === 'red'
                                    ? 'bg-red-600 hover:bg-red-500 text-white'
                                    : 'bg-white/10 hover:bg-white/15 border border-white/12 text-white'
                                }`}
                              >
                                {meta.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {structured && structured.verifiedHelplines.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {structured.verifiedHelplines.map((line) => (
                          <a
                            key={line.number}
                            href={`tel:${line.number}`}
                            className="min-h-[32px] px-3 rounded-lg bg-[#0B1120]/70 hover:bg-[#0B1120] border border-white/12 text-[11px] text-slate-200 inline-flex items-center gap-1.5"
                          >
                            <Phone className="w-3 h-3 text-red-300" />
                            <span className="font-mono font-semibold text-white">{line.number}</span>
                            <span className="text-slate-400">{line.name}</span>
                          </a>
                        ))}
                      </div>
                    )}

                    {structured?.safetyNote && (
                      <p className="text-[11px] text-slate-300/90 border-t border-white/10 pt-2.5 leading-relaxed">
                        {structured.safetyNote}
                      </p>
                    )}

                    {structured?.disclaimer && (
                      <p className="text-[11px] text-slate-400 italic leading-relaxed">
                        {structured.disclaimer}
                      </p>
                    )}
                  </article>
                );
              })
            )}

            {sending && (
              <div className="flex items-center gap-2.5 text-xs text-violet-200 py-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{t('guardianPreparing')}</span>
              </div>
            )}

            <div ref={endRef} />
          </div>

          {/* Voice + Text Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="abhaya-surface rounded-2xl p-4 space-y-3"
          >
            {voice.isListening && (
              <div className="rounded-lg bg-violet-950/50 border border-violet-500/40 px-3.5 py-2 flex items-center justify-between gap-3 text-xs text-violet-100">
                <div className="flex items-center gap-2 min-w-0">
                  <Mic className="w-4 h-4 text-violet-300 shrink-0" />
                  <span className="truncate">
                    {voice.interimTranscript || t('guardianListening')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={voice.stopListening}
                  className="text-xs font-semibold text-white underline shrink-0 cursor-pointer"
                >
                  {t('stop')}
                </button>
              </div>
            )}

            {voice.voiceError && (
              <div className="rounded-lg bg-amber-950/40 border border-amber-500/35 px-3.5 py-2 flex items-center justify-between gap-3 text-xs text-amber-200">
                <span>{voice.voiceError}</span>
                <button
                  type="button"
                  onClick={voice.clearVoiceError}
                  className="text-amber-100 hover:text-white underline shrink-0 cursor-pointer"
                >
                  {t('dismiss')}
                </button>
              </div>
            )}

            <label htmlFor="guardian-input" className="sr-only">
              {t('guardianPlaceholder')}
            </label>
            <textarea
              id="guardian-input"
              rows={2}
              maxLength={1500}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={t('guardianPlaceholder')}
              className="w-full rounded-xl bg-[#0B1120] border border-white/12 focus:border-violet-400 focus:outline-none px-4 py-3 text-sm text-white placeholder:text-slate-500 resize-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleVoiceToggle}
                  aria-label={voice.isListening ? t('guardianListening') : t('guardianSpeak')}
                  title={t('guardianSpeak')}
                  className={`min-h-[40px] px-3.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    voice.isListening
                      ? 'bg-violet-600 border-violet-400 text-white'
                      : 'bg-[#0B1120] hover:bg-[#1C2742] border-white/12 text-slate-200'
                  }`}
                >
                  {voice.isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  <span>{voice.isListening ? t('guardianStopMic') : t('guardianSpeak')}</span>
                </button>

                {voice.isTtsSupported && (
                  <button
                    type="button"
                    onClick={() => setAutoSpeak((v) => !v)}
                    className={`min-h-[40px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      autoSpeak
                        ? 'bg-violet-600/25 border-violet-400/50 text-violet-100'
                        : 'bg-[#0B1120] hover:bg-[#1C2742] border-white/12 text-slate-400'
                    }`}
                  >
                    {autoSpeak ? (
                      <Volume2 className="w-3.5 h-3.5" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5" />
                    )}
                    <span>{t('guardianAutoSpeak')}</span>
                  </button>
                )}

                {input.length > 1200 && (
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {input.length}/1500
                  </span>
                )}
              </div>

              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="min-h-[42px] px-5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:bg-white/10 disabled:text-slate-500 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                {sending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>{t('guardianSend')}</span>
              </button>
            </div>
          </form>

          <p className="text-[11px] text-slate-400 leading-relaxed px-1">
            {t('guardianPrivacyNote')}
          </p>
        </div>

        {/* Right Rail: Explicit Privacy Consent + Trusted Contacts + Offline Location */}
        <aside className="lg:col-span-4 space-y-4">
          {/* Consent Controls */}
          <section className="abhaya-surface rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-white">{t('guardianConsentHeading')}</h2>
              <p className="text-xs text-slate-400 mt-1">{t('guardianConsentDesc')}</p>
            </div>

            <div className="space-y-3">
              <label className="flex items-start justify-between gap-3 cursor-pointer">
                <div className="space-y-0.5">
                  <p className="text-xs font-medium text-slate-100">
                    {t('guardianConsentLocation')}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {shareLocationWithAi
                      ? effectiveLocation
                        ? `${isUsingLastKnown ? t('lastKnownLocation') : t('gpsReady')} ±${effectiveLocation.accuracy}m (${formatRelativeTime(effectiveLocation.timestamp, languageMeta.bcp47)})`
                        : locationStatus === 'requesting' || locationStatus === 'locating'
                          ? t('guardianConsentLocRequesting')
                          : t('guardianConsentLocUnavailable')
                      : t('guardianConsentLocOff')}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={shareLocationWithAi}
                  onChange={() => void handleToggleLocationConsent()}
                  className="mt-0.5 h-4 w-4 accent-violet-500 rounded cursor-pointer"
                />
              </label>

              <label className="flex items-start justify-between gap-3 cursor-pointer pt-2 border-t border-white/8">
                <div className="space-y-0.5">
                  <p className="text-xs font-medium text-slate-100">
                    {t('guardianConsentRegion')}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {[profile.city || profile.district, profile.state].filter(Boolean).join(', ') ||
                      'India'}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={shareRegionWithAi}
                  onChange={(e) => setShareRegionWithAi(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-violet-500 rounded cursor-pointer"
                />
              </label>
            </div>

            {effectiveLocation && (
              <div className="rounded-xl bg-[#0B1120] border border-white/10 p-3 space-y-1.5 text-[11px]">
                <p className="text-slate-300 font-medium">
                  {isUsingLastKnown ? t('guardianLastKnownGps') : t('guardianDeviceGpsReady')}
                </p>
                <p className="font-mono text-slate-400 tabular-nums">
                  {effectiveLocation.latitude.toFixed(5)}, {effectiveLocation.longitude.toFixed(5)} ·
                  ±{effectiveLocation.accuracy}m
                </p>
                <p className="text-slate-500">{formatTimestamp(effectiveLocation.timestamp, languageMeta.bcp47)}</p>
                <a
                  href={formatMapsUrl(effectiveLocation.latitude, effectiveLocation.longitude)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-violet-300 hover:text-violet-200 underline inline-block"
                >
                  {t('guardianOpenCoordsMap')}
                </a>
              </div>
            )}
          </section>

          {/* Saved Trusted Contacts (Always Offline-Accessible) */}
          <section className="abhaya-surface rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-violet-300" />
                <h2 className="text-sm font-semibold text-white">{t('trustedContactsLabel')}</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('contacts')}
                className="text-xs text-violet-300 hover:text-violet-200 cursor-pointer"
              >
                {t('manage')}
              </button>
            </div>

            {primaryContacts.length === 0 ? (
              <p className="text-xs text-slate-400 leading-relaxed">{t('guardianNoContactsHint')}</p>
            ) : (
              <div className="divide-y divide-white/8">
                {primaryContacts.map((c) => {
                  const isEmergency = isEmergencyServiceContact(c);
                  return (
                    <div key={c.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-white truncate">{c.name}</p>
                        <p className={`text-[11px] truncate ${isEmergency ? 'text-red-300' : 'text-slate-400'}`}>
                          {isEmergency ? `${t('sosOfficialService')} · 112` : c.relationship}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <a
                          href={toTelHref(c.phone)}
                          aria-label={`${t('sosCall')} ${c.name}`}
                          className={`h-8 w-8 rounded-lg flex items-center justify-center text-white ${
                            isEmergency ? 'bg-red-600 hover:bg-red-500' : 'bg-white/10 hover:bg-white/15'
                          }`}
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </a>
                        {!isEmergency && (
                          <a
                            href={toSmsHref([c.phone], alertMessage)}
                            aria-label={`SMS ${c.name}`}
                            className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/15 flex items-center justify-center text-white"
                          >
                            <MessageSquareText className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Verified Key Helplines */}
          <section className="abhaya-surface rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">{t('guardianVerifiedHelplines')}</h2>
            <div className="divide-y divide-white/8">
              {INDIA_HELPLINES.slice(0, 6).map((line) => (
                <a
                  key={line.id}
                  href={`tel:${line.number}`}
                  className="py-2 flex items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-100 truncate">{line.name}</p>
                    <p className="text-[10px] text-slate-400">{line.availability}</p>
                  </div>
                  <span className="font-mono text-sm font-semibold text-red-300 tabular-nums shrink-0">
                    {line.number}
                  </span>
                </a>
              ))}
            </div>
            <p className="text-[11px] text-slate-400 pt-1 leading-relaxed">
              {t('guardianDisclaimerFooter')}
            </p>
          </section>

          {/* Active Timer Shortcut */}
          {activeCheckin && (
            <button
              type="button"
              onClick={() => onNavigate('checkin')}
              className="w-full abhaya-surface hover:border-violet-400/40 rounded-2xl p-4 text-start flex items-center gap-3 transition-colors cursor-pointer"
            >
              <Clock className="w-4 h-4 text-violet-300 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white">{t('guardianActiveCheckin')}</p>
                <p className="text-[11px] text-slate-400 truncate">{activeCheckin.destination}</p>
              </div>
            </button>
          )}
        </aside>
      </div>
    </div>
  );
}
