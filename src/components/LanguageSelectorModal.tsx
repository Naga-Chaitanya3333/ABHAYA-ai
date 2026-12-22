import { Check, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { SUPPORTED_LANGUAGES, type LanguageCode } from '../i18n/languages';

interface LanguageSelectorModalProps {
  onClose: () => void;
  onSelectLanguage?: (code: LanguageCode) => void;
}

export function LanguageSelectorModal({
  onClose,
  onSelectLanguage,
}: LanguageSelectorModalProps) {
  const { language, setLanguage, t } = useLanguage();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(
      (lang) =>
        lang.englishName.toLowerCase().includes(q) ||
        lang.nativeName.toLowerCase().includes(q) ||
        lang.script.toLowerCase().includes(q) ||
        lang.code.toLowerCase().includes(q)
    );
  }, [query]);

  const handleChoose = (code: LanguageCode) => {
    setLanguage(code);
    onSelectLanguage?.(code);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={t('languageTitle')}
    >
      <div className="abhaya-panel w-full max-w-3xl rounded-2xl p-6 sm:p-8 my-auto relative shadow-2xl shadow-black/60 max-h-[90vh] flex flex-col">
        <button
          type="button"
          onClick={onClose}
          aria-label={t('close')}
          className="absolute top-4 right-4 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="pr-12 mb-5">
          <h2 className="text-2xl font-semibold text-white">{t('languageTitle')}</h2>
          <p className="text-sm text-slate-300 mt-1.5 leading-relaxed">
            {t('languageSubtitle')}
          </p>
        </div>

        <div className="relative mb-5">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('languageSearchPlaceholder')}
            className="w-full h-11 pl-10 pr-4 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
          />
        </div>

        <div className="overflow-y-auto flex-1 pr-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {filtered.map((lang) => {
            const active = lang.code === language;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => handleChoose(lang.code)}
                dir={lang.dir}
                className={`min-h-[68px] p-3.5 rounded-xl border text-left transition-colors flex items-center justify-between gap-3 ${
                  active
                    ? 'bg-violet-600/20 border-violet-400/70 text-white'
                    : 'bg-[#0B1120]/80 border-white/10 hover:border-white/25 text-slate-200'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-base font-semibold truncate">{lang.nativeName}</p>
                  <p className="text-xs text-slate-400 truncate mt-0.5">
                    {lang.englishName} · {lang.script}
                    {lang.dir === 'rtl' ? ' · RTL' : ''}
                  </p>
                </div>
                {active && <Check className="w-4 h-4 text-violet-300 shrink-0" />}
              </button>
            );
          })}
        </div>

        <p className="text-[11px] text-slate-400 mt-5 pt-4 border-t border-white/10 leading-relaxed">
          {t('languageDisclaimer')}
        </p>
      </div>
    </div>
  );
}
