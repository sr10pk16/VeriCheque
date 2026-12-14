import { ArrowDownUp, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { StatusText } from '../components/StatusText.tsx';
import { authFetch } from '../lib/firebase.ts';
import type { ChequeCase } from '../types.ts';

interface AnalyticsPageProps {
  initialStatusFilter?: string;
  onOpenCase: (caseId: string) => void;
}

export function AnalyticsPage({
  initialStatusFilter = 'all',
  onOpenCase,
}: AnalyticsPageProps) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(initialStatusFilter);
  const [category, setCategory] = useState('all');
  const [branch, setBranch] = useState('all');
  const [reviewer, setReviewer] = useState('all');
  const [minRisk, setMinRisk] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [duplicatesOnly, setDuplicatesOnly] = useState(false);
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<ChequeCase[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [branches, setBranches] = useState<string[]>([]);
  const [reviewers, setReviewers] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setStatus(initialStatusFilter);
    setPage(1);
  }, [initialStatusFilter]);

  const fetchCases = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: '15',
        sortBy,
        sortDir,
      });
      if (search.trim()) params.set('search', search.trim());
      if (status !== 'all') params.set('status', status);
      if (category !== 'all') params.set('category', category);
      if (branch !== 'all') params.set('branch', branch);
      if (reviewer !== 'all') params.set('reviewer', reviewer);
      if (minRisk) params.set('minRisk', minRisk);
      if (minAmount) params.set('minAmount', minAmount);
      if (maxAmount) params.set('maxAmount', maxAmount);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      if (duplicatesOnly) params.set('duplicatesOnly', 'true');

      const res = await authFetch(`/api/cases?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to load case explorer');
      const payload = await res.json();
      setRows(payload.cases ?? []);
      setTotal(payload.total ?? 0);
      setTotalPages(payload.totalPages ?? 1);
      setBranches(payload.filterOptions?.branches ?? []);
      setReviewers(payload.filterOptions?.reviewers ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load cases');
    } finally {
      setLoading(false);
    }
  }, [
    page,
    sortBy,
    sortDir,
    search,
    status,
    category,
    branch,
    reviewer,
    minRisk,
    minAmount,
    maxAmount,
    dateFrom,
    dateTo,
    duplicatesOnly,
  ]);

  useEffect(() => {
    fetchCases();
  }, [fetchCases]);

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
    setPage(1);
  };

  const resetFilters = () => {
    setSearch('');
    setStatus('all');
    setCategory('all');
    setBranch('all');
    setReviewer('all');
    setMinRisk('');
    setMinAmount('');
    setMaxAmount('');
    setDateFrom('');
    setDateTo('');
    setDuplicatesOnly(false);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      {/* Multi-Dimensional Filter Panel */}
      <section className="glass-surface rounded-xl border border-slate-200 p-5 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Granular Analytics & Case Explorer
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Filter {total.toLocaleString()} archived clearing records across risk, classification, branch, and reviewer
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setDuplicatesOnly((v) => !v);
                setPage(1);
              }}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                duplicatesOnly
                  ? 'border-red-500 bg-red-500/10 text-red-600 dark:text-red-400'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              Duplicates Only
            </button>
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Reset Filters
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Case ID, Cheque #, Payee..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by status"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="all">All Statuses</option>
            <option value="fraud">Fraud / Pending Review</option>
            <option value="true_positive">True Positive</option>
            <option value="false_positive">False Positive</option>
            <option value="legitimate">Legitimate / Clean</option>
          </select>

          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by fraud category"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="all">All Categories</option>
            <option value="Amount Alteration">Amount Alteration</option>
            <option value="Signature Forgery">Signature Forgery</option>
            <option value="Counterfeit Template">Counterfeit Template</option>
            <option value="Duplicate Deposit">Duplicate Deposit</option>
            <option value="MICR Tampering">MICR Tampering</option>
            <option value="Scan Noise / High Value">Scan Noise / High Value</option>
            <option value="None">None (Clean)</option>
          </select>

          <select
            value={branch}
            onChange={(e) => {
              setBranch(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by branch"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="all">All Branches</option>
            {branches.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          <select
            value={reviewer}
            onChange={(e) => {
              setReviewer(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by reviewer"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="all">All Reviewers</option>
            {reviewers.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>

          <input
            type="number"
            min="0"
            max="100"
            value={minRisk}
            onChange={(e) => {
              setMinRisk(e.target.value);
              setPage(1);
            }}
            placeholder="Min Risk (0-100)"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 tabular-nums"
          />

          <input
            type="number"
            min="0"
            value={minAmount}
            onChange={(e) => {
              setMinAmount(e.target.value);
              setPage(1);
            }}
            placeholder="Min Amount ($)"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 tabular-nums"
          />

          <input
            type="number"
            min="0"
            value={maxAmount}
            onChange={(e) => {
              setMaxAmount(e.target.value);
              setPage(1);
            }}
            placeholder="Max Amount ($)"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 tabular-nums"
          />

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            aria-label="Date from"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 tabular-nums"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            aria-label="Date to"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 tabular-nums"
          />
        </div>
      </section>

      {/* Case Data Grid */}
      <section className="glass-surface rounded-xl border border-slate-200 p-5 dark:border-slate-800">
        {error && (
          <div className="mb-4 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 pr-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('caseId')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    <span>Case ID</span>
                    <ArrowDownUp className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2.5 pr-4">Cheque #</th>
                <th className="py-2.5 pr-4">Payee</th>
                <th className="py-2.5 pr-4">Branch</th>
                <th className="py-2.5 pr-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('numericAmount')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    <span>Amount</span>
                    <ArrowDownUp className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2.5 pr-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('fraudScore')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    <span>Risk</span>
                    <ArrowDownUp className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2.5 pr-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('finalStatus')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    <span>Status</span>
                    <ArrowDownUp className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2.5 pr-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('createdAt')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    <span>Detected</span>
                    <ArrowDownUp className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
              {loading ? (
                Array.from({ length: 8 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={9} className="py-3">
                      <div className="h-5 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                    </td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="py-10 text-center text-xs text-slate-500 dark:text-slate-400"
                  >
                    No cheque cases match the active filter criteria.
                  </td>
                </tr>
              ) : (
                rows.map((c) => {
                  const score100 = Math.round(c.fraudScore * 100);
                  return (
                    <tr
                      key={c.caseId}
                      className="transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-2.5 pr-4 font-mono text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {c.caseId}
                        {c.isDuplicate && (
                          <span className="ml-2 text-[11px] font-sans text-red-500">
                            · Duplicate
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                        {c.chequeNumber}
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-700 dark:text-slate-200 max-w-[180px] truncate">
                        {c.payeeName}
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-500 dark:text-slate-400 max-w-[170px] truncate">
                        {c.bankBranch}
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100">
                        ${c.numericAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </td>
                      <td
                        className={`py-2.5 pr-4 text-right font-mono text-xs font-semibold tabular-nums ${
                          score100 >= 75
                            ? 'text-red-600 dark:text-red-400'
                            : score100 >= 50
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {score100}
                      </td>
                      <td className="py-2.5 pr-4">
                        <StatusText status={c.finalStatus} />
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {new Date(c.createdAt).toISOString().slice(0, 10)}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenCase(c.caseId)}
                          className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400 whitespace-nowrap"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span className="tabular-nums">
            Page {page} of {totalPages} · {total.toLocaleString()} matching cases
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 font-medium text-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 font-medium text-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
