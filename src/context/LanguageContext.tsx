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
import { isLocaleLoaded, loadLocaleBundle, translate, type TranslationKey } from '../i18n/translations';

const LANG_STORAGE_KEY = 'abhaya2_preferred_language';

interface LanguageContextValue {
  language: LanguageCode;
  languageMeta: LanguageMeta;
  setLanguage: (code: LanguageCode) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

const SCRIPT_FONT_QUERIES: Record<string, string> = {
  Devanagari: 'Noto+Sans+Devanagari:wght@400;500;600',
  Telugu: 'Noto+Sans+Telugu:wght@400;500;600',
  Tamil: 'Noto+Sans+Tamil:wght@400;500;600',
  Kannada: 'Noto+Sans+Kannada:wght@400;500;600',
  Malayalam: 'Noto+Sans+Malayalam:wght@400;500;600',
  Bengali: 'Noto+Sans+Bengali:wght@400;500;600',
  'Bengali-Assamese': 'Noto+Sans+Bengali:wght@400;500;600',
  Gujarati: 'Noto+Sans+Gujarati:wght@400;500;600',
  Gurmukhi: 'Noto+Sans+Gurmukhi:wght@400;500;600',
  Odia: 'Noto+Sans+Oriya:wght@400;500;600',
  'Perso-Arabic': 'Noto+Sans+Arabic:wght@400;500;600',
  'Meetei Mayek': 'Noto+Sans+Meetei+Mayek:wght@400;500;600',
  'Ol Chiki': 'Noto+Sans+Ol+Chiki:wght@400;500;600',
};

function ensureScriptFontLoaded(script: string): void {
  if (typeof document === 'undefined') return;
  const familyQuery = SCRIPT_FONT_QUERIES[script];
  if (!familyQuery) return;
  const linkId = `abhaya-font-${script.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  if (document.getElementById(linkId)) return;
  const link = document.createElement('link');
  link.id = linkId;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${familyQuery}&display=swap`;
  document.head.appendChild(link);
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
  const [localeVersion, setLocaleVersion] = useState(0);

  const languageMeta = useMemo(() => getLanguageMeta(language), [language]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = languageMeta.bcp47;
      document.documentElement.dir = languageMeta.dir;
      ensureScriptFontLoaded(languageMeta.script);
    }
    try {
      localStorage.setItem(LANG_STORAGE_KEY, languageMeta.code);
    } catch {
      // ignore
    }

    let cancelled = false;
    if (!isLocaleLoaded(languageMeta.code)) {
      loadLocaleBundle(languageMeta.code)
        .then((didUpdate) => {
          if (!cancelled && didUpdate) {
            setLocaleVersion((v) => v + 1);
          }
        })
        .catch(() => {
          // Keep built-in stub/English fallback if chunk fails offline.
        });
    }
    return () => {
      cancelled = true;
    };
  }, [languageMeta]);

  const setLanguage = useCallback((code: LanguageCode) => {
    const resolved = getLanguageMeta(code).code;
    try {
      localStorage.setItem(LANG_STORAGE_KEY, resolved);
    } catch {
      // ignore
    }
    if (!isLocaleLoaded(resolved)) {
      loadLocaleBundle(resolved)
        .then((didUpdate) => {
          if (didUpdate) {
            setLocaleVersion((v) => v + 1);
          }
        })
        .catch(() => {
          // Ignore network error and let fallback render cleanly.
        });
    }
    setLanguageState(resolved);
  }, []);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) => {
      void localeVersion;
      return translate(languageMeta.code, key, vars);
    },
    [languageMeta.code, localeVersion]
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
