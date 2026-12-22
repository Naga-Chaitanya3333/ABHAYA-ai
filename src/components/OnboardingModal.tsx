import { X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { ALL_INDIA_STATE_NAMES, getDistrictsForState } from '../data/indiaLocations';
import { SUPPORTED_LANGUAGES, type LanguageCode } from '../i18n/languages';
import { AbhayaShieldIllustration } from './SafetyIllustrations';

interface OnboardingModalProps {
  initialState: string;
  onComplete: (result: { language: LanguageCode; state: string; district: string }) => void;
  onClose: () => void;
}

export function OnboardingModal({
  initialState,
  onComplete,
  onClose,
}: OnboardingModalProps) {
  const { language, setLanguage, t } = useLanguage();
  const [selectedState, setSelectedState] = useState(initialState || 'Karnataka');
  const districts = useMemo(() => getDistrictsForState(selectedState), [selectedState]);
  const [selectedDistrict, setSelectedDistrict] = useState(districts[0] ?? '');

  const handleStateChange = (next: string) => {
    setSelectedState(next);
    const list = getDistrictsForState(next);
    setSelectedDistrict(list[0] ?? '');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={t('onboardingTitle')}
    >
      <div className="abhaya-panel w-full max-w-lg rounded-2xl p-6 sm:p-8 relative shadow-2xl shadow-black/60 space-y-6">
        <button
          type="button"
          onClick={onClose}
          aria-label={t('close')}
          className="absolute top-4 right-4 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex flex-col items-center text-center gap-3">
          <AbhayaShieldIllustration className="w-20 h-20" />
          <div>
            <h2 className="text-2xl font-semibold text-white">{t('onboardingTitle')}</h2>
            <p className="text-sm text-slate-300 mt-1.5 leading-relaxed">
              {t('onboardingSubtitle')}
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {t('preferredLanguageLabel')}
            </label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="w-full h-11 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.nativeName} — {lang.englishName}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                State / Union Territory
              </label>
              <select
                value={selectedState}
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
              <label className="block text-xs font-medium text-slate-300 mb-1.5">District</label>
              <select
                value={selectedDistrict}
                onChange={(e) => setSelectedDistrict(e.target.value)}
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
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <button
            type="button"
            onClick={() =>
              onComplete({
                language,
                state: selectedState,
                district: selectedDistrict,
              })
            }
            className="flex-1 min-h-[44px] rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-colors"
          >
            {t('continueLabel')}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 rounded-lg bg-white/8 hover:bg-white/12 text-slate-200 text-sm font-medium transition-colors"
          >
            {t('skipForNow')}
          </button>
        </div>
      </div>
    </div>
  );
}
