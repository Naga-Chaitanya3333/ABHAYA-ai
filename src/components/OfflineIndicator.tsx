import { WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';

export function OfflineIndicator() {
  const { t } = useLanguage();
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-16 md:bottom-4 left-4 right-4 sm:right-auto z-40 flex items-center justify-between gap-3 rounded-xl bg-amber-950/95 border border-amber-500/50 px-4 py-2.5 text-xs text-amber-100 shadow-xl backdrop-blur-md"
    >
      <div className="flex items-center gap-2">
        <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
        <span>{t('offlineBannerText')}</span>
      </div>
      <a
        href="tel:112"
        className="px-2.5 py-1 rounded-md bg-red-600 hover:bg-red-500 text-white font-semibold whitespace-nowrap shrink-0"
      >
        {t('call112')}
      </a>
    </div>
  );
}
