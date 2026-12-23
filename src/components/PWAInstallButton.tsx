import { Download, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { t } = useLanguage();
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (variant === 'card') {
    return (
      <section className="abhaya-surface rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <Smartphone className="w-5 h-5 text-violet-300 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-white">{t('pwaInstallTitle')}</p>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed max-w-xl">
              {isInstalled ? t('pwaInstalledDesc') : t('pwaInstallDesc')}
            </p>
          </div>
        </div>

        {!isInstalled && isInstallable && (
          <button
            type="button"
            onClick={() => void install()}
            className="min-h-[44px] px-5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium inline-flex items-center gap-2 self-start sm:self-center whitespace-nowrap transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>{t('pwaInstallBtn')}</span>
          </button>
        )}

        {!isInstalled && !isInstallable && (isIOS || isAndroid) && (
          <button
            type="button"
            onClick={() => setShowGuide(true)}
            className="min-h-[44px] px-5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white text-sm font-medium inline-flex items-center gap-2 self-start sm:self-center whitespace-nowrap transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>{t('pwaAddHomeBtn')}</span>
          </button>
        )}

        {showGuide && (
          <InstallGuideModal isIOS={isIOS} onClose={() => setShowGuide(false)} />
        )}
      </section>
    );
  }

  // Header variant: stay completely hidden when installed or when browser offers no install path
  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (isInstallable) {
            void install();
          } else {
            setShowGuide(true);
          }
        }}
        title={t('pwaInstallBtn')}
        aria-label={t('pwaInstallBtn')}
        className="min-h-[38px] px-3 rounded-lg bg-[#131C31] hover:bg-[#1C2742] border border-violet-400/35 text-xs font-medium text-violet-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">{t('pwaInstallShort')}</span>
      </button>

      {showGuide && (
        <InstallGuideModal isIOS={isIOS} onClose={() => setShowGuide(false)} />
      )}
    </>
  );
}

function InstallGuideModal({ isIOS, onClose }: { isIOS: boolean; onClose: () => void }) {
  const { t } = useLanguage();
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-guide-title"
    >
      <div className="w-full max-w-sm rounded-2xl bg-[#131C31] border border-white/15 p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-4">
          <h3 id="pwa-install-guide-title" className="text-base font-semibold text-white">
            {isIOS ? t('pwaGuideIosTitle') : t('pwaGuideAndroidTitle')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="p-1 text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isIOS ? (
          <ol className="text-sm text-slate-300 space-y-2 list-decimal list-inside leading-relaxed">
            <li>{t('pwaGuideIosStep1')}</li>
            <li>{t('pwaGuideIosStep2')}</li>
            <li>{t('pwaGuideIosStep3')}</li>
          </ol>
        ) : (
          <ol className="text-sm text-slate-300 space-y-2 list-decimal list-inside leading-relaxed">
            <li>{t('pwaGuideAndroidStep1')}</li>
            <li>{t('pwaGuideAndroidStep2')}</li>
            <li>{t('pwaGuideAndroidStep3')}</li>
          </ol>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[42px] rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium transition-colors"
        >
          {t('gotIt')}
        </button>
      </div>
    </div>
  );
}
