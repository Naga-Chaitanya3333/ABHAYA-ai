import { CheckCircle2, Globe, LogOut, MailCheck, Save, Shield } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useLanguage } from '../context/LanguageContext';
import {
  ALL_INDIA_STATE_NAMES,
  formatIndianMobile,
  getDistrictsForState,
  isValidIndianMobile,
} from '../data/indiaLocations';
import type { NavSection, UserProfile } from '../types/safety';
import { FIELD_LIMITS, formatFirestoreErrorForUser } from '../utils/validation';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  profile: UserProfile | null;
  isSignedIn: boolean;
  isVerified: boolean;
  onSaveProfile: (details: {
    fullName: string;
    mobile: string;
    city: string;
    district: string;
    state: string;
  }) => Promise<void>;
  onSavePrivacy: (settings: {
    shareLocationInSos: boolean;
    includeMedicalInSos: boolean;
    autoSirenOnSos: boolean;
    defaultCheckinMinutes: number;
    sosCountdownSeconds: number;
  }) => Promise<void>;
  onResendVerification: () => Promise<void>;
  onRefreshVerification: () => Promise<boolean>;
  onLogout: () => Promise<void>;
  onOpenAuth: () => void;
  onOpenLanguageModal: () => void;
  onNavigate?: (section: NavSection) => void;
  showAdminOps?: boolean;
}

export function SettingsView({
  profile,
  isSignedIn,
  isVerified,
  onSaveProfile,
  onSavePrivacy,
  onResendVerification,
  onRefreshVerification,
  onLogout,
  onOpenAuth,
  onOpenLanguageModal,
  onNavigate,
  showAdminOps = false,
}: SettingsViewProps) {
  const { languageMeta, t } = useLanguage();

  const [fullName, setFullName] = useState(profile?.fullName ?? '');
  const [mobile, setMobile] = useState(profile?.mobile ?? '');
  const [state, setState] = useState(profile?.state || 'Karnataka');
  const districts = useMemo(() => getDistrictsForState(state), [state]);
  const [district, setDistrict] = useState(profile?.district || districts[0] || '');
  const [city, setCity] = useState(profile?.city ?? '');

  const [shareLocationInSos, setShareLocationInSos] = useState(
    profile?.shareLocationInSos ?? true
  );
  const [includeMedicalInSos, setIncludeMedicalInSos] = useState(
    profile?.includeMedicalInSos ?? true
  );
  const [autoSirenOnSos, setAutoSirenOnSos] = useState(profile?.autoSirenOnSos ?? false);
  const [defaultCheckinMinutes, setDefaultCheckinMinutes] = useState(
    profile?.defaultCheckinMinutes ?? 30
  );
  const [sosCountdownSeconds, setSosCountdownSeconds] = useState(
    profile?.sosCountdownSeconds ?? 3
  );

  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setFullName(profile?.fullName ?? '');
    setMobile(profile?.mobile ?? '');
    const st = profile?.state || 'Karnataka';
    setState(st);
    const list = getDistrictsForState(st);
    setDistrict(profile?.district || list[0] || '');
    setCity(profile?.city ?? '');
    setShareLocationInSos(profile?.shareLocationInSos ?? true);
    setIncludeMedicalInSos(profile?.includeMedicalInSos ?? true);
    setAutoSirenOnSos(profile?.autoSirenOnSos ?? false);
    setDefaultCheckinMinutes(profile?.defaultCheckinMinutes ?? 30);
    setSosCountdownSeconds(profile?.sosCountdownSeconds ?? 3);
  }, [profile]);

  const handleStateChange = (nextState: string) => {
    setState(nextState);
    const nextList = getDistrictsForState(nextState);
    setDistrict(nextList[0] ?? '');
  };

  const handleProfileSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (fullName.trim().length < 1) {
      setError(t('authErrFullName'));
      return;
    }
    if (mobile.trim() && !isValidIndianMobile(mobile, false)) {
      setError(t('authErrMobile'));
      return;
    }
    setSavingProfile(true);
    try {
      await onSaveProfile({
        fullName,
        mobile: mobile.trim() ? formatIndianMobile(mobile) : '',
        city,
        district,
        state,
      });
      setNotice(t('settingsProfileSaved'));
    } catch (err) {
      setError(formatFirestoreErrorForUser(err, 'Unable to save profile.'));
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePrivacySubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSavingPrivacy(true);
    try {
      await onSavePrivacy({
        shareLocationInSos,
        includeMedicalInSos,
        autoSirenOnSos,
        defaultCheckinMinutes,
        sosCountdownSeconds,
      });
      setNotice(t('settingsPrivacySaved'));
    } catch (err) {
      setError(formatFirestoreErrorForUser(err, 'Unable to update preferences.'));
    } finally {
      setSavingPrivacy(false);
    }
  };

  return (
    <div className="space-y-8">
      {onNavigate && (
        <nav aria-label={t('settingsAdditionalTools')} className="md:hidden grid grid-cols-2 gap-2.5">
          {(
            [
              ['checkin', t('navCheckin')],
              ['location', t('navLocation')],
              ['medical', t('navMedical')],
              ['history', t('navHistory')],
              ['safety', t('navSafety')],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              className="min-h-[44px] px-4 rounded-xl abhaya-surface text-sm font-medium text-white text-start hover:border-violet-400/40 transition-colors"
            >
              {label}
            </button>
          ))}
        </nav>
      )}

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-white">{t('settingsTitle')}</h1>
          <p className="text-sm text-slate-400 mt-1.5">
            {t('settingsSubtitle')}
          </p>
        </div>
        {isSignedIn ? (
          <button
            type="button"
            onClick={() => void onLogout()}
            className="min-h-[44px] px-5 rounded-lg bg-white/8 hover:bg-white/15 text-slate-200 text-sm font-medium inline-flex items-center gap-2 self-start sm:self-auto transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>{t('navSignOut')}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className="min-h-[44px] px-5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium self-start sm:self-auto transition-colors"
          >
            {t('navSignIn')}
          </button>
        )}
      </div>

      {/* Preferred Language Row (English + 22 Scheduled Indian Languages) */}
      <section className="abhaya-surface rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <Globe className="w-5 h-5 text-violet-300 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-white">{t('preferredLanguageLabel')}</p>
            <p className="text-sm text-slate-200 mt-0.5">
              {languageMeta.nativeName}{' '}
              <span className="text-xs text-slate-400">
                ({languageMeta.englishName} · {languageMeta.script}
                {languageMeta.dir === 'rtl' ? ' · RTL' : ''})
              </span>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenLanguageModal}
          className="min-h-[44px] px-5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium self-start sm:self-center whitespace-nowrap transition-colors"
        >
          {t('changeLanguage')}
        </button>
      </section>

      <PWAInstallButton variant="card" />

      {showAdminOps && onNavigate && (
        <section className="abhaya-surface rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-violet-500/30">
          <div className="flex items-start gap-3.5">
            <Shield className="w-5 h-5 text-violet-300 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-white">{t('adminSettingsCardTitle')}</p>
              <p className="text-xs text-slate-400 mt-0.5">{t('adminSettingsCardDesc')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="min-h-[44px] px-5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium self-start sm:self-center whitespace-nowrap transition-colors"
          >
            {t('adminOpenBtn')}
          </button>
        </section>
      )}

      {isSignedIn && !isVerified && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/35 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <MailCheck className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-white">
                {t('settingsVerifyTitle')}
              </p>
              <p className="text-xs text-amber-200/90 mt-1">
                {t('settingsVerifyDesc')}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setError('');
                setNotice('');
                void onResendVerification()
                  .then(() => setNotice(t('settingsVerifySent')))
                  .catch((err) =>
                    setError(
                      err instanceof Error
                        ? err.message
                        : 'Could not send verification email right now.'
                    )
                  );
              }}
              className="min-h-[40px] px-4 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-medium"
            >
              {t('settingsResendLink')}
            </button>
            <button
              type="button"
              onClick={() => {
                setError('');
                setNotice('');
                void onRefreshVerification()
                  .then((ok) =>
                    setNotice(
                      ok ? t('settingsVerifyConfirmed') : t('settingsVerifyPending')
                    )
                  )
                  .catch((err) =>
                    setError(
                      err instanceof Error
                        ? err.message
                        : 'Could not refresh verification status right now.'
                    )
                  );
              }}
              className="min-h-[40px] px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold"
            >
              {t('settingsIVerified')}
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        <form onSubmit={handleProfileSubmit} className="abhaya-panel rounded-2xl p-6 space-y-5">
          <h2 className="text-lg font-semibold text-white">{t('settingsProfileHeading')}</h2>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {t('authFullName')}
            </label>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.fullName}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder={t('authFullName')}
              className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {t('authEmail')}
            </label>
            <input
              type="email"
              disabled
              value={profile?.email || t('settingsLocalMode')}
              className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120]/60 border border-white/10 text-sm text-slate-400"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {t('authMobileIndia')}
            </label>
            <input
              type="tel"
              maxLength={FIELD_LIMITS.mobile}
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white font-mono"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t('authStateUt')}
              </label>
              <select
                value={state}
                onChange={(e) => handleStateChange(e.target.value)}
                className="w-full h-11 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white"
              >
                {ALL_INDIA_STATE_NAMES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t('authDistrict')}
              </label>
              <select
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="w-full h-11 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white"
              >
                {districts.map((dist) => (
                  <option key={dist} value={dist}>
                    {dist}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {t('authCity')}
            </label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.city}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder={t('settingsCityPlaceholder')}
              className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white"
            />
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="min-h-[44px] px-5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{savingProfile ? t('saving') : t('save')}</span>
          </button>
        </form>

        <form onSubmit={handlePrivacySubmit} className="abhaya-panel rounded-2xl p-6 space-y-5">
          <h2 className="text-lg font-semibold text-white">{t('settingsPrivacyHeading')}</h2>

          <div className="space-y-4">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={shareLocationInSos}
                onChange={(e) => setShareLocationInSos(e.target.checked)}
                className="mt-1 w-4 h-4 accent-violet-500"
              />
              <span>
                <span className="block text-sm font-medium text-white">
                  {t('settingsShareLocTitle')}
                </span>
                <span className="block text-xs text-slate-400 mt-0.5">
                  {t('settingsShareLocDesc')}
                </span>
              </span>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={includeMedicalInSos}
                onChange={(e) => setIncludeMedicalInSos(e.target.checked)}
                className="mt-1 w-4 h-4 accent-violet-500"
              />
              <span>
                <span className="block text-sm font-medium text-white">
                  {t('settingsShareMedTitle')}
                </span>
                <span className="block text-xs text-slate-400 mt-0.5">
                  {t('settingsShareMedDesc')}
                </span>
              </span>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSirenOnSos}
                onChange={(e) => setAutoSirenOnSos(e.target.checked)}
                className="mt-1 w-4 h-4 accent-violet-500"
              />
              <span>
                <span className="block text-sm font-medium text-white">
                  {t('settingsAutoSirenTitle')}
                </span>
                <span className="block text-xs text-slate-400 mt-0.5">
                  {t('settingsAutoSirenDesc')}
                </span>
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/10">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t('settingsCountdownLabel')}
              </label>
              <select
                value={sosCountdownSeconds}
                onChange={(e) => setSosCountdownSeconds(Number(e.target.value))}
                className="w-full h-11 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white"
              >
                <option value={0}>{t('settingsCountdownInstant')}</option>
                <option value={3}>{t('settingsCountdown3')}</option>
                <option value={5}>{t('settingsCountdown5')}</option>
                <option value={10}>{t('settingsCountdown10')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t('settingsDefaultCheckin')}
              </label>
              <select
                value={defaultCheckinMinutes}
                onChange={(e) => setDefaultCheckinMinutes(Number(e.target.value))}
                className="w-full h-11 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white"
              >
                <option value={15}>{t('settingsMinutes', { minutes: 15 })}</option>
                <option value={30}>{t('settingsMinutes', { minutes: 30 })}</option>
                <option value={45}>{t('settingsMinutes', { minutes: 45 })}</option>
                <option value={60}>{t('settingsMinutes', { minutes: 60 })}</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingPrivacy}
            className="min-h-[44px] px-5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{savingPrivacy ? t('saving') : t('save')}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
