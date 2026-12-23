import {
  CheckSquare,
  Clock,
  MessageSquare,
  ShieldAlert,
  Square,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import eveningWalkImg from '../assets/images/haven_evening_walk_1797961084439.jpg';
import { useLanguage } from '../context/LanguageContext';
import { CHECKLIST_ITEMS } from '../data/indiaData';
import type { EmergencyContact, SafetyCheckinRecord, TransportMode } from '../types/safety';
import { isEmergencyServiceContact } from '../utils/contactSlots';
import {
  FIELD_LIMITS,
  formatDuration,
  formatFirestoreErrorForUser,
  toSmsHref,
} from '../utils/validation';

interface CheckinViewProps {
  activeCheckin: SafetyCheckinRecord | null;
  secondsLeft: number;
  defaultDurationMinutes: number;
  contacts: EmergencyContact[];
  checkedItems: string[];
  onToggleChecklist: (id: string) => void;
  onStartCheckin: (input: {
    destination: string;
    transportMode: TransportMode;
    durationMinutes: number;
    buddyContactName: string;
    buddyContactPhone: string;
    notes: string;
  }) => Promise<void>;
  onExtendCheckin: (extraMinutes: number) => Promise<void>;
  onFinalizeCheckin: (status: 'safe' | 'escalated' | 'cancelled', note: string) => Promise<void>;
  onEscalateToSos: () => void;
}

export function CheckinView({
  activeCheckin,
  secondsLeft,
  defaultDurationMinutes,
  contacts,
  checkedItems,
  onToggleChecklist,
  onStartCheckin,
  onExtendCheckin,
  onFinalizeCheckin,
  onEscalateToSos,
}: CheckinViewProps) {
  const { t } = useLanguage();
  const [destination, setDestination] = useState('');
  const [transportMode, setTransportMode] = useState<TransportMode>('cab');
  const [durationMinutes, setDurationMinutes] = useState(defaultDurationMinutes || 30);
  const buddyOptions = contacts.filter((c) => !isEmergencyServiceContact(c));
  const [selectedContactId, setSelectedContactId] = useState<string>(buddyOptions[0]?.id ?? '');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (destination.trim().length < 2) {
      setError(t('checkinErrDestination'));
      return;
    }
    const buddy = buddyOptions.find((c) => c.id === selectedContactId);
    setSubmitting(true);
    try {
      await onStartCheckin({
        destination: destination.trim(),
        transportMode,
        durationMinutes,
        buddyContactName: buddy?.name ?? '',
        buddyContactPhone: buddy?.phone ?? '',
        notes: notes.trim(),
      });
      setDestination('');
      setNotes('');
    } catch (err) {
      setError(formatFirestoreErrorForUser(err, 'Could not start check-in timer.'));
    } finally {
      setSubmitting(false);
    }
  };

  const totalSeconds = activeCheckin ? activeCheckin.durationMinutes * 60 : 1;
  const progress = activeCheckin
    ? Math.max(0, Math.min(1, secondsLeft / Math.max(1, totalSeconds)))
    : 0;
  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);
  const isOverdue = Boolean(activeCheckin && secondsLeft <= 0);

  const overdueMessage = activeCheckin
    ? `ABHAYA Check-in Overdue: I scheduled a check-in to "${activeCheckin.destination}" (${activeCheckin.transportMode}) and did not confirm safe arrival on time. Please call or check on me.`
    : '';

  return (
    <div className="space-y-8">
      <div className="border-b border-white/10 pb-5">
        <h1 className="text-2xl sm:text-3xl font-semibold text-white">{t('checkinTitle')}</h1>
        <p className="text-sm text-slate-400 mt-1.5 max-w-2xl">
          {t('checkinSubtitle')}
        </p>
      </div>

      {activeCheckin ? (
        <section
          className={`rounded-2xl p-6 sm:p-10 border grid grid-cols-1 lg:grid-cols-12 gap-8 items-center ${
            isOverdue
              ? 'bg-red-950/50 border-red-500/60'
              : 'abhaya-panel'
          }`}
        >
          <div className="lg:col-span-5 flex flex-col items-center justify-center">
            <div className="relative w-52 h-52 flex items-center justify-center">
              <svg className="w-52 h-52 -rotate-90" viewBox="0 0 200 200" aria-hidden="true">
                <circle
                  cx="100"
                  cy="100"
                  r={radius}
                  stroke="rgba(148,163,184,0.18)"
                  strokeWidth="10"
                  fill="none"
                />
                <circle
                  cx="100"
                  cy="100"
                  r={radius}
                  stroke={isOverdue ? '#EF4444' : '#8B5CF6'}
                  strokeWidth="10"
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  className="transition-[stroke-dashoffset] duration-700 ease-linear"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-4xl font-mono font-semibold text-white tabular-nums">
                  {isOverdue ? '00:00' : formatDuration(secondsLeft)}
                </span>
                <span className="text-xs text-slate-300 mt-1">
                  {isOverdue ? t('overdue') : t('checkinRemaining')}
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-5">
            <div>
              <p className="text-xs text-violet-300 font-medium capitalize">
                {t('checkinTripLabel', {
                  mode: activeCheckin.transportMode,
                  minutes: activeCheckin.durationMinutes,
                })}
              </p>
              <h2 className="text-2xl font-semibold text-white mt-1">
                {activeCheckin.destination}
              </h2>
              {(activeCheckin.buddyContactName || activeCheckin.notes) && (
                <p className="text-sm text-slate-300 mt-2">
                  {[
                    activeCheckin.buddyContactName
                      ? `${t('buddyPrefix')}: ${activeCheckin.buddyContactName}`
                      : '',
                    activeCheckin.notes,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => void onFinalizeCheckin('safe', 'Arrived safely')}
                className="min-h-[46px] px-6 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors"
              >
                {t('checkinArrivedSafeBtn')}
              </button>
              <button
                type="button"
                onClick={() => void onExtendCheckin(5)}
                className="min-h-[46px] px-5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <Clock className="w-4 h-4" />
                <span>{t('checkinExtendBtn')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onEscalateToSos();
                  void onFinalizeCheckin('escalated', 'Escalated to emergency SOS').catch(() => {});
                }}
                className="min-h-[46px] px-5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>{t('triggerSos')}</span>
              </button>
              {activeCheckin.buddyContactPhone && (
                <a
                  href={toSmsHref([activeCheckin.buddyContactPhone], overdueMessage)}
                  className="min-h-[46px] px-4 rounded-lg bg-white/8 hover:bg-white/12 text-slate-200 text-sm font-medium inline-flex items-center gap-2 transition-colors"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>{t('checkinTextBuddy')}</span>
                </a>
              )}
            </div>

            <button
              type="button"
              onClick={() => void onFinalizeCheckin('cancelled', 'Cancelled by user')}
              className="text-xs text-slate-400 hover:text-slate-200 underline underline-offset-4"
            >
              {t('checkinCancelTimer')}
            </button>
          </div>
        </section>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-7 abhaya-panel rounded-2xl p-6 sm:p-8 space-y-5"
          >
            <h2 className="text-lg font-semibold text-white">{t('checkinStartNew')}</h2>
            {error && (
              <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-2.5 text-sm text-red-200">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t('checkinDestinationLabel')}
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.destination}
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder={t('checkinDestinationPlaceholder')}
                className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t('checkinTravelMode')}
                </label>
                <select
                  value={transportMode}
                  onChange={(e) => setTransportMode(e.target.value as TransportMode)}
                  className="w-full h-11 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white"
                >
                  <option value="cab">{t('checkinModeCab')}</option>
                  <option value="walking">{t('checkinModeWalking')}</option>
                  <option value="transit">{t('checkinModeTransit')}</option>
                  <option value="driving">{t('checkinModeDriving')}</option>
                  <option value="other">{t('checkinModeOther')}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t('checkinBuddyLabel')}
                </label>
                <select
                  value={selectedContactId}
                  onChange={(e) => setSelectedContactId(e.target.value)}
                  className="w-full h-11 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white"
                >
                  <option value="">{t('checkinNoBuddy')}</option>
                  {buddyOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.relationship})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-2">
                {t('checkinDurationLabel')}
              </label>
              <div className="flex flex-wrap gap-2">
                {[5, 15, 30, 45, 60, 90].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setDurationMinutes(mins)}
                    className={`min-h-[40px] px-4 rounded-lg text-xs font-mono tabular-nums font-medium border transition-colors ${
                      durationMinutes === mins
                        ? 'bg-violet-600 border-violet-500 text-white'
                        : 'bg-[#0B1120] border-white/12 text-slate-300 hover:text-white'
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t('checkinTripNoteLabel')}
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.checkinNotes}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t('checkinTripNotePlaceholder')}
                className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[46px] px-6 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              {submitting
                ? t('checkinStarting')
                : t('checkinStartBtn', { minutes: durationMinutes })}
            </button>
          </form>

          <div className="lg:col-span-5 abhaya-surface rounded-2xl overflow-hidden flex flex-col">
            <div className="h-48 relative">
              <img
                src={eveningWalkImg}
                alt="Brightly lit commuter station plaza at twilight"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            </div>
            <div className="p-6 flex-1 space-y-4">
              <h3 className="text-base font-semibold text-white">{t('checkinChecklistTitle')}</h3>
              <div className="space-y-2.5">
                {CHECKLIST_ITEMS.map((item) => {
                  const checked = checkedItems.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onToggleChecklist(item.id)}
                      className="w-full flex items-start gap-2.5 text-start text-xs text-slate-300 hover:text-white py-1"
                    >
                      {checked ? (
                        <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                      )}
                      <span className={checked ? 'line-through text-slate-500' : ''}>
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
