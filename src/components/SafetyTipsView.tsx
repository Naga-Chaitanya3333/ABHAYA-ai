import { ChevronDown, Phone } from 'lucide-react';
import { useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { INDIA_HELPLINES, SAFETY_TIPS } from '../data/indiaData';
import { toTelHref } from '../utils/validation';

export function SafetyTipsView() {
  const { t } = useLanguage();
  const [filter, setFilter] = useState<'all' | 'commute' | 'travel' | 'legal' | 'digital' | 'elder'>('all');
  const [openId, setOpenId] = useState<string>(SAFETY_TIPS[0].id);

  const visibleTips =
    filter === 'all' ? SAFETY_TIPS : SAFETY_TIPS.filter((tip) => tip.category === filter);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-white">
            {t('safetyTitle')}
          </h1>
          <p className="text-sm text-slate-400 mt-1.5 max-w-2xl">
            {t('safetySubtitle')}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#111A2E] border border-white/10 overflow-x-auto">
          {(
            [
              ['all', t('all')],
              ['commute', t('safetyCatCommute')],
              ['travel', t('safetyCatTravel')],
              ['legal', t('safetyCatLegal')],
              ['digital', t('safetyCatDigital')],
              ['elder', t('safetyCatElders')],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`min-h-[38px] px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                filter === key
                  ? 'bg-[#1C2742] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 divide-y divide-white/10 border-t border-b border-white/10">
          {visibleTips.map((tip) => {
            const isOpen = openId === tip.id;
            return (
              <article key={tip.id} className="py-5">
                <button
                  type="button"
                  onClick={() => setOpenId(isOpen ? '' : tip.id)}
                  className="w-full flex items-start justify-between gap-4 text-start"
                >
                  <div>
                    <p className="text-xs text-violet-300 capitalize mb-1">{tip.category}</p>
                    <h2 className="text-lg font-semibold text-white">{tip.title}</h2>
                    <p className="text-sm text-slate-400 mt-1">{tip.summary}</p>
                  </div>
                  <ChevronDown
                    className={`w-5 h-5 text-slate-400 shrink-0 mt-1 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <ul className="mt-4 space-y-2.5 ps-4 text-sm text-slate-200 leading-relaxed list-disc marker:text-violet-400">
                    {tip.steps.map((step, idx) => (
                      <li key={idx}>{step}</li>
                    ))}
                  </ul>
                )}
              </article>
            );
          })}
        </div>

        <aside className="lg:col-span-4 abhaya-surface rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-white">{t('safetyKeyHelplines')}</h3>
          <div className="divide-y divide-white/8">
            {INDIA_HELPLINES.slice(0, 6).map((line) => (
              <div key={line.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white truncate">{line.name}</p>
                  <p className="text-[11px] text-slate-400">{line.availability}</p>
                </div>
                <a
                  href={toTelHref(line.number)}
                  className="min-h-[36px] px-3 rounded-lg bg-white/8 hover:bg-red-600 text-xs font-mono tabular-nums text-white inline-flex items-center gap-1.5 shrink-0 transition-colors"
                >
                  <Phone className="w-3 h-3" />
                  <span>{line.number}</span>
                </a>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
