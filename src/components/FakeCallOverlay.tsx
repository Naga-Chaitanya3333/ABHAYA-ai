import { MicOff, Phone, PhoneOff, Volume2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { safetyAudio } from '../services/audioService';
import { formatDuration } from '../utils/validation';

interface FakeCallOverlayProps {
  callerName: string;
  callerLabel: string;
  callerNumber: string;
  onClose: () => void;
}

export function FakeCallOverlay({
  callerName,
  callerLabel,
  callerNumber,
  onClose,
}: FakeCallOverlayProps) {
  const { t } = useLanguage();
  const [answered, setAnswered] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(false);

  useEffect(() => {
    if (!answered) {
      safetyAudio.startRingtone();
      safetyAudio.vibrate([500, 300, 500, 300]);
    } else {
      safetyAudio.stopRingtone();
    }
    return () => {
      safetyAudio.stopRingtone();
    };
  }, [answered]);

  useEffect(() => {
    if (!answered) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [answered]);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050811] text-white flex flex-col justify-between px-8 py-14"
      role="dialog"
      aria-modal="true"
      aria-label="Simulated incoming call"
    >
      <div className="text-center mt-8">
        <p className="text-sm text-slate-400 tracking-wide mb-3">
          {answered ? t('fakeCallConnected') : t('fakeCallIncoming')}
        </p>
        <h2 className="text-4xl font-semibold text-white tracking-tight">{callerName}</h2>
        <p className="text-sm text-slate-300 mt-2">{callerLabel}</p>
        <p className="text-xs font-mono tabular-nums text-slate-400 mt-1">{callerNumber}</p>
        {answered && (
          <p className="text-lg font-mono tabular-nums text-slate-200 mt-8">
            {formatDuration(elapsedSec)}
          </p>
        )}
      </div>

      {answered ? (
        <div className="max-w-xs w-full mx-auto space-y-10">
          <div className="grid grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => setMuted((v) => !v)}
              className={`min-h-[56px] rounded-xl flex flex-col items-center justify-center gap-1.5 text-xs font-medium transition-colors ${
                muted ? 'bg-white text-slate-900' : 'bg-white/10 text-slate-200 hover:bg-white/15'
              }`}
            >
              <MicOff className="w-5 h-5" />
              <span>{muted ? t('fakeCallMuted') : t('fakeCallMute')}</span>
            </button>
            <button
              type="button"
              onClick={() => setSpeaker((v) => !v)}
              className={`min-h-[56px] rounded-xl flex flex-col items-center justify-center gap-1.5 text-xs font-medium transition-colors ${
                speaker ? 'bg-white text-slate-900' : 'bg-white/10 text-slate-200 hover:bg-white/15'
              }`}
            >
              <Volume2 className="w-5 h-5" />
              <span>{t('fakeCallSpeaker')}</span>
            </button>
          </div>
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => {
                safetyAudio.stopRingtone();
                onClose();
              }}
              aria-label={t('fakeCallEnd')}
              className="w-18 h-18 rounded-full bg-red-600 hover:bg-red-500 flex items-center justify-center transition-transform active:scale-95"
            >
              <PhoneOff className="w-7 h-7 text-white" />
            </button>
          </div>
        </div>
      ) : (
        <div className="max-w-xs w-full mx-auto flex items-center justify-between px-4 mb-4">
          <button
            type="button"
            onClick={() => {
              safetyAudio.stopRingtone();
              onClose();
            }}
            className="flex flex-col items-center gap-2 text-xs text-slate-300"
          >
            <span className="w-16 h-16 rounded-full bg-red-600 hover:bg-red-500 flex items-center justify-center transition-transform active:scale-95">
              <PhoneOff className="w-6 h-6 text-white" />
            </span>
            <span>{t('fakeCallDecline')}</span>
          </button>

          <button
            type="button"
            onClick={() => setAnswered(true)}
            className="flex flex-col items-center gap-2 text-xs text-slate-300"
          >
            <span className="w-16 h-16 rounded-full bg-emerald-600 hover:bg-emerald-500 flex items-center justify-center transition-transform active:scale-95">
              <Phone className="w-6 h-6 text-white" />
            </span>
            <span>{t('fakeCallAnswer')}</span>
          </button>
        </div>
      )}
    </div>
  );
}
