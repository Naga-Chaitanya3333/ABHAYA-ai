import {
  Check,
  CheckCircle2,
  CircleDashed,
  Copy,
  ExternalLink,
  MapPin,
  MessageSquare,
  Phone,
  PhoneCall,
  Share2,
  ShieldAlert,
  Siren,
  Users,
  VolumeX,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { FAKE_CALL_PRESETS, INDIA_HELPLINES } from '../data/indiaData';
import type {
  EmergencyContact,
  GeoLocationData,
  SosAlertRecord,
  SosContactAttempt,
  SosContactChannel,
} from '../types/safety';
import {
  PRIMARY_SLOT_CONFIG,
  getContactTypeLabel,
  getEffectiveContactType,
  isEmergencyServiceContact,
  resolvePrimaryContactSlots,
} from '../utils/contactSlots';
import {
  formatMapsUrl,
  formatTimestamp,
  toSmsHref,
  toTelHref,
  toWhatsAppHref,
} from '../utils/validation';
import type { SosCloudSyncStatus } from '../utils/sosReliability';

interface SosModuleProps {
  activeSos: SosAlertRecord | null;
  countdown: number | null;
  countdownSecondsSetting: number;
  sirenActive: boolean;
  strobeActive: boolean;
  location: GeoLocationData | null;
  isLastKnownLocation?: boolean;
  locationStatus: string;
  locationError?: string;
  contacts: EmergencyContact[];
  alertMessage: string;
  addressNote: string;
  onAddressNoteChange: (value: string) => void;
  onStartSos: () => void;
  onCancelCountdown: () => void;
  onResolveSos: (status: 'resolved' | 'false_alarm', note: string) => void;
  onToggleSiren: () => void;
  onToggleStrobe: () => void;
  onLocateNow: () => void;
  onScheduleFakeCall: (preset: (typeof FAKE_CALL_PRESETS)[number], delaySeconds: number) => void;
  fakeCallDelayLeft: number | null;
  onCancelFakeCall: () => void;
  onManageContacts?: () => void;
  sosCloudSyncStatus?: SosCloudSyncStatus;
  onRetrySosSync?: () => void;
}

export function SosModule({
  activeSos,
  countdown,
  countdownSecondsSetting,
  sirenActive,
  strobeActive,
  location,
  isLastKnownLocation = false,
  locationStatus,
  locationError = '',
  contacts,
  alertMessage,
  addressNote,
  onAddressNoteChange,
  onStartSos,
  onCancelCountdown,
  onResolveSos,
  onToggleSiren,
  onToggleStrobe,
  onLocateNow,
  onScheduleFakeCall,
  fakeCallDelayLeft,
  onCancelFakeCall,
  onManageContacts,
  sosCloudSyncStatus = 'local_only',
  onRetrySosSync,
}: SosModuleProps) {
  const { languageMeta, t } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [isOnline, setIsOnline] = useState(
    () => (typeof navigator === 'undefined' ? true : navigator.onLine)
  );
  const [resolutionNote, setResolutionNote] = useState('');
  const [selectedPreset, setSelectedPreset] = useState<(typeof FAKE_CALL_PRESETS)[number]>(
    FAKE_CALL_PRESETS[0]
  );
  const [fakeCallDelay, setFakeCallDelay] = useState(0);
  const [helplineFilter, setHelplineFilter] = useState<'all' | 'national' | 'women' | 'medical' | 'support'>('all');
  const [contactAttempts, setContactAttempts] = useState<Record<string, SosContactAttempt>>({});

  // Restore/reset attempt log cleanly when switching between active SOS incidents
  useEffect(() => {
    if (!activeSos?.id) {
      setContactAttempts({});
      return;
    }
    try {
      const saved = localStorage.getItem(`abhaya2_sos_attempts_${activeSos.id}`);
      setContactAttempts(saved ? (JSON.parse(saved) as Record<string, SosContactAttempt>) : {});
    } catch {
      setContactAttempts({});
    }
  }, [activeSos?.id]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const updateAttempts = (
    updater: (prev: Record<string, SosContactAttempt>) => Record<string, SosContactAttempt>
  ) => {
    setContactAttempts((prev) => {
      const next = updater(prev);
      if (activeSos?.id) {
        try {
          localStorage.setItem(`abhaya2_sos_attempts_${activeSos.id}`, JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
      }
      return next;
    });
  };

  const { slotMap, trustedPrimaryList, configuredCount } = useMemo(
    () => resolvePrimaryContactSlots(contacts),
    [contacts]
  );
  // Bulk SMS strictly targets personal trusted contacts only — NEVER auto-includes 112
  const trustedPhones = trustedPrimaryList.map((c) => c.phone);
  const mapsUrl = location ? formatMapsUrl(location.latitude, location.longitude) : '';

  const recordAttempt = (
    slotKey: string,
    channel: SosContactChannel,
    status: SosContactAttempt['status']
  ) => {
    updateAttempts((prev) => ({
      ...prev,
      [slotKey]: {
        slotKey,
        channel,
        status,
        updatedAtMs: Date.now(),
      },
    }));
  };

  const recordBulkSmsInitiated = () => {
    const now = Date.now();
    updateAttempts((prev) => {
      const next = { ...prev };
      for (const meta of PRIMARY_SLOT_CONFIG) {
        const contact = slotMap[meta.slot];
        if (!contact || isEmergencyServiceContact(contact)) continue;
        const key = `slot_${meta.slot}`;
        if (next[key]?.status === 'user_confirmed') continue;
        next[key] = {
          slotKey: key,
          channel: 'sms',
          status: 'sms_draft_opened',
          updatedAtMs: now,
        };
      }
      return next;
    });
  };

  const formatAttemptStatus = (attempt?: SosContactAttempt): string => {
    if (!attempt || attempt.status === 'not_initiated') return t('sosStatusNotInitiated');
    const time = new Date(attempt.updatedAtMs).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });
    switch (attempt.status) {
      case 'dialer_opened':
        return t('sosStatusDialerOpened', { time });
      case 'sms_draft_opened':
        return t('sosStatusSmsOpened', { time });
      case 'whatsapp_opened':
        return t('sosStatusWhatsAppOpened', { time });
      case 'user_confirmed':
        return t('sosStatusConfirmed', { time });
    }
  };

  const getSlotTitle = (slot: 1 | 2 | 3) =>
    slot === 1
      ? t('contactsSlot1Title')
      : slot === 2
        ? t('contactsSlot2Title')
        : t('contactsSlot3Title');

  const initiatedCount = PRIMARY_SLOT_CONFIG.filter((m) => {
    const contact = slotMap[m.slot];
    if (!contact) return false;
    const a = contactAttempts[`slot_${m.slot}`];
    return a && a.status !== 'not_initiated';
  }).length;
  const confirmedCount = PRIMARY_SLOT_CONFIG.filter((m) => {
    const contact = slotMap[m.slot];
    if (!contact) return false;
    return contactAttempts[`slot_${m.slot}`]?.status === 'user_confirmed';
  }).length;

  const filteredHelplines =
    helplineFilter === 'all'
      ? INDIA_HELPLINES
      : INDIA_HELPLINES.filter((h) => h.category === helplineFilter);

  const handleCopy = async () => {
    setCopyFailed(false);
    try {
      await navigator.clipboard.writeText(alertMessage);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopyFailed(true);
      window.setTimeout(() => setCopyFailed(false), 3000);
    }
  };

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'ABHAYA 2.0 Emergency Alert',
          text: alertMessage,
          url: mapsUrl || undefined,
        });
      } catch {
        // user cancelled share
      }
    } else {
      await handleCopy();
    }
  };

  return (
    <div className="space-y-8">
      <section
        className={`rounded-2xl p-6 sm:p-8 border transition-colors ${
          activeSos
            ? 'bg-red-950/55 border-red-500/60'
            : countdown !== null
              ? 'bg-red-950/35 border-red-500/50'
              : 'abhaya-panel'
        }`}
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5 flex flex-col items-center justify-center text-center py-4">
            {countdown !== null ? (
              <>
                <div className="w-44 h-44 rounded-full bg-red-600/20 border-2 border-red-400 flex flex-col items-center justify-center">
                  <span className="text-6xl font-display font-bold text-white tabular-nums">
                    {countdown}
                  </span>
                  <span className="text-xs text-red-200 mt-1">{t('sosSending')}</span>
                </div>
                <button
                  type="button"
                  onClick={onCancelCountdown}
                  className="mt-5 min-h-[44px] px-6 rounded-lg bg-white text-slate-900 text-sm font-semibold hover:bg-slate-100 transition-colors"
                >
                  {t('cancelSos')}
                </button>
              </>
            ) : activeSos ? (
              <>
                <div className="w-44 h-44 rounded-full bg-red-600 border-4 border-red-300/60 flex flex-col items-center justify-center shadow-2xl shadow-red-900/60">
                  <ShieldAlert className="w-10 h-10 text-white mb-1.5" />
                  <span className="text-xl font-display font-bold text-white">SOS</span>
                  <span className="text-[11px] font-mono tabular-nums text-red-100 mt-1">
                    {formatTimestamp(activeSos.createdAtMs, languageMeta.bcp47).split(',')[1]?.trim() || 'Live'}
                  </span>
                </div>
                <p className="text-xs text-red-100 mt-4 max-w-xs leading-relaxed">
                  {t('sosActiveHint')}
                </p>
                <p className="text-[11px] font-mono text-red-200/80 mt-2 break-all max-w-xs">
                  ID: {activeSos.id}
                </p>
                <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-[11px]">
                  <span
                    className={`px-2 py-0.5 rounded border ${
                      sosCloudSyncStatus === 'synced'
                        ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
                        : 'bg-amber-950/50 border-amber-500/40 text-amber-100'
                    }`}
                  >
                    {sosCloudSyncStatus === 'synced'
                      ? 'Cloud log synced'
                      : sosCloudSyncStatus === 'syncing'
                        ? 'Syncing cloud log...'
                        : sosCloudSyncStatus === 'pending_retry'
                          ? 'Local only — retry cloud sync'
                          : 'Saved on this device only'}
                  </span>
                  {sosCloudSyncStatus === 'pending_retry' && onRetrySosSync && (
                    <button
                      type="button"
                      onClick={onRetrySosSync}
                      className="underline underline-offset-2 text-amber-200 hover:text-white"
                    >
                      Retry sync
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onStartSos}
                  className="w-48 h-48 rounded-full bg-red-600 hover:bg-red-500 active:scale-95 transition-all flex flex-col items-center justify-center shadow-2xl shadow-red-950/70 border-4 border-red-400/40 cursor-pointer"
                >
                  <ShieldAlert className="w-11 h-11 text-white mb-2" />
                  <span className="text-2xl font-display font-bold tracking-tight text-white">
                    {t('sosButtonLabel')}
                  </span>
                  <span className="text-xs text-red-100 mt-1">{t('sosTapHint')}</span>
                </button>
                <p className="text-xs text-slate-400 mt-4 max-w-xs leading-relaxed">
                  {countdownSecondsSetting > 0
                    ? t('sosCountdownDesc', { seconds: countdownSecondsSetting })
                    : t('sosInstantDesc')}
                </p>
              </>
            )}
          </div>

          <div className="lg:col-span-7 space-y-5">
            <div>
              <h2 className="text-2xl sm:text-3xl font-semibold text-white">
                {activeSos ? t('sosActiveTitle') : t('sosTitle')}
              </h2>
              <p className="text-sm text-slate-300 mt-2 leading-relaxed max-w-2xl">
                {activeSos ? t('heroActiveSosDescription') : t('heroDescription')}
              </p>
            </div>

            <div>
              <label
                htmlFor="sos-landmark"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                {t('landmarkLabel')}
              </label>
              <input
                id="sos-landmark"
                type="text"
                maxLength={240}
                value={addressNote}
                onChange={(e) => onAddressNoteChange(e.target.value)}
                placeholder={t('landmarkPlaceholder')}
                className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <a
                href="tel:112"
                onClick={() => {
                  const slot3 = slotMap[3];
                  if (slot3 && isEmergencyServiceContact(slot3)) {
                    recordAttempt('slot_3', 'call', 'dialer_opened');
                  }
                }}
                className="min-h-[46px] px-4 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <PhoneCall className="w-4 h-4" />
                <span>{t('call112')}</span>
              </a>

              {trustedPhones.length > 0 ? (
                <a
                  href={toSmsHref(trustedPhones, alertMessage)}
                  onClick={recordBulkSmsInitiated}
                  className="min-h-[46px] px-4 rounded-lg bg-white/10 hover:bg-white/15 text-white text-sm font-medium flex items-center justify-center gap-2 border border-white/10 transition-colors whitespace-nowrap"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>{t('sendSms')}</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={onManageContacts}
                  className="min-h-[46px] px-4 rounded-lg bg-white/8 hover:bg-white/12 text-slate-300 text-sm font-medium flex items-center justify-center gap-2 border border-white/10 transition-colors whitespace-nowrap"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>{t('addSmsContact')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleCopy}
                className="min-h-[46px] px-4 rounded-lg bg-white/10 hover:bg-white/15 text-white text-sm font-medium flex items-center justify-center gap-2 border border-white/10 transition-colors whitespace-nowrap"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? t('copied') : copyFailed ? t('sosCopyBlocked') : t('copyAlert')}</span>
              </button>

              <button
                type="button"
                onClick={handleShare}
                className="min-h-[46px] px-4 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Share2 className="w-4 h-4" />
                <span>{t('sharePin')}</span>
              </button>
            </div>

            <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-300">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-violet-300 shrink-0" />
                {location ? (
                  <span className="font-mono tabular-nums">
                    {isLastKnownLocation ? t('sosLastKnownPrefix') : ''}
                    {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)} · ±{location.accuracy}m
                    {isLastKnownLocation ? ` (${formatTimestamp(location.timestamp, languageMeta.bcp47)})` : ''}
                  </span>
                ) : (
                  <span>
                    {locationStatus === 'locating' ? t('locating') : t('notShared')}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={onLocateNow}
                  className="text-violet-300 hover:text-violet-200 font-medium whitespace-nowrap"
                >
                  {t('refreshGps')}
                </button>
                {mapsUrl && (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-slate-200 hover:text-white whitespace-nowrap"
                  >
                    <span>Google Maps</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>

            {(!isOnline || locationError || locationStatus === 'denied' || locationStatus === 'unavailable') && (
              <div
                role="alert"
                className="rounded-lg bg-amber-950/40 border border-amber-500/40 px-3.5 py-2.5 text-xs text-amber-100 leading-relaxed space-y-1"
              >
                {!isOnline && <p>{t('sosOfflineNotice')}</p>}
                {(locationError || locationStatus === 'denied' || locationStatus === 'unavailable') && (
                  <p>{locationError || t('sosGpsUnavailableNotice')}</p>
                )}
              </div>
            )}

            <p className="text-[11px] text-slate-400 leading-relaxed">
              {t('sosDisclaimerText')}
            </p>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              {t('sosPlatformNote')}
            </p>

            {activeSos && (
              <div className="pt-4 border-t border-red-400/30 space-y-3">
                <label className="block text-xs font-medium text-red-100">
                  {t('sosResolutionNoteLabel')}
                </label>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    maxLength={300}
                    value={resolutionNote}
                    onChange={(e) => setResolutionNote(e.target.value)}
                    placeholder={t('sosResolutionPlaceholder')}
                    className="flex-1 h-11 px-3.5 rounded-lg bg-[#0B1120]/90 border border-white/15 text-sm text-white placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onResolveSos('resolved', resolutionNote || 'Marked safe by user');
                      setResolutionNote('');
                    }}
                    className="min-h-[44px] px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold whitespace-nowrap transition-colors"
                  >
                    {t('iAmSafe')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onResolveSos('false_alarm', resolutionNote || 'False alarm');
                      setResolutionNote('');
                    }}
                    className="min-h-[44px] px-4 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 text-sm font-medium whitespace-nowrap transition-colors"
                  >
                    {t('falseAlarm')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Primary Emergency Contacts (All 3 Slots + Honest Status) */}
      <section aria-label={t('sosPrimaryContactsHeading')} className="abhaya-surface rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <h3 className="text-lg font-semibold text-white">
              {t('sosPrimaryContactsHeading')}
            </h3>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed max-w-2xl">
              {t('sosPrimaryContactsDesc')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs shrink-0">
            <span className="font-mono tabular-nums text-slate-300">
              {configuredCount > 0
                ? t('sosInitiatedSummary', {
                    initiated: initiatedCount,
                    configured: configuredCount,
                    confirmed: confirmedCount,
                  })
                : t('sosZeroConfigured')}
            </span>
            {onManageContacts && (
              <button
                type="button"
                onClick={onManageContacts}
                className="text-violet-300 hover:text-violet-200 font-medium underline underline-offset-4 whitespace-nowrap"
              >
                {t('sosManageContacts')}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
          {PRIMARY_SLOT_CONFIG.map((meta) => {
            const contact = slotMap[meta.slot];
            const slotKey = `slot_${meta.slot}`;
            const attempt = contactAttempts[slotKey];
            const isEmergency = isEmergencyServiceContact(contact);
            const isConfirmed = attempt?.status === 'user_confirmed';
            const isInitiated = Boolean(attempt && attempt.status !== 'not_initiated');
            const typeLabel = contact ? getContactTypeLabel(getEffectiveContactType(contact)) : '';

            return (
              <div
                key={meta.slot}
                className={`rounded-xl border p-4 flex flex-col justify-between gap-4 ${
                  contact && isEmergency
                    ? 'bg-red-950/25 border-red-500/45'
                    : contact
                      ? 'bg-[#0F182D] border-white/12'
                      : 'bg-[#0B1120]/60 border-dashed border-white/15'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {getSlotTitle(meta.slot)}
                    </span>
                    {contact ? (
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-medium shrink-0 inline-flex items-center gap-1 ${
                          isEmergency
                            ? 'bg-red-600/25 text-red-200 border border-red-500/40'
                            : 'bg-violet-500/15 text-violet-200 border border-violet-400/30'
                        }`}
                      >
                        {isEmergency ? (
                          <ShieldAlert className="w-3 h-3" />
                        ) : (
                          <Users className="w-3 h-3" />
                        )}
                        <span>{isEmergency ? t('sosOfficialService') : typeLabel}</span>
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-500">{t('sosNotSet')}</span>
                    )}
                  </div>

                  {contact ? (
                    <>
                      <p className="text-base font-semibold text-white leading-snug">
                        {contact.name}
                      </p>
                      <p
                        className={`text-sm font-mono tabular-nums ${
                          isEmergency ? 'text-red-200' : 'text-slate-300'
                        }`}
                      >
                        {contact.phone}
                      </p>
                      <p className="text-xs text-slate-400">
                        {isEmergency ? t('sosEmergencySlotDesc') : contact.relationship}
                      </p>

                      {/* Honest Delivery / Initiation Status */}
                      <div
                        className={`mt-2 rounded-lg px-2.5 py-2 text-[11px] border flex items-start gap-2 ${
                          isConfirmed
                            ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                            : isInitiated
                              ? 'bg-amber-950/35 border-amber-500/35 text-amber-100'
                              : 'bg-white/[0.03] border-white/8 text-slate-400'
                        }`}
                      >
                        {isConfirmed ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        ) : (
                          <CircleDashed className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        )}
                        <span className="leading-snug">{formatAttemptStatus(attempt)}</span>
                      </div>
                    </>
                  ) : (
                    <div className="py-3 space-y-2">
                      <p className="text-xs text-slate-400 leading-relaxed">
                        {meta.slot === 3 ? t('sosEmptySlot3Desc') : t('sosEmptySlotDesc')}
                      </p>
                      {onManageContacts && (
                        <button
                          type="button"
                          onClick={onManageContacts}
                          className="text-xs text-violet-300 hover:text-violet-200 underline underline-offset-4 font-medium"
                        >
                          {t('sosConfigureSlot', { slot: meta.slot })}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {contact && (
                  <div className="space-y-2 pt-2 border-t border-white/8">
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={toTelHref(contact.phone)}
                        onClick={() => recordAttempt(slotKey, 'call', 'dialer_opened')}
                        className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                          isEmergency
                            ? 'bg-red-600 hover:bg-red-500 text-white'
                            : 'bg-white/10 hover:bg-white/15 text-white'
                        }`}
                      >
                        {isEmergency ? (
                          <PhoneCall className="w-3.5 h-3.5" />
                        ) : (
                          <Phone className="w-3.5 h-3.5" />
                        )}
                        <span>{isEmergency ? t('call112') : t('sosCall')}</span>
                      </a>

                      {!isEmergency && (
                        <>
                          <a
                            href={toSmsHref([contact.phone], alertMessage)}
                            onClick={() => recordAttempt(slotKey, 'sms', 'sms_draft_opened')}
                            className="min-h-[38px] px-3 rounded-lg bg-white/8 hover:bg-white/14 text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>SMS</span>
                          </a>
                          <a
                            href={toWhatsAppHref(contact.phone, alertMessage)}
                            target="_blank"
                            rel="noreferrer"
                            onClick={() => recordAttempt(slotKey, 'whatsapp', 'whatsapp_opened')}
                            className="min-h-[38px] px-3 rounded-lg bg-white/8 hover:bg-white/14 text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                          >
                            <span>WhatsApp</span>
                          </a>
                        </>
                      )}
                    </div>

                    {isInitiated && !isConfirmed && (
                      <button
                        type="button"
                        onClick={() =>
                          recordAttempt(slotKey, attempt?.channel ?? 'call', 'user_confirmed')
                        }
                        className="text-[11px] text-emerald-300 hover:text-emerald-200 underline underline-offset-4"
                      >
                        {isEmergency ? t('sosConfirmCalled112') : t('sosConfirmSentSpoke')}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="abhaya-surface rounded-2xl p-6 flex flex-col justify-between gap-5">
          <div>
            <h3 className="text-lg font-semibold text-white">{t('deterrentTitle')}</h3>
            <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">{t('deterrentDesc')}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onToggleSiren}
              className={`min-h-[44px] px-5 rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors ${
                sirenActive
                  ? 'bg-red-600 hover:bg-red-500 text-white'
                  : 'bg-white/10 hover:bg-white/15 text-white border border-white/10'
              }`}
            >
              {sirenActive ? <VolumeX className="w-4 h-4" /> : <Siren className="w-4 h-4" />}
              <span>{sirenActive ? t('stopSiren') : t('soundSiren')}</span>
            </button>
            <button
              type="button"
              onClick={onToggleStrobe}
              className={`min-h-[44px] px-5 rounded-lg text-sm font-medium transition-colors border ${
                strobeActive
                  ? 'bg-white text-slate-900 border-white'
                  : 'bg-transparent hover:bg-white/5 text-slate-200 border-white/15'
              }`}
            >
              {strobeActive ? t('stopStrobe') : t('screenStrobe')}
            </button>
          </div>
        </div>

        <div className="abhaya-surface rounded-2xl p-6 space-y-4">
          <div>
            <h3 className="text-lg font-semibold text-white">{t('fakeCallTitle')}</h3>
            <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">{t('fakeCallDesc')}</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              aria-label="Choose simulated caller"
              value={selectedPreset.id}
              onChange={(e) => {
                const found = FAKE_CALL_PRESETS.find((p) => p.id === e.target.value);
                if (found) setSelectedPreset(found);
              }}
              className="h-11 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white"
            >
              {FAKE_CALL_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name} — {preset.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Fake call delay"
              value={fakeCallDelay}
              onChange={(e) => setFakeCallDelay(Number(e.target.value))}
              className="h-11 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white"
            >
              <option value={0}>{t('ringImmediately')}</option>
              <option value={10}>{t('delay10s')}</option>
              <option value={30}>{t('delay30s')}</option>
            </select>
          </div>
          {fakeCallDelayLeft !== null ? (
            <div className="flex items-center justify-between pt-1">
              <span className="text-sm font-mono tabular-nums text-violet-300">
                {t('ringingIn', { seconds: fakeCallDelayLeft })}
              </span>
              <button
                type="button"
                onClick={onCancelFakeCall}
                className="min-h-[40px] px-4 rounded-lg bg-white/10 hover:bg-white/15 text-sm text-white"
              >
                {t('cancel')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onScheduleFakeCall(selectedPreset, fakeCallDelay)}
              className="min-h-[44px] px-5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors"
            >
              <Phone className="w-4 h-4" />
              <span>{t('startFakeCall')}</span>
            </button>
          )}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h3 className="text-xl font-semibold text-white">{t('helplinesTitle')}</h3>
            <p className="text-sm text-slate-400 mt-1">{t('helplinesDesc')}</p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#111A2E] border border-white/10 overflow-x-auto">
            {(
              [
                ['all', t('all')],
                ['national', t('filterNational')],
                ['women', t('filterWomen')],
                ['medical', t('filterMedical')],
                ['support', t('filterSupport')],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setHelplineFilter(key)}
                className={`min-h-[36px] px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  helplineFilter === key
                    ? 'bg-[#1C2742] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 divide-y md:divide-y-0 divide-white/8">
          {filteredHelplines.map((line) => (
            <div
              key={line.id}
              className="py-4 border-b border-white/8 flex items-center justify-between gap-4"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">{line.name}</p>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{line.description}</p>
                <p className="text-xs text-slate-500 mt-1">{line.availability}</p>
              </div>
              <a
                href={toTelHref(line.number)}
                className="min-h-[44px] px-4 rounded-lg bg-white/8 hover:bg-red-600 text-white font-mono tabular-nums text-sm font-semibold inline-flex items-center gap-2 shrink-0 transition-colors border border-white/10 hover:border-red-500"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>{line.number}</span>
              </a>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
