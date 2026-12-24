import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Flag,
  MessageSquare,
  Navigation,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  StopCircle,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import type {
  EmergencyContact,
  GeoLocationData,
  LocationShareRecord,
} from '../types/safety';
import { isEmergencyServiceContact } from '../utils/contactSlots';
import {
  formatMapsUrl,
  formatTimestamp,
  toSmsHref,
  toWhatsAppHref,
} from '../utils/validation';
import { LiveSafetyMap } from './LiveSafetyMap';
import { resilientFetch } from '../utils/network';
import { POOR_ACCURACY_THRESHOLD_METERS } from '../utils/locationHelpers';

interface LocationViewProps {
  location: GeoLocationData | null;
  lastKnownLocation: GeoLocationData | null;
  status: string;
  errorMessage: string;
  isWatching: boolean;
  contacts: EmergencyContact[];
  activeShare: LocationShareRecord | null;
  locationShares: LocationShareRecord[];
  onRequestOnce: () => Promise<GeoLocationData | null>;
  onStartWatching: () => void;
  onStopWatching: () => void;
  onClearLastKnown?: () => void;
  onStartShare: (input: {
    label: string;
    coords: GeoLocationData;
    destinationName: string;
    destinationLat?: number;
    destinationLng?: number;
    sharedWithSummary: string;
    reminderMinutes: number;
  }) => Promise<void>;
  onEndShare: (shareId: string, status: 'stopped' | 'completed') => Promise<void>;
  onDeleteShare: (shareId: string) => Promise<void>;
  onClearShareHistory: () => Promise<void>;
}

export function LocationView({
  location,
  lastKnownLocation,
  status,
  errorMessage,
  isWatching,
  contacts,
  activeShare,
  locationShares,
  onRequestOnce,
  onStartWatching,
  onStopWatching,
  onClearLastKnown,
  onStartShare,
  onEndShare,
  onDeleteShare,
  onClearShareHistory,
}: LocationViewProps) {
  const { languageMeta, t } = useLanguage();
  const [copied, setCopied] = useState(false);
  const trustedContacts = useMemo(
    () => contacts.filter((c) => !isEmergencyServiceContact(c)),
    [contacts]
  );

  const [selectedContactIds, setSelectedContactIds] = useState<string[]>(() =>
    trustedContacts.filter((c) => c.isPrimary).map((c) => c.id)
  );
  const userToggledContactsRef = useRef(false);

  useEffect(() => {
    if (userToggledContactsRef.current || trustedContacts.length === 0) return;
    setSelectedContactIds((prev) => {
      if (prev.length > 0) return prev;
      return trustedContacts.filter((c) => c.isPrimary).map((c) => c.id);
    });
  }, [trustedContacts]);
  const [destinationQuery, setDestinationQuery] = useState('');
  const [destination, setDestination] = useState<{
    name: string;
    lat: number;
    lng: number;
  } | null>(null);
  const [searchingDest, setSearchingDest] = useState(false);
  const [destError, setDestError] = useState('');
  const [reminderMinutes, setReminderMinutes] = useState(15);
  const [startingShare, setStartingShare] = useState(false);
  const [trackingConsent, setTrackingConsent] = useState(false);

  const effectiveCoords = location ?? lastKnownLocation;
  const activeDestination = activeShare?.destinationLat && activeShare?.destinationLng
    ? {
        name: activeShare.destinationName,
        lat: activeShare.destinationLat,
        lng: activeShare.destinationLng,
      }
    : destination;

  const mapsUrl = effectiveCoords
    ? formatMapsUrl(effectiveCoords.latitude, effectiveCoords.longitude)
    : '';
  const osmUrl = effectiveCoords
    ? `https://www.openstreetmap.org/?mlat=${effectiveCoords.latitude.toFixed(6)}&mlon=${effectiveCoords.longitude.toFixed(6)}#map=16/${effectiveCoords.latitude.toFixed(6)}/${effectiveCoords.longitude.toFixed(6)}`
    : '';

  const selectedContacts = useMemo(() => {
    const picked = trustedContacts.filter((c) => selectedContactIds.includes(c.id));
    if (picked.length > 0) return picked;
    const primary = trustedContacts.filter((c) => c.isPrimary);
    return primary.length > 0 ? primary : trustedContacts;
  }, [trustedContacts, selectedContactIds]);

  const targetPhones = selectedContacts.map((c) => c.phone);

  const shareMessage = useMemo(() => {
    if (!effectiveCoords) return 'I am checking in via ABHAYA 2.0.';
    const parts = [
      `ABHAYA 2.0 Live Location (${activeShare ? 'Journey Active' : 'Current Pin'}):`,
      `Maps: ${mapsUrl}`,
      `OpenStreetMap: ${osmUrl}`,
      `Accuracy: ±${effectiveCoords.accuracy}m · Updated: ${formatTimestamp(effectiveCoords.timestamp, languageMeta.bcp47)}`,
    ];
    if (activeDestination?.name) {
      parts.push(`Destination: ${activeDestination.name}`);
    }
    return parts.join('\n');
  }, [activeDestination, activeShare, effectiveCoords, languageMeta.bcp47, mapsUrl, osmUrl]);

  const arrivedSafeMessage = `ABHAYA 2.0: I have arrived safely${activeShare?.destinationName ? ` at ${activeShare.destinationName}` : ''}. Location sharing has now ended. (${formatTimestamp(Date.now(), languageMeta.bcp47)})`;

  const toggleContact = (id: string) => {
    userToggledContactsRef.current = true;
    setSelectedContactIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSearchDestination = async () => {
    const q = destinationQuery.trim();
    if (!q) return;
    setDestError('');
    setSearchingDest(true);
    try {
      const response = await resilientFetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(q)}`,
        { timeoutMs: 8000, retries: 1, retryDelayMs: 400 }
      );
      if (!response.ok) throw new Error('Search unavailable');
      const results = (await response.json()) as { lat: string; lon: string; display_name: string }[];
      if (!results || results.length === 0) {
        setDestError('No matching place found in India. You can tap directly on the map to drop a destination pin.');
        return;
      }
      setDestination({
        name: results[0].display_name.split(',').slice(0, 3).join(', '),
        lat: Number(results[0].lat),
        lng: Number(results[0].lon),
      });
    } catch {
      setDestError('Place search is temporarily unavailable or timed out. Tap directly on the map to drop a destination pin.');
    } finally {
      setSearchingDest(false);
    }
  };

  const handleStartLiveShare = async () => {
    setDestError('');
    if (!trackingConsent) {
      setDestError('Please confirm your consent below before starting live GPS tracking and sharing.');
      return;
    }
    setStartingShare(true);
    try {
      const fresh = (await onRequestOnce()) ?? effectiveCoords;
      if (!fresh) {
        setDestError('Please allow location permission so your coordinates can be captured.');
        return;
      }
      onStartWatching();
      const summary = selectedContacts.map((c) => c.name).join(', ') || 'Personal session';
      await onStartShare({
        label: destination?.name
          ? `Journey to ${destination.name}`
          : 'Live location session',
        coords: fresh,
        destinationName: destination?.name || destinationQuery.trim(),
        destinationLat: destination?.lat,
        destinationLng: destination?.lng,
        sharedWithSummary: summary,
        reminderMinutes,
      });
    } finally {
      setStartingShare(false);
    }
  };

  const handleCopy = async () => {
    if (!effectiveCoords) return;
    try {
      await navigator.clipboard.writeText(shareMessage);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore
    }
  };

  const handleNativeShare = async () => {
    if (!effectiveCoords) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'ABHAYA 2.0 Live Location',
          text: shareMessage,
          url: mapsUrl,
        });
      } catch {
        // cancelled
      }
    } else {
      await handleCopy();
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-white">{t('locationTitle')}</h1>
          <p className="text-sm text-slate-400 mt-1.5 max-w-2xl leading-relaxed">
            {t('locationSubtitle')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void onRequestOnce()}
            className="min-h-[44px] px-4 rounded-lg bg-white/10 hover:bg-white/15 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${status === 'locating' ? 'animate-spin' : ''}`} />
            <span>{status === 'locating' ? t('locating') : t('refreshGps')}</span>
          </button>
          {activeShare ? (
            <button
              type="button"
              onClick={() => {
                onStopWatching();
                setTrackingConsent(false);
                void onEndShare(activeShare.id, 'stopped');
              }}
              className="min-h-[44px] px-5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <StopCircle className="w-4 h-4" />
              <span>{t('stopSharing')}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={startingShare || !trackingConsent}
              onClick={() => void handleStartLiveShare()}
              className="min-h-[44px] px-5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Navigation className="w-4 h-4" />
              <span>{startingShare ? t('locating') : t('startSharing')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Explicit Status Banner */}
      <div
        className={`rounded-xl px-4 py-3 border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm ${
          activeShare
            ? 'bg-red-950/45 border-red-500/50 text-red-100'
            : 'bg-[#111A2E] border-white/10 text-slate-300'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <ShieldCheck className={`w-4 h-4 shrink-0 ${activeShare ? 'text-red-300' : 'text-emerald-400'}`} />
          <span>
            {activeShare ? t('sharingActiveBanner') : t('sharingStoppedBanner')}
            {!location && lastKnownLocation && ` · ${t('lastKnownLocation')} shown`}
          </span>
        </div>
        {isWatching && (
          <span className="text-xs font-mono tabular-nums text-red-200 whitespace-nowrap">
            {t('gpsWatchActive')}
          </span>
        )}
      </div>

      {(errorMessage || destError) && (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/40 bg-amber-950/35 px-4 py-3 text-sm text-amber-200"
        >
          {errorMessage || destError}
        </div>
      )}

      {effectiveCoords && effectiveCoords.accuracy > POOR_ACCURACY_THRESHOLD_METERS && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/35 bg-amber-950/25 px-4 py-2.5 text-xs text-amber-100"
        >
          GPS accuracy is low (±{effectiveCoords.accuracy}m). Move toward an open sky or add a landmark note before sharing your pin.
        </div>
      )}

      {!activeShare && (
        <label className="rounded-xl border border-white/12 bg-[#111A2E] px-4 py-3 flex items-start gap-3 cursor-pointer text-xs text-slate-200 leading-relaxed">
          <input
            type="checkbox"
            checked={trackingConsent}
            onChange={(e) => {
              setTrackingConsent(e.target.checked);
              if (!e.target.checked && isWatching) {
                onStopWatching();
              }
            }}
            className="w-4 h-4 mt-0.5 accent-violet-500 shrink-0"
          />
          <span>
            I explicitly consent to live browser GPS tracking for this journey. Tracking stops immediately when I stop sharing or withdraw consent.
            {lastKnownLocation && onClearLastKnown && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  onStopWatching();
                  setTrackingConsent(false);
                  onClearLastKnown();
                }}
                className="ms-2 text-red-300 hover:text-red-200 underline underline-offset-2"
              >
                Clear saved location
              </button>
            )}
          </span>
        </label>
      )}

      {/* Map + Journey Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 flex flex-col min-h-[420px]">
          <LiveSafetyMap
            currentLocation={location}
            lastKnownLocation={lastKnownLocation}
            destination={activeDestination}
            isSharing={Boolean(activeShare)}
            onSelectDestination={
              activeShare
                ? undefined
                : (lat, lng) => {
                    setDestination({
                      name: destinationQuery.trim() || `Pinned destination (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
                      lat,
                      lng,
                    });
                  }
            }
          />
        </div>

        <div className="lg:col-span-4 abhaya-panel rounded-2xl p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-white">
              {activeShare ? t('activeJourneyDetails') : t('setDestinationContacts')}
            </h2>

            {!activeShare && (
              <>
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-300">
                    {t('destinationLabel')}
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={140}
                      value={destinationQuery}
                      onChange={(e) => setDestinationQuery(e.target.value)}
                      placeholder={t('destinationPlaceholder')}
                      className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-xs text-white placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      disabled={searchingDest}
                      onClick={() => void handleSearchDestination()}
                      aria-label={t('searchDestination')}
                      className="min-h-[40px] min-w-[40px] rounded-lg bg-white/10 hover:bg-white/15 text-white flex items-center justify-center shrink-0"
                    >
                      <Search className="w-4 h-4" />
                    </button>
                  </div>
                  {destination && (
                    <div className="flex items-center justify-between gap-2 text-xs text-emerald-300 pt-1">
                      <span className="truncate flex items-center gap-1.5">
                        <Flag className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{destination.name}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setDestination(null)}
                        className="text-slate-400 hover:text-white shrink-0"
                      >
                        {t('clear')}
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {t('reminderLabel')}
                  </label>
                  <select
                    value={reminderMinutes}
                    onChange={(e) => setReminderMinutes(Number(e.target.value))}
                    className="w-full h-10 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-xs text-white"
                  >
                    <option value={0}>{t('reminderNone')}</option>
                    <option value={5}>{t('reminderMins', { minutes: 5 })}</option>
                    <option value={10}>{t('reminderMins', { minutes: 10 })}</option>
                    <option value={15}>{t('reminderMins', { minutes: 15 })}</option>
                    <option value={30}>{t('reminderMins', { minutes: 30 })}</option>
                  </select>
                </div>

                {trustedContacts.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-slate-300">
                      {t('selectContactsToShare')}
                    </p>
                    <div className="max-h-28 overflow-y-auto space-y-1 pe-1">
                      {trustedContacts.map((c) => (
                        <label
                          key={c.id}
                          className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer py-1"
                        >
                          <input
                            type="checkbox"
                            checked={selectedContactIds.includes(c.id)}
                            onChange={() => toggleContact(c.id)}
                            className="w-3.5 h-3.5 accent-violet-500"
                          />
                          <span className="truncate">
                            {c.name} · {c.relationship}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            <dl className="divide-y divide-white/8 text-xs pt-2 border-t border-white/10">
              <div className="py-2 flex justify-between gap-3">
                <dt className="text-slate-400">{t('coordinatesLabel')}</dt>
                <dd className="font-mono tabular-nums text-white text-end">
                  {effectiveCoords
                    ? `${effectiveCoords.latitude.toFixed(5)}, ${effectiveCoords.longitude.toFixed(5)}`
                    : '—'}
                </dd>
              </div>
              <div className="py-2 flex justify-between gap-3">
                <dt className="text-slate-400">{t('accuracyLabel')}</dt>
                <dd className="font-mono tabular-nums text-white">
                  {effectiveCoords ? `±${effectiveCoords.accuracy} m` : '—'}
                </dd>
              </div>
              <div className="py-2 flex justify-between gap-3">
                <dt className="text-slate-400">{t('lastUpdatedLabel')}</dt>
                <dd className="text-slate-200 text-end">
                  {effectiveCoords ? formatTimestamp(effectiveCoords.timestamp, languageMeta.bcp47) : '—'}
                </dd>
              </div>
              {activeShare && (
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-slate-400">{t('sharedWithLabel')}</dt>
                  <dd className="text-slate-200 text-end truncate">
                    {activeShare.sharedWithSummary || 'Personal'}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          <div className="space-y-2">
            {activeShare && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onStopWatching();
                    void onEndShare(activeShare.id, 'completed');
                  }}
                  className="w-full min-h-[42px] rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{t('completeJourney')}</span>
                </button>
                <a
                  href={toSmsHref(targetPhones, arrivedSafeMessage)}
                  className="w-full min-h-[40px] rounded-lg bg-emerald-950/50 border border-emerald-500/40 hover:bg-emerald-900/40 text-emerald-200 text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>{t('arrivedSafe')} (SMS)</span>
                </a>
              </>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!effectiveCoords}
                onClick={handleNativeShare}
                className="min-h-[42px] rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>{t('share')}</span>
              </button>
              <button
                type="button"
                disabled={!effectiveCoords}
                onClick={handleCopy}
                className="min-h-[42px] rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-40 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? t('copied') : t('copyLink')}</span>
              </button>
            </div>

            {effectiveCoords && (
              <div className="flex items-center justify-between pt-1 text-[11px]">
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-violet-300 hover:text-violet-200"
                >
                  <span>{t('openGoogleMaps')}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                {selectedContacts[0] && (
                  <a
                    href={toWhatsAppHref(selectedContacts[0].phone, shareMessage)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-slate-300 hover:text-white underline underline-offset-4"
                  >
                    WhatsApp {selectedContacts[0].name.split(' ')[0]}
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Honest Privacy & Browser Limitation Notice */}
      <section className="abhaya-surface rounded-xl p-5 space-y-1.5">
        <h3 className="text-sm font-semibold text-white">{t('privacyNoticeTitle')}</h3>
        <p className="text-xs text-slate-400 leading-relaxed">{t('privacyNoticeText')}</p>
      </section>

      {/* Location Sharing History with Retention Controls */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-3">
          <h2 className="text-lg font-semibold text-white">
            {t('locationHistoryTitle')} ({locationShares.length})
          </h2>
          {locationShares.length > 0 && (
            <button
              type="button"
              onClick={() => void onClearShareHistory()}
              className="text-xs text-red-300 hover:text-red-200 inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('clearHistory')}</span>
            </button>
          )}
        </div>

        {locationShares.length === 0 ? (
          <p className="text-sm text-slate-400 py-4">
            {t('locationNoHistory')}
          </p>
        ) : (
          <div className="divide-y divide-white/8 border-b border-white/8">
            {locationShares.map((share) => (
              <div
                key={share.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">
                    {share.label} · <span className="capitalize text-slate-300">{share.status}</span>
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                    {share.latitude.toFixed(5)}, {share.longitude.toFixed(5)} · ±{share.accuracy}m ·{' '}
                    {formatTimestamp(share.createdAtMs, languageMeta.bcp47)}
                  </p>
                  {share.sharedWithSummary && (
                    <p className="text-xs text-slate-500 mt-0.5">
                      {t('sharedWithLabel')}: {share.sharedWithSummary}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <a
                    href={formatMapsUrl(share.latitude, share.longitude)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-violet-300 hover:text-violet-200 inline-flex items-center gap-1"
                  >
                    <span>{t('viewMap')}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => void onDeleteShare(share.id)}
                    aria-label={t('remove')}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-300"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
