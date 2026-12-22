import {
  ArrowRight,
  Clock,
  FileHeart,
  Globe,
  MapPin,
  PhoneCall,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import type {
  ActivityLogRecord,
  EmergencyContact,
  GeoLocationData,
  LocationShareRecord,
  MedicalCard,
  NavSection,
  SafetyCheckinRecord,
  SosAlertRecord,
  UserProfile,
} from '../types/safety';
import { resolvePrimaryContactSlots } from '../utils/contactSlots';
import { formatDuration, formatRelativeTime } from '../utils/validation';

const HERO_BANNER_SRC = '/src/assets/images/haven_hero_calm_1797961085350.jpg';

interface DashboardViewProps {
  profile: UserProfile | null;
  isSignedIn: boolean;
  activeSos: SosAlertRecord | null;
  activeCheckin: SafetyCheckinRecord | null;
  activeShare: LocationShareRecord | null;
  checkinSecondsLeft: number;
  contacts: EmergencyContact[];
  medicalCard: MedicalCard | null;
  location: GeoLocationData | null;
  activity: ActivityLogRecord[];
  onNavigate: (section: NavSection) => void;
  onQuickSos: () => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onOpenLanguage: () => void;
  onOpenOnboarding: () => void;
}

export function DashboardView({
  profile,
  isSignedIn,
  activeSos,
  activeCheckin,
  activeShare,
  checkinSecondsLeft,
  contacts,
  medicalCard,
  location,
  activity,
  onNavigate,
  onQuickSos,
  onOpenAuth,
  onOpenLanguage,
  onOpenOnboarding,
}: DashboardViewProps) {
  const { languageMeta, t } = useLanguage();
  const firstName = profile?.fullName?.split(' ')[0] || 'there';
  const { configuredCount } = resolvePrimaryContactSlots(contacts);
  const medicalReady = Boolean(
    medicalCard && (medicalCard.bloodType || medicalCard.allergies || medicalCard.homeAddress)
  );

  return (
    <div className="space-y-8">
      {/* Hero Welcome Split with Measured Scrim */}
      <section className="relative rounded-2xl overflow-hidden border border-white/10 min-h-[250px] flex items-center">
        <img
          src={HERO_BANNER_SRC}
          alt="Well-lit urban avenue at dusk"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0B1120] via-[#0B1120]/88 to-[#0B1120]/55" />

        <div className="relative z-10 w-full p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-3">
            <p className="text-xs font-medium text-violet-300 tracking-wide">
              {isSignedIn
                ? `${t('heroWelcomeBack')}${profile?.city ? ` · ${profile.city}, ${profile.state || 'India'}` : ''}`
                : t('heroKicker')}
            </p>
            <h1 className="text-3xl sm:text-4xl font-semibold text-white leading-tight max-w-2xl">
              {isSignedIn
                ? `${t('heroReadyPrefix')} ${firstName}.`
                : t('tagline')}
            </h1>
            <p className="text-sm sm:text-base text-slate-300 max-w-xl leading-relaxed">
              {activeSos ? t('heroActiveSosDescription') : t('heroDescription')}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={onQuickSos}
                className="min-h-[46px] px-6 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>{activeSos ? t('openActiveSos') : t('triggerSos')}</span>
              </button>
              <a
                href="tel:112"
                className="min-h-[46px] px-5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-sm font-medium inline-flex items-center gap-2 border border-white/15 transition-colors whitespace-nowrap"
              >
                <PhoneCall className="w-4 h-4" />
                <span>{t('call112')}</span>
              </a>
              <button
                type="button"
                onClick={() => onNavigate('guardian')}
                className="min-h-[46px] px-5 rounded-lg bg-violet-600/85 hover:bg-violet-500 text-white text-sm font-medium inline-flex items-center gap-2 border border-violet-400/35 transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4" />
                <span>{t('navGuardian')}</span>
              </button>
              <button
                type="button"
                onClick={onOpenLanguage}
                className="min-h-[46px] px-4 rounded-lg bg-white/10 hover:bg-white/15 text-slate-100 text-sm font-medium inline-flex items-center gap-2 border border-white/15 transition-colors whitespace-nowrap"
              >
                <Globe className="w-4 h-4 text-violet-300" />
                <span>{languageMeta.nativeName}</span>
              </button>
              {!isSignedIn && (
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="min-h-[46px] px-5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium transition-colors whitespace-nowrap"
                >
                  {t('createAccount')}
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-4 hidden lg:flex flex-col items-end justify-center text-right">
            <p className="text-xs text-slate-400">{t('indiaEmergencyLabel')}</p>
            <p className="text-5xl font-mono font-semibold text-white tabular-nums mt-1">112</p>
            <p className="text-xs text-slate-300 mt-1.5">181 · 1091 · 108 · 1930</p>
            <button
              type="button"
              onClick={onOpenOnboarding}
              className="mt-3 text-xs text-violet-300 hover:text-violet-200 underline underline-offset-4"
            >
              Personalize region & language
            </button>
          </div>
        </div>
      </section>

      {/* Active Location Share Strip */}
      {activeShare && (
        <section className="rounded-xl p-5 border bg-red-950/45 border-red-500/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <MapPin className="w-5 h-5 text-red-300 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-white">{t('sharingActiveBanner')}</p>
              <p className="text-xs text-red-100/90 mt-0.5">
                {activeShare.label}
                {activeShare.sharedWithSummary ? ` · ${activeShare.sharedWithSummary}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('location')}
            className="min-h-[42px] px-4 rounded-lg bg-white text-slate-900 text-sm font-medium inline-flex items-center gap-1.5 self-start sm:self-center whitespace-nowrap"
          >
            <span>{t('navLocation')}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </section>
      )}

      {/* Active Check-in Strip */}
      {activeCheckin && (
        <section
          className={`rounded-xl p-5 border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
            checkinSecondsLeft <= 0
              ? 'bg-red-950/50 border-red-500/50'
              : 'bg-violet-950/40 border-violet-500/40'
          }`}
        >
          <div className="flex items-center gap-3.5">
            <Clock className="w-5 h-5 text-violet-300 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-white">
                {checkinSecondsLeft <= 0
                  ? t('overdue')
                  : `${t('navCheckin')}: ${activeCheckin.destination}`}
              </p>
              <p className="text-xs text-slate-300 mt-0.5">
                {activeCheckin.buddyContactName
                  ? `Buddy: ${activeCheckin.buddyContactName}`
                  : 'Personal timer'}
                {' · '}
                {checkinSecondsLeft <= 0
                  ? 'Please confirm you arrived safe or send an alert.'
                  : `${formatDuration(checkinSecondsLeft)} remaining`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('checkin')}
            className="min-h-[42px] px-4 rounded-lg bg-white text-slate-900 text-sm font-medium inline-flex items-center gap-1.5 self-start sm:self-center whitespace-nowrap"
          >
            <span>{t('navCheckin')}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </section>
      )}

      {/* Clean Readiness Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('contacts')}
          className="abhaya-surface hover:border-violet-400/40 rounded-xl p-5 text-left transition-colors flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between text-slate-400">
            <Users className="w-4 h-4" />
            <ArrowRight className="w-4 h-4" />
          </div>
          <div>
            <p className="text-2xl font-display font-semibold text-white tabular-nums">
              {configuredCount} / 3
            </p>
            <p className="text-xs text-slate-400 mt-1">
              {t('trustedContactsLabel')} · {configuredCount === 3 ? 'All slots set' : 'Primary slots'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('location')}
          className="abhaya-surface hover:border-violet-400/40 rounded-xl p-5 text-left transition-colors flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between text-slate-400">
            <MapPin className="w-4 h-4" />
            <ArrowRight className="w-4 h-4" />
          </div>
          <div>
            <p className="text-lg font-display font-semibold text-white">
              {activeShare ? 'Sharing live' : location ? t('gpsReady') : t('notShared')}
            </p>
            <p className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
              {location ? `±${location.accuracy}m` : 'OpenStreetMap'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('medical')}
          className="abhaya-surface hover:border-violet-400/40 rounded-xl p-5 text-left transition-colors flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between text-slate-400">
            <FileHeart className="w-4 h-4" />
            <ArrowRight className="w-4 h-4" />
          </div>
          <div>
            <p className="text-lg font-display font-semibold text-white">
              {medicalReady ? medicalCard?.bloodType || t('saved') : t('incomplete')}
            </p>
            <p className="text-xs text-slate-400 mt-1">{t('medicalCardLabel')}</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('checkin')}
          className="abhaya-surface hover:border-violet-400/40 rounded-xl p-5 text-left transition-colors flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between text-slate-400">
            <Clock className="w-4 h-4" />
            <ArrowRight className="w-4 h-4" />
          </div>
          <div>
            <p className="text-lg font-display font-semibold text-white tabular-nums">
              {activeCheckin
                ? checkinSecondsLeft <= 0
                  ? t('overdue')
                  : formatDuration(checkinSecondsLeft)
                : t('standby')}
            </p>
            <p className="text-xs text-slate-400 mt-1">{t('checkinLabel')}</p>
          </div>
        </button>
      </section>

      {/* Main Split: Recent Activity & Quick Actions */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <h2 className="text-lg font-semibold text-white">{t('recentActivity')}</h2>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-medium text-violet-300 hover:text-violet-200 whitespace-nowrap"
            >
              {t('viewFullHistory')}
            </button>
          </div>

          {activity.length === 0 ? (
            <div className="abhaya-surface rounded-xl p-8 text-center">
              <p className="text-sm font-medium text-slate-200">{t('noActivityYet')}</p>
              <p className="text-xs text-slate-400 mt-1.5 max-w-sm mx-auto leading-relaxed">
                {t('noActivityDesc')}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/8 border-b border-white/8">
              {activity.slice(0, 6).map((item) => (
                <div key={item.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">{item.title}</p>
                    <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                      {item.detail}
                    </p>
                  </div>
                  <span className="text-xs text-slate-500 whitespace-nowrap shrink-0 tabular-nums">
                    {formatRelativeTime(item.createdAtMs)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="border-b border-white/10 pb-3">
            <h2 className="text-lg font-semibold text-white">{t('quickNavigation')}</h2>
          </div>
          <div className="divide-y divide-white/8 border-b border-white/8">
            {(
              [
                ['guardian', t('navGuardian'), t('guardianTitle')],
                ['sos', t('navSos'), t('sosTitle')],
                ['contacts', t('navContacts'), t('contactsTitle')],
                ['location', t('navLocation'), t('locationTitle')],
                ['checkin', t('navCheckin'), t('checkinTitle')],
                ['safety', t('navSafety'), t('safetyTitle')],
              ] as const
            ).map(([section, title, desc]) => (
              <button
                key={section}
                type="button"
                onClick={() => onNavigate(section)}
                className="w-full py-3.5 flex items-center justify-between gap-4 text-left hover:bg-white/[0.02] transition-colors group"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white group-hover:text-violet-200 transition-colors">
                    {title}
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5 truncate">{desc}</p>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-white shrink-0" />
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
