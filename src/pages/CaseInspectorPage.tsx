import {
  ArrowLeft,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ChequeImage } from '../components/ChequeImage.tsx';
import { formatStatusLabel, StatusText } from '../components/StatusText.tsx';
import { authFetch } from '../lib/firebase.ts';
import type { AuditLogEntry, CaseStatus, ChequeCase } from '../types.ts';

interface CaseInspectorPageProps {
  caseId: string;
  onBack: () => void;
  onOpenCase: (caseId: string) => void;
}

export function CaseInspectorPage({
  caseId,
  onBack,
  onOpenCase,
}: CaseInspectorPageProps) {
  const [caseData, setCaseData] = useState<ChequeCase | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'side_by_side' | 'annotated' | 'original'>(
    'side_by_side',
  );
  const [zoom, setZoom] = useState(1);

  const [overrideStatus, setOverrideStatus] = useState<CaseStatus>('true_positive');
  const [explanation, setExplanation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadCase = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(`/api/cases/${encodeURIComponent(caseId)}`);
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `Failed to load case ${caseId}`);
      }
      const payload = await res.json();
      setCaseData(payload.caseData);
      setAuditLogs(payload.auditLogs ?? []);
      setOverrideStatus(payload.caseData.finalStatus);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load case');
    } finally {
      setLoading(false);
    }
  }, [caseId]);

  useEffect(() => {
    loadCase();
  }, [loadCase]);

  const handleOverrideSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!explanation.trim() || explanation.trim().length < 5) {
      setFeedback({
        type: 'error',
        text: 'Please provide an audit explanation note (at least 5 characters).',
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await authFetch(
        `/api/cases/${encodeURIComponent(caseId)}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            newStatus: overrideStatus,
            explanation: explanation.trim(),
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Override failed');

      setExplanation('');
      setFeedback({
        type: 'success',
        text: `Status updated to ${formatStatusLabel(overrideStatus)} and logged to audit trail.`,
      });
      await loadCase();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update status',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-80 animate-pulse rounded-xl border border-slate-200 bg-slate-100/70 dark:border-slate-800 dark:bg-slate-900/60" />
        <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-slate-100/70 dark:border-slate-800 dark:bg-slate-900/60" />
      </div>
    );
  }

  if (error || !caseData) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Case Explorer</span>
        </button>
        <div className="rounded-xl border border-red-300 bg-red-50 p-6 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error ?? 'Case not found.'}
        </div>
      </div>
    );
  }

  const score100 = Math.round(caseData.fraudScore * 100);
  const insights = caseData.insights ?? [];
  const boxes = caseData.boundingBoxes ?? [];

  return (
    <div className="space-y-6">
      {/* Top Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>
          <div>
            <div className="flex items-center gap-3">
              <h2 className="font-mono text-lg font-bold text-slate-900 dark:text-slate-100">
                {caseData.caseId}
              </h2>
              <StatusText status={caseData.finalStatus} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Cheque #{caseData.chequeNumber} · {caseData.bankBranch} · Risk Score{' '}
              <span className="font-mono font-semibold tabular-nums">{score100}/100</span>
            </p>
          </div>
        </div>

        {/* Viewer Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
            {(
              [
                ['side_by_side', 'Side-by-Side'],
                ['annotated', 'AI Annotated'],
                ['original', 'Original Scan'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setViewMode(key)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === key
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
              aria-label="Zoom out"
              className="p-1 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="w-10 text-center font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
              {zoom}x
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
              aria-label="Zoom in"
              className="p-1 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              aria-label="Reset zoom"
              className="p-1 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Duplicate Warning Banner */}
      {caseData.isDuplicate && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
          <span>
            Duplicate Deposit Match: Perceptual dHash matches archived instrument{' '}
            <strong className="font-mono">{caseData.duplicateOfCaseId}</strong>.
          </span>
          {caseData.duplicateOfCaseId && (
            <button
              type="button"
              onClick={() => onOpenCase(caseData.duplicateOfCaseId!)}
              className="font-semibold underline"
            >
              Open Original Case
            </button>
          )}
        </div>
      )}

      {/* Visual Cheque Viewer */}
      <section className="glass-surface rounded-xl border border-slate-200 p-5 dark:border-slate-800">
        <div
          className={`grid gap-5 ${
            viewMode === 'side_by_side' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {(viewMode === 'side_by_side' || viewMode === 'original') && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Original Cheque Scan
                </span>
                <span className="font-mono">dHash: {caseData.imageHash}</span>
              </div>
              <div className="overflow-auto rounded-lg border border-slate-200 bg-slate-950/30 p-2 dark:border-slate-800">
                <div
                  className="origin-top-left transition-transform duration-150"
                  style={{ transform: `scale(${zoom})`, width: `${100 / 1}%` }}
                >
                  <ChequeImage
                    src={caseData.originalImageUrl || `/api/cheque-images/${caseData.originalImagePath}`}
                    alt={`Original cheque ${caseData.caseId}`}
                  />
                </div>
              </div>
            </div>
          )}

          {(viewMode === 'side_by_side' || viewMode === 'annotated') && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium text-red-600 dark:text-red-400">
                  AI-Annotated Forensics Overlay ({boxes.length} region{boxes.length === 1 ? '' : 's'})
                </span>
                <span>Red Bounding Boxes</span>
              </div>
              <div className="overflow-auto rounded-lg border border-slate-200 bg-slate-950/30 p-2 dark:border-slate-800">
                <div
                  className="origin-top-left transition-transform duration-150"
                  style={{ transform: `scale(${zoom})` }}
                >
                  <ChequeImage
                    src={caseData.annotatedImageUrl || `/api/cheque-images/${caseData.annotatedImagePath}`}
                    alt={`Annotated cheque ${caseData.caseId}`}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Details + AI Insights + Flag Override */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Structured Metadata */}
        <div className="glass-surface rounded-xl border border-slate-200 p-5 dark:border-slate-800 lg:col-span-5">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Extracted Instrument Fields
          </h3>
          <dl className="mt-4 divide-y divide-slate-200/70 text-xs dark:divide-slate-800/70">
            {[
              ['Payee Name', caseData.payeeName],
              [
                'Numeric Amount',
                `$${caseData.numericAmount.toLocaleString('en-US', {
                  minimumFractionDigits: 2,
                })}`,
              ],
              ['Written Amount', caseData.writtenAmount],
              ['Account Number', caseData.accountNumber],
              ['Customer', `${caseData.customerName} (${caseData.customerId})`],
              ['Cheque Number', caseData.chequeNumber],
              ['Issue Date', caseData.chequeDate],
              ['MICR Code', caseData.micrCode],
              ['Fraud Category', caseData.fraudCategory],
              ['Ingestion Source', caseData.ingestionSource],
              ['Last Reviewer', caseData.reviewerName || 'Pending Review'],
            ].map(([label, val]) => (
              <div key={label} className="flex items-start justify-between gap-4 py-2.5">
                <dt className="text-slate-500 dark:text-slate-400 shrink-0">{label}</dt>
                <dd className="text-right font-mono text-slate-900 dark:text-slate-100 break-all">
                  {val}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        {/* AI Insights & Flag Override */}
        <div className="space-y-6 lg:col-span-7">
          <div className="glass-surface rounded-xl border border-slate-200 p-5 dark:border-slate-800">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              AI Insights & Discrepancy Regions
            </h3>
            <div className="mt-4 space-y-3">
              {insights.map((ins, i) => (
                <div
                  key={i}
                  className="rounded-lg border border-slate-200/80 p-3 dark:border-slate-800"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {ins.signal}
                    </span>
                    <span
                      className={`font-mono tabular-nums ${
                        ins.severity === 'high'
                          ? 'text-red-600 dark:text-red-400'
                          : ins.severity === 'medium'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {ins.severity.toUpperCase()} · {Math.round(ins.confidence * 100)}% conf.
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {ins.explanation}
                  </p>
                </div>
              ))}

              {boxes.length > 0 && (
                <div className="pt-2">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Localized Bounding Boxes ([ymin, xmin, ymax, xmax] / 1000)
                  </p>
                  <div className="mt-2 space-y-1.5">
                    {boxes.map((b, idx) => (
                      <div
                        key={idx}
                        className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300"
                      >
                        <span>
                          <strong className="text-red-600 dark:text-red-400">{b.label}</strong> —{' '}
                          {b.reason}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-slate-500">
                          [{b.ymin}, {b.xmin}, {b.ymax}, {b.xmax}]
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Interactive Flag Override */}
          <form
            onSubmit={handleOverrideSubmit}
            className="glass-surface rounded-xl border border-slate-200 p-5 dark:border-slate-800"
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Analyst Adjudication & Flag Override
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Changes persist to Cloud SQL immediately with a timestamped audit entry.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="override-status"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Classification Status
                </label>
                <select
                  id="override-status"
                  value={overrideStatus}
                  onChange={(e) => setOverrideStatus(e.target.value as CaseStatus)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="fraud">Fraud / Pending Review</option>
                  <option value="true_positive">True Positive (Confirmed Fraud)</option>
                  <option value="false_positive">False Positive (Cleared)</option>
                  <option value="legitimate">Legitimate (Clean)</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-500 disabled:opacity-50"
                >
                  {submitting ? 'Saving Override...' : 'Save Classification Override'}
                </button>
              </div>
            </div>

            <div className="mt-3">
              <label
                htmlFor="override-note"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Mandatory Audit Explanation
              </label>
              <textarea
                id="override-note"
                rows={2}
                value={explanation}
                onChange={(e) => setExplanation(e.target.value)}
                placeholder="Document verification callback, signature match outcome, or forensic rationale..."
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            {feedback && (
              <p
                className={`mt-3 text-xs font-medium ${
                  feedback.type === 'success'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {feedback.text}
              </p>
            )}
          </form>
        </div>
      </section>

      {/* Audit Trail */}
      <section className="glass-surface rounded-xl border border-slate-200 p-5 dark:border-slate-800">
        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Case Audit Trail
        </h3>
        {auditLogs.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            No manual status overrides recorded yet for this instrument.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 pr-4">Timestamp</th>
                  <th className="py-2 pr-4">Reviewer</th>
                  <th className="py-2 pr-4">Transition</th>
                  <th className="py-2">Audit Explanation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {new Date(log.changedAt).toISOString().replace('T', ' ').slice(0, 19)}
                    </td>
                    <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {log.changedByName}
                    </td>
                    <td className="py-2.5 pr-4 whitespace-nowrap text-slate-600 dark:text-slate-300">
                      {formatStatusLabel(log.previousStatus)} → {formatStatusLabel(log.newStatus)}
                    </td>
                    <td className="py-2.5 text-slate-700 dark:text-slate-200">
                      {log.explanation}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
