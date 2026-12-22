import {
  Check,
  Copy,
  ExternalLink,
  MapPin,
  MessageSquare,
  Phone,
  PhoneCall,
  Share2,
  ShieldAlert,
  Siren,
  VolumeX,
} from 'lucide-react';
import { useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { FAKE_CALL_PRESETS, INDIA_HELPLINES } from '../data/indiaData';
import type { EmergencyContact, GeoLocationData, SosAlertRecord } from '../types/safety';
import {
  formatMapsUrl,
  formatTimestamp,
  toSmsHref,
  toTelHref,
  toWhatsAppHref,
} from '../utils/validation';

interface SosModuleProps {
  activeSos: SosAlertRecord | null;
  countdown: number | null;
  countdownSecondsSetting: number;
  sirenActive: boolean;
  strobeActive: boolean;
  location: GeoLocationData | null;
  isLastKnownLocation?: boolean;
  locationStatus: string;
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
}: SosModuleProps) {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [resolutionNote, setResolutionNote] = useState('');
  const [selectedPreset, setSelectedPreset] = useState<(typeof FAKE_CALL_PRESETS)[number]>(
    FAKE_CALL_PRESETS[0]
  );
  const [fakeCallDelay, setFakeCallDelay] = useState(0);
  const [helplineFilter, setHelplineFilter] = useState<'all' | 'national' | 'women' | 'medical' | 'support'>('all');

  const primaryContacts = contacts.filter((c) => c.isPrimary);
  const targetContacts = primaryContacts.length > 0 ? primaryContacts : contacts;
  const phones = targetContacts.map((c) => c.phone);
  const mapsUrl = location ? formatMapsUrl(location.latitude, location.longitude) : '';

  const filteredHelplines =
    helplineFilter === 'all'
      ? INDIA_HELPLINES
      : INDIA_HELPLINES.filter((h) => h.category === helplineFilter);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(alertMessage);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback ignored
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
                    {formatTimestamp(activeSos.createdAtMs).split(',')[1]?.trim() || 'Live'}
                  </span>
                </div>
                <p className="text-xs text-red-100 mt-4 max-w-xs leading-relaxed">
                  Share your alert message with trusted contacts or call 112 immediately.
                </p>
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
                    ? `Starts a ${countdownSecondsSetting}-second cancellable countdown before activating your alert.`
                    : 'Activates emergency alert immediately without countdown.'}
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
                className="min-h-[46px] px-4 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <PhoneCall className="w-4 h-4" />
                <span>{t('call112')}</span>
              </a>

              <a
                href={toSmsHref(phones, alertMessage)}
                className="min-h-[46px] px-4 rounded-lg bg-white/10 hover:bg-white/15 text-white text-sm font-medium flex items-center justify-center gap-2 border border-white/10 transition-colors whitespace-nowrap"
              >
                <MessageSquare className="w-4 h-4" />
                <span>{t('sendSms')}</span>
              </a>

              <button
                type="button"
                onClick={handleCopy}
                className="min-h-[46px] px-4 rounded-lg bg-white/10 hover:bg-white/15 text-white text-sm font-medium flex items-center justify-center gap-2 border border-white/10 transition-colors whitespace-nowrap"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? t('copied') : t('copyAlert')}</span>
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
                    {isLastKnownLocation ? 'Last known · ' : ''}
                    {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)} · ±{location.accuracy}m
                    {isLastKnownLocation ? ` (${formatTimestamp(location.timestamp)})` : ''}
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

            {targetContacts.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span>WhatsApp:</span>
                {targetContacts.slice(0, 3).map((contact) => (
                  <a
                    key={contact.id}
                    href={toWhatsAppHref(contact.phone, alertMessage)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-slate-200 hover:text-white underline underline-offset-4"
                  >
                    {contact.name}
                  </a>
                ))}
              </div>
            )}

            {activeSos && (
              <div className="pt-4 border-t border-red-400/30 space-y-3">
                <label className="block text-xs font-medium text-red-100">
                  Resolution note (optional)
                </label>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    maxLength={300}
                    value={resolutionNote}
                    onChange={(e) => setResolutionNote(e.target.value)}
                    placeholder="e.g., Reached home safely / with family"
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
              <option value={0}>Ring immediately</option>
              <option value={10}>Delay 10 seconds</option>
              <option value={30}>Delay 30 seconds</option>
            </select>
          </div>
          {fakeCallDelayLeft !== null ? (
            <div className="flex items-center justify-between pt-1">
              <span className="text-sm font-mono tabular-nums text-violet-300">
                Ringing in {fakeCallDelayLeft}s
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
                ['national', 'National'],
                ['women', 'Women'],
                ['medical', 'Medical'],
                ['support', 'Support'],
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
