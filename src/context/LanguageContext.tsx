import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { getLanguageMeta, type LanguageCode, type LanguageMeta } from '../i18n/languages';
import { translate, type TranslationKey } from '../i18n/translations';

const LANG_STORAGE_KEY = 'abhaya2_preferred_language';

interface LanguageContextValue {
  language: LanguageCode;
  languageMeta: LanguageMeta;
  setLanguage: (code: LanguageCode) => void;
  t: (key: TranslationKey) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<LanguageCode>(() => {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      if (saved) return getLanguageMeta(saved).code;
    } catch {
      // ignore storage errors
    }
    return 'en';
  });

  const languageMeta = useMemo(() => getLanguageMeta(language), [language]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = languageMeta.bcp47;
      document.documentElement.dir = languageMeta.dir;
    }
    try {
      localStorage.setItem(LANG_STORAGE_KEY, languageMeta.code);
    } catch {
      // ignore
    }
  }, [languageMeta]);

  const setLanguage = useCallback((code: LanguageCode) => {
    setLanguageState(getLanguageMeta(code).code);
  }, []);

  const t = useCallback(
    (key: TranslationKey) => translate(languageMeta.code, key),
    [languageMeta.code]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({ language: languageMeta.code, languageMeta, setLanguage, t }),
    [languageMeta, setLanguage, t]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}
