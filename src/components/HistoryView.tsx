import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import type {
  ActivityLogRecord,
  LocationShareRecord,
  SafetyCheckinRecord,
  SosAlertRecord,
} from '../types/safety';
import { formatMapsUrl, formatTimestamp } from '../utils/validation';
import { SafetyAnalyticsChart } from './SafetyAnalyticsChart';

interface HistoryViewProps {
  sosAlerts: SosAlertRecord[];
  checkins: SafetyCheckinRecord[];
  locationShares: LocationShareRecord[];
  activity: ActivityLogRecord[];
  onResolveAlert: (id: string, status: 'resolved' | 'false_alarm', note: string) => Promise<void>;
}

type HistoryTab = 'all' | 'sos' | 'checkins' | 'shares' | 'activity';

export function HistoryView({
  sosAlerts,
  checkins,
  locationShares,
  activity,
  onResolveAlert,
}: HistoryViewProps) {
  const { languageMeta, t } = useLanguage();
  const [tab, setTab] = useState<HistoryTab>('all');

  const showSos = tab === 'all' || tab === 'sos';
  const showCheckins = tab === 'all' || tab === 'checkins';
  const showShares = tab === 'all' || tab === 'shares';
  const showActivity = tab === 'all' || tab === 'activity';

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-white">{t('historyTitle')}</h1>
          <p className="text-sm text-slate-400 mt-1.5">
            {t('historySubtitle')}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#111A2E] border border-white/10 overflow-x-auto">
          {(
            [
              ['all', t('all')],
              ['sos', t('navSos')],
              ['checkins', t('navCheckin')],
              ['shares', t('navLocation')],
              ['activity', t('historyTabActivity')],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`min-h-[38px] px-3.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                tab === key ? 'bg-[#1C2742] text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Real 7-day activity chart (zero fake stats) */}
      <SafetyAnalyticsChart
        sosAlerts={sosAlerts}
        checkins={checkins}
        locationShares={locationShares}
        title={t('analyticsTitle')}
        emptyLabel={t('analyticsEmpty')}
        sosLabel={t('navSos')}
        checkinsLabel={t('navCheckin')}
        sharesLabel={t('navLocation')}
        locale={languageMeta.bcp47}
      />

      {showSos && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-white">
            {t('historySosAlerts', { count: sosAlerts.length })}
          </h2>
          {sosAlerts.length === 0 ? (
            <div className="abhaya-surface rounded-xl p-6 text-sm text-slate-400">
              {t('historyNoSos')}
            </div>
          ) : (
            <div className="divide-y divide-white/8 border-t border-b border-white/8">
              {sosAlerts.map((alert) => {
                const statusLabel =
                  alert.status === 'active'
                    ? t('historyStatusActive')
                    : alert.status === 'false_alarm'
                      ? t('historyStatusFalseAlarm')
                      : t('historyStatusResolved');
                return (
                  <div
                    key={alert.id}
                    className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <p className="text-sm font-semibold text-white">
                        {statusLabel} · {formatTimestamp(alert.createdAtMs, languageMeta.bcp47)}
                      </p>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {alert.addressNote || 'Emergency SOS triggered'}
                        {alert.contactsNotifiedCount > 0
                          ? ` · ${alert.contactsNotifiedCount} trusted contact(s) ready`
                          : ''}
                      </p>
                      {alert.resolutionNote && (
                        <p className="text-xs text-slate-400">Note: {alert.resolutionNote}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      {typeof alert.latitude === 'number' && typeof alert.longitude === 'number' && (
                        <a
                          href={formatMapsUrl(alert.latitude, alert.longitude)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-violet-300 hover:text-violet-200 inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <span>{t('historyViewPin')}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {alert.status === 'active' && (
                        <button
                          type="button"
                          onClick={() =>
                            void onResolveAlert(alert.id, 'resolved', 'Marked safe from history')
                          }
                          className="min-h-[38px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors"
                        >
                          {t('iAmSafe')}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {showCheckins && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-white">
            {t('historyCheckinsHeading', { count: checkins.length })}
          </h2>
          {checkins.length === 0 ? (
            <div className="abhaya-surface rounded-xl p-6 text-sm text-slate-400">
              {t('historyNoCheckins')}
            </div>
          ) : (
            <div className="divide-y divide-white/8 border-t border-b border-white/8">
              {checkins.map((chk) => (
                <div
                  key={chk.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-white">{chk.destination}</p>
                    <p className="text-xs text-slate-400 mt-0.5 capitalize">
                      {chk.transportMode} · {chk.durationMinutes} min · {chk.status}
                      {chk.buddyContactName ? ` · ${t('buddyPrefix')}: ${chk.buddyContactName}` : ''}
                    </p>
                  </div>
                  <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
                    {formatTimestamp(chk.createdAtMs, languageMeta.bcp47)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {showShares && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-white">
            {t('historySharesHeading', { count: locationShares.length })}
          </h2>
          {locationShares.length === 0 ? (
            <div className="abhaya-surface rounded-xl p-6 text-sm text-slate-400">
              {t('historyNoShares')}
            </div>
          ) : (
            <div className="divide-y divide-white/8 border-t border-b border-white/8">
              {locationShares.map((s) => (
                <div
                  key={s.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {s.label} · <span className="capitalize text-slate-300">{s.status}</span>
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                      {s.latitude.toFixed(5)}, {s.longitude.toFixed(5)} · ±{s.accuracy}m
                    </p>
                  </div>
                  <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
                    {formatTimestamp(s.createdAtMs, languageMeta.bcp47)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {showActivity && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-white">
            {t('historyActivityHeading', { count: activity.length })}
          </h2>
          {activity.length === 0 ? (
            <div className="abhaya-surface rounded-xl p-6 text-sm text-slate-400">
              {t('historyNoActivity')}
            </div>
          ) : (
            <div className="divide-y divide-white/8 border-t border-b border-white/8">
              {activity.map((item) => (
                <div
                  key={item.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-sm font-medium text-white">{item.title}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{item.detail}</p>
                  </div>
                  <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
                    {formatTimestamp(item.createdAtMs, languageMeta.bcp47)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
