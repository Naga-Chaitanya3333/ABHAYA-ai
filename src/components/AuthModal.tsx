import { CheckCircle2, Eye, EyeOff, Lock, Mail, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { RELATIONSHIPS } from '../data/indiaData';
import {
  ALL_INDIA_STATE_NAMES,
  formatIndianMobile,
  getDistrictsForState,
  isValidIndianMobile,
} from '../data/indiaLocations';
import {
  FIELD_LIMITS,
  getFirebaseAuthErrorMessage,
  isValidEmail,
  validateIndianPhone,
} from '../utils/validation';
import { AbhayaLogo } from './AbhayaLogo';

type AuthMode = 'login' | 'register' | 'forgot';

interface AuthModalProps {
  initialMode?: AuthMode;
  onClose: () => void;
  onSuccess?: () => void;
}

export function AuthModal({ initialMode = 'login', onClose, onSuccess }: AuthModalProps) {
  const { signInWithGoogle, loginWithEmail, registerWithEmail, requestPasswordReset } = useAuth();
  const { t } = useLanguage();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [registeredSuccess, setRegisteredSuccess] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Form fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('+91 ');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [state, setState] = useState('Karnataka');
  const districts = useMemo(() => getDistrictsForState(state), [state]);
  const [district, setDistrict] = useState(districts[0] ?? '');
  const [city, setCity] = useState('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('+91 ');
  const [emergencyContactRelation, setEmergencyContactRelation] = useState('Mother');

  const handleStateChange = (nextState: string) => {
    setState(nextState);
    const nextDistricts = getDistrictsForState(nextState);
    setDistrict(nextDistricts[0] ?? '');
  };

  const handleGoogle = async () => {
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      await signInWithGoogle();
      onSuccess?.();
      onClose();
    } catch (err) {
      setError(getFirebaseAuthErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setNotice('');

    if (!isValidEmail(email)) {
      setError(t('authErrEmail'));
      return;
    }

    if (mode === 'forgot') {
      setSubmitting(true);
      try {
        await requestPasswordReset(email);
        setNotice(t('authNoticeResetSent'));
      } catch (err) {
        setError(getFirebaseAuthErrorMessage(err));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'login') {
      if (password.length < 6) {
        setError(t('authErrPasswordMin'));
        return;
      }
      setSubmitting(true);
      try {
        await loginWithEmail(email, password);
        onSuccess?.();
        onClose();
      } catch (err) {
        setError(getFirebaseAuthErrorMessage(err));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Registration validation with strict Indian +91 check
    if (fullName.trim().length < 2) {
      setError(t('authErrFullName'));
      return;
    }
    if (!isValidIndianMobile(mobile, true)) {
      setError(t('authErrMobile'));
      return;
    }
    if (password.length < 6) {
      setError(t('authErrPasswordLength'));
      return;
    }
    if (password !== confirmPassword) {
      setError(t('authErrPasswordMatch'));
      return;
    }
    if (city.trim().length < 2) {
      setError(t('authErrCity'));
      return;
    }
    const cleanEcPhone = emergencyContactPhone.replace(/\+91\s*$/, '').trim();
    let normalizedEcPhone = '';
    if (cleanEcPhone) {
      const ecCheck = validateIndianPhone(emergencyContactPhone, { allowEmergency112: false });
      if (!ecCheck.valid) {
        setError(ecCheck.error || t('authErrMobile'));
        return;
      }
      normalizedEcPhone = ecCheck.normalized;
    }

    setSubmitting(true);
    try {
      const { verificationSent } = await registerWithEmail({
        fullName,
        email,
        mobile: formatIndianMobile(mobile),
        password,
        city,
        district,
        state,
        emergencyContactName,
        emergencyContactPhone: normalizedEcPhone,
        emergencyContactRelation,
      });
      setPassword('');
      setConfirmPassword('');
      setRegisteredSuccess(true);
      setNotice(
        verificationSent ? t('authNoticeCreatedSent') : t('authNoticeCreatedNoSend')
      );
      onSuccess?.();
    } catch (err) {
      setError(getFirebaseAuthErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="ABHAYA account authentication"
    >
      <div className="abhaya-panel w-full max-w-xl rounded-2xl overflow-hidden my-auto relative shadow-2xl shadow-black/60 border border-slate-300/15">
        <div className="relative h-28 sm:h-32 w-full overflow-hidden bg-[#040B1A]">
          <img
            src="/assets/aistudio/ABHAYA__Your_Safety__Your_Power_e5537d9e.png"
            alt=""
            aria-hidden="true"
            className="w-full h-full object-cover object-[50%_26%] opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0D162B] via-[#040B1A]/55 to-[#040B1A]/25" />
          <div className="absolute inset-x-0 bottom-0 h-[1px] bg-gradient-to-r from-transparent via-red-500/70 to-transparent" />
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="absolute top-3 right-3 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-[#040B1A]/65 backdrop-blur-sm text-slate-200 hover:text-white hover:bg-[#040B1A]/90 border border-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 sm:p-8 pt-4">
        <div className="flex items-center gap-3.5 mb-5">
          <AbhayaLogo size={42} />
          <div>
            <h2 className="text-xl font-semibold text-white leading-tight">
              {mode === 'login' && t('authSignInTitle')}
              {mode === 'register' && t('authRegisterTitle')}
              {mode === 'forgot' && t('authForgotTitle')}
            </h2>
            <p className="text-xs text-slate-200 mt-0.5 font-medium tracking-wide">
              {t('taglinePart1')}{' '}
              <span className="text-red-400 font-semibold">{t('taglinePart2')}</span>
            </p>
          </div>
        </div>

        {mode !== 'forgot' && (
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0B1120] border border-white/10 mb-5">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setNotice('');
                setRegisteredSuccess(false);
              }}
              className={`min-h-[40px] rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                mode === 'login' ? 'bg-[#1C2742] text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t('authTabSignIn')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
                setNotice('');
                setRegisteredSuccess(false);
              }}
              className={`min-h-[40px] rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-[#1C2742] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t('authTabRegister')}
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-red-500/40 bg-red-950/50 px-4 py-3 text-sm text-red-200"
          >
            {error}
          </div>
        )}

        {notice && (
          <div className="mb-4 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200 flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-400" />
            <span>{notice}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                  placeholder="Aaradhya Sharma"
                  className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t('authMobileIndia')}
                </label>
                <input
                  type="tel"
                  required
                  maxLength={FIELD_LIMITS.mobile}
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500 font-mono"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {t('authEmail')}
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="email"
                required
                maxLength={FIELD_LIMITS.email}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                className="w-full h-11 pl-10 pr-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
              />
            </div>
          </div>

          {mode !== 'forgot' && (
            <div className={mode === 'register' ? 'grid grid-cols-1 sm:grid-cols-2 gap-4' : ''}>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t('authPassword')}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t('authPasswordPlaceholder')}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    className="w-full h-11 pl-10 pr-10 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? t('authHidePassword') : t('authShowPassword')}
                    className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-400 hover:text-white"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {t('authConfirmPassword')}
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={t('authConfirmPasswordPlaceholder')}
                    autoComplete="new-password"
                    className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
                  />
                </div>
              )}
            </div>
          )}

          {mode === 'register' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {t('authStateUt')}
                  </label>
                  <select
                    value={state}
                    onChange={(e) => handleStateChange(e.target.value)}
                    className="w-full h-11 px-2.5 rounded-lg bg-[#0B1120] border border-white/15 text-xs text-white"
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
                    className="w-full h-11 px-2.5 rounded-lg bg-[#0B1120] border border-white/15 text-xs text-white"
                  >
                    {districts.map((dist) => (
                      <option key={dist} value={dist}>
                        {dist}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {t('authCity')}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.city}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Bengaluru"
                    className="w-full h-11 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-white/10">
                <p className="text-xs font-medium text-slate-300 mb-3">
                  {t('authPrimaryContactOptional')}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.contactName}
                    value={emergencyContactName}
                    onChange={(e) => setEmergencyContactName(e.target.value)}
                    placeholder={t('authContactNamePlaceholder')}
                    className="w-full h-10 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
                  />
                  <input
                    type="tel"
                    maxLength={FIELD_LIMITS.mobile}
                    value={emergencyContactPhone}
                    onChange={(e) => setEmergencyContactPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full h-10 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500 font-mono"
                  />
                  <select
                    value={emergencyContactRelation}
                    onChange={(e) => setEmergencyContactRelation(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white"
                  >
                    {RELATIONSHIPS.map((rel) => (
                      <option key={rel} value={rel}>
                        {rel}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </>
          )}

          {mode === 'login' && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setMode('forgot');
                  setError('');
                  setNotice('');
                }}
                className="text-xs text-violet-300 hover:text-violet-200 underline-offset-4 hover:underline"
              >
                {t('authForgotLink')}
              </button>
            </div>
          )}

          {registeredSuccess && mode === 'register' ? (
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium transition-colors"
            >
              {t('authContinueToApp')}
            </button>
          ) : (
            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[44px] rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-sm font-medium transition-colors"
            >
              {submitting
                ? t('authPleaseWait')
                : mode === 'login'
                  ? t('authTabSignIn')
                  : mode === 'register'
                    ? t('createAccount')
                    : t('authSendResetLink')}
            </button>
          )}
        </form>

        {mode === 'forgot' ? (
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
              setNotice('');
            }}
            className="w-full mt-4 min-h-[40px] text-xs text-slate-300 hover:text-white"
          >
            {t('authBackToSignIn')}
          </button>
        ) : (
          <>
            <div className="flex items-center gap-3 my-5">
              <div className="h-px flex-1 bg-white/10" />
              <span className="text-xs text-slate-400">{t('authOrContinueWith')}</span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            <button
              type="button"
              onClick={handleGoogle}
              disabled={submitting}
              className="w-full min-h-[44px] rounded-lg bg-white hover:bg-slate-100 text-slate-900 text-sm font-medium transition-colors flex items-center justify-center gap-2.5 disabled:opacity-60"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
              <span>{t('authContinueWithGoogle')}</span>
            </button>
          </>
        )}

        <p className="text-[11px] text-slate-400 text-center mt-5 leading-relaxed">
          {t('authGuestNote')}
        </p>
        </div>
      </div>
    </div>
  );
}
