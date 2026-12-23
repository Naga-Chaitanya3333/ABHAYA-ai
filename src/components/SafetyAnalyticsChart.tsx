import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  LocationShareRecord,
  SafetyCheckinRecord,
  SosAlertRecord,
} from '../types/safety';

interface SafetyAnalyticsChartProps {
  sosAlerts: SosAlertRecord[];
  checkins: SafetyCheckinRecord[];
  locationShares: LocationShareRecord[];
  title: string;
  emptyLabel: string;
  sosLabel?: string;
  checkinsLabel?: string;
  sharesLabel?: string;
  locale?: string;
}

export function SafetyAnalyticsChart({
  sosAlerts,
  checkins,
  locationShares,
  title,
  emptyLabel,
  sosLabel = 'SOS alerts',
  checkinsLabel = 'Check-ins',
  sharesLabel = 'Location shares',
  locale = 'en-IN',
}: SafetyAnalyticsChartProps) {
  const days: { key: string; label: string; sos: number; checkins: number; shares: number }[] = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const label = d.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
    days.push({ key, label, sos: 0, checkins: 0, shares: 0 });
  }

  const bucketKey = (ms: number) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  for (const a of sosAlerts) {
    const target = days.find((d) => d.key === bucketKey(a.createdAtMs));
    if (target) target.sos += 1;
  }
  for (const c of checkins) {
    const target = days.find((d) => d.key === bucketKey(c.createdAtMs));
    if (target) target.checkins += 1;
  }
  for (const s of locationShares) {
    const target = days.find((d) => d.key === bucketKey(s.createdAtMs));
    if (target) target.shares += 1;
  }

  const totalCount = days.reduce((sum, d) => sum + d.sos + d.checkins + d.shares, 0);

  return (
    <section className="abhaya-surface rounded-2xl p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-white">{title}</h2>
        <div className="flex items-center gap-4 text-xs text-slate-400">
          <span>{sosLabel}</span>
          <span>{checkinsLabel}</span>
          <span>{sharesLabel}</span>
        </div>
      </div>

      {totalCount === 0 ? (
        <div className="py-10 text-center text-sm text-slate-400">{emptyLabel}</div>
      ) : (
        <div className="w-full h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={days} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: '#94A3B8', fontSize: 11 }}
                axisLine={{ stroke: 'rgba(148,163,184,0.2)' }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: '#94A3B8', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#131C31',
                  borderColor: 'rgba(148,163,184,0.25)',
                  borderRadius: '10px',
                  fontSize: '12px',
                  color: '#F8FAFC',
                }}
              />
              <Bar dataKey="checkins" name={checkinsLabel} fill="#8B5CF6" radius={[4, 4, 0, 0]} />
              <Bar dataKey="shares" name={sharesLabel} fill="#0EA5E9" radius={[4, 4, 0, 0]} />
              <Bar dataKey="sos" name={sosLabel} fill="#EF4444" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
