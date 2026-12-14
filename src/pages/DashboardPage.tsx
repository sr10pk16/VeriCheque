import { ArrowUpRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { StatusText } from '../components/StatusText.tsx';
import { authFetch } from '../lib/firebase.ts';
import type { DashboardPayload } from '../types.ts';

interface DashboardPageProps {
  onOpenCase: (caseId: string) => void;
  onOpenExplorer: (statusFilter?: string) => void;
}

export function DashboardPage({
  onOpenCase,
  onOpenExplorer,
}: DashboardPageProps) {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hoveredDay, setHoveredDay] = useState<number | null>(null);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    authFetch('/api/dashboard')
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to load dashboard');
        return (await res.json()) as DashboardPayload;
      })
      .then((payload) => {
        if (mounted) {
          setData(payload);
          setError(null);
        }
      })
      .catch((err) => {
        if (mounted)
          setError(err instanceof Error ? err.message : 'Unable to load dashboard');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 animate-pulse rounded-xl border border-slate-200 bg-slate-100/70 dark:border-slate-800 dark:bg-slate-900/60"
            />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-slate-100/70 dark:border-slate-800 dark:bg-slate-900/60" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-300 bg-red-50 p-6 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
        {error ?? 'Dashboard data unavailable.'}
      </div>
    );
  }

  const { kpis, dailyTrends, fraudCategories, riskDistribution, recentEscalations } =
    data;

  const maxDailyTotal = Math.max(
    1,
    ...dailyTrends.map((d) => d.clean + d.fraud + d.falsePositive),
  );
  const maxCatCount = Math.max(1, ...fraudCategories.map((c) => c.count));
  const maxRiskCount = Math.max(1, ...riskDistribution.map((r) => r.count));

  const kpiCards = [
    {
      label: 'Total Cheques Processed',
      value: kpis.totalProcessed.toLocaleString(),
      sub: `${kpis.duplicateCount} duplicates intercepted`,
      onClick: () => onOpenExplorer('all'),
    },
    {
      label: 'Fraud Detected',
      value: `${kpis.fraudDetectedCount.toLocaleString()} (${kpis.fraudRatePct}%)`,
      sub: 'True positives + active alerts',
      accent: 'text-red-600 dark:text-red-400',
      onClick: () => onOpenExplorer('true_positive'),
    },
    {
      label: 'Fraud Value Prevented',
      value: `$${kpis.fraudValuePrevented.toLocaleString('en-US', {
        maximumFractionDigits: 0,
      })}`,
      sub: 'Cumulative blocked exposure',
      accent: 'text-emerald-600 dark:text-emerald-400',
      onClick: () => onOpenExplorer('true_positive'),
    },
    {
      label: 'False Positive Rate',
      value: `${kpis.falsePositiveRatePct}%`,
      sub: 'Share of AI escalations cleared',
      accent: 'text-amber-600 dark:text-amber-400',
      onClick: () => onOpenExplorer('false_positive'),
    },
    {
      label: 'True Positive Precision',
      value: `${kpis.truePositivePrecisionPct}%`,
      sub: 'Verified analyst adjudication',
      onClick: () => onOpenExplorer('true_positive'),
    },
    {
      label: 'Pending Analyst Reviews',
      value: kpis.pendingReviews.toLocaleString(),
      sub: 'Awaiting human sign-off',
      accent: 'text-sky-600 dark:text-sky-400',
      onClick: () => onOpenExplorer('fraud'),
    },
  ];

  return (
    <div className="space-y-8">
      {/* KPI Strip */}
      <section aria-label="Executive metrics">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {kpiCards.map((card) => (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className="glass-surface group flex flex-col justify-between rounded-xl border border-slate-200 p-4 text-left transition-colors hover:border-sky-500/60 dark:border-slate-800 dark:hover:border-sky-500/50"
            >
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {card.label}
              </span>
              <span
                className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${
                  card.accent ?? 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {card.value}
              </span>
              <span className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                {card.sub}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Primary Charts Row */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* 14-day Volume Trend */}
        <div className="glass-surface rounded-xl border border-slate-200 p-5 dark:border-slate-800 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Clearing Volume & Fraud Trend (14 Days)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Daily distribution of clean instruments, confirmed/pending fraud, and false positives
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
                Clean
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-red-500" />
                Fraud
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
                False Positive
              </span>
            </div>
          </div>

          <div className="mt-5">
            <div className="relative h-56 w-full">
              <svg
                viewBox="0 0 700 200"
                className="h-full w-full overflow-visible"
                role="img"
                aria-label="14 day cheque clearing volume chart"
              >
                {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                  const y = 175 - t * 155;
                  const val = Math.round(t * maxDailyTotal);
                  return (
                    <g key={t}>
                      <line
                        x1="36"
                        y1={y}
                        x2="690"
                        y2={y}
                        stroke="currentColor"
                        className="text-slate-200 dark:text-slate-800"
                        strokeDasharray="3 3"
                      />
                      <text
                        x="28"
                        y={y + 4}
                        textAnchor="end"
                        className="fill-slate-400 text-[10px] font-mono tabular-nums"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {dailyTrends.map((d, idx) => {
                  const slotW = (690 - 44) / dailyTrends.length;
                  const barW = Math.min(26, slotW * 0.56);
                  const x = 44 + idx * slotW + (slotW - barW) / 2;
                  const hClean = (d.clean / maxDailyTotal) * 155;
                  const hFp = (d.falsePositive / maxDailyTotal) * 155;
                  const hFraud = (d.fraud / maxDailyTotal) * 155;

                  const yClean = 175 - hClean;
                  const yFp = yClean - hFp;
                  const yFraud = yFp - hFraud;

                  return (
                    <g
                      key={d.date}
                      onMouseEnter={() => setHoveredDay(idx)}
                      onMouseLeave={() => setHoveredDay(null)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={x - 4}
                        y={15}
                        width={barW + 8}
                        height={165}
                        fill={hoveredDay === idx ? 'rgba(148,163,184,0.08)' : 'transparent'}
                        rx="4"
                      />
                      {hClean > 0 && (
                        <rect
                          x={x}
                          y={yClean}
                          width={barW}
                          height={hClean}
                          fill="#10b981"
                          rx="2"
                        />
                      )}
                      {hFp > 0 && (
                        <rect
                          x={x}
                          y={yFp}
                          width={barW}
                          height={hFp}
                          fill="#f59e0b"
                        />
                      )}
                      {hFraud > 0 && (
                        <rect
                          x={x}
                          y={yFraud}
                          width={barW}
                          height={hFraud}
                          fill="#ef4444"
                          rx="2"
                        />
                      )}
                      <text
                        x={x + barW / 2}
                        y={192}
                        textAnchor="middle"
                        className="fill-slate-400 text-[9.5px] font-mono tabular-nums"
                      >
                        {d.date.slice(5)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
            <div className="mt-2 h-5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {hoveredDay !== null && dailyTrends[hoveredDay] ? (
                <span>
                  {dailyTrends[hoveredDay].date} · Clean: {dailyTrends[hoveredDay].clean} ·
                  Fraud: {dailyTrends[hoveredDay].fraud} · False Positive:{' '}
                  {dailyTrends[hoveredDay].falsePositive}
                </span>
              ) : (
                <span>Hover any daily bar to inspect exact clearing breakdown.</span>
              )}
            </div>
          </div>
        </div>

        {/* Fraud Category & Risk Distribution */}
        <div className="space-y-6 lg:col-span-5">
          <div className="glass-surface rounded-xl border border-slate-200 p-5 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Fraud Category Breakdown
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Confirmed and escalated anomalies by forensic vector
            </p>
            <div className="mt-4 space-y-3">
              {fraudCategories.map((cat) => (
                <div key={cat.category} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {cat.category}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {cat.count}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-red-500 transition-all duration-300"
                      style={{
                        width: `${Math.max(4, Math.round((cat.count / maxCatCount) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="glass-surface rounded-xl border border-slate-200 p-5 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              AI Risk Score Distribution
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Histogram across 0–100 model confidence bands
            </p>
            <div className="mt-4 grid grid-cols-5 items-end gap-3 h-28 pt-2">
              {riskDistribution.map((bucket, idx) => {
                const pct = Math.max(8, Math.round((bucket.count / maxRiskCount) * 100));
                const barColor =
                  idx >= 4
                    ? 'bg-red-500'
                    : idx === 3
                      ? 'bg-amber-500'
                      : 'bg-sky-500';
                return (
                  <div key={bucket.range} className="flex h-full flex-col items-center justify-end gap-1.5">
                    <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      {bucket.count}
                    </span>
                    <div className="flex w-full flex-1 items-end">
                      <div
                        className={`w-full rounded-t-md ${barColor}`}
                        style={{ height: `${pct}%` }}
                      />
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                      {bucket.range}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Recent High-Risk Escalations */}
      <section className="glass-surface rounded-xl border border-slate-200 p-5 dark:border-slate-800">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Recent Fraud Escalations
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Latest flagged instruments ready for visual bounding-box inspection
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenExplorer('fraud')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <span>Explore All Cases</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 pr-4">Case ID</th>
                <th className="py-2.5 pr-4">Cheque #</th>
                <th className="py-2.5 pr-4">Payee</th>
                <th className="py-2.5 pr-4">Vector</th>
                <th className="py-2.5 pr-4 text-right">Amount</th>
                <th className="py-2.5 pr-4 text-right">Risk Score</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
              {recentEscalations.map((item) => (
                <tr
                  key={item.caseId}
                  className="transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/40"
                >
                  <td className="py-2.5 pr-4 font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                    {item.caseId}
                    {item.isDuplicate && (
                      <span className="ml-2 text-[11px] font-sans text-red-500">
                        · Duplicate
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                    {item.chequeNumber}
                  </td>
                  <td className="py-2.5 pr-4 text-xs text-slate-700 dark:text-slate-200">
                    {item.payeeName}
                  </td>
                  <td className="py-2.5 pr-4 text-xs text-slate-500 dark:text-slate-400">
                    {item.fraudCategory}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100">
                    ${item.numericAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono text-xs font-semibold tabular-nums text-red-600 dark:text-red-400">
                    {Math.round(item.fraudScore * 100)}
                  </td>
                  <td className="py-2.5 pr-4">
                    <StatusText status={item.finalStatus} />
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => onOpenCase(item.caseId)}
                      className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400 whitespace-nowrap"
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
