import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FolderSearch,
  KeyRound,
  Settings,
  Terminal,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ChequeImage } from '../components/ChequeImage.tsx';
import { formatStatusLabel, StatusText } from '../components/StatusText.tsx';
import { authFetch } from '../lib/firebase.ts';
import type { CaseStatus, ChequeCase, DbUser } from '../types.ts';

interface AdminPortalPageProps {
  onOpenCase: (caseId: string) => void;
}

interface AnalyzedResultView {
  caseId: string;
  chequeNumber: string;
  payeeName: string;
  numericAmount: number;
  writtenAmount: string;
  fraudScore: number;
  aiPrediction: string;
  finalStatus: string;
  fraudCategory: string;
  isDuplicate: boolean;
  duplicateOfCaseId: string | null;
  originalImageUrl: string;
  annotatedImageUrl: string;
  processingTimeMs: number;
  insights: Array<{
    signal: string;
    severity: string;
    confidence: number;
    explanation: string;
  }>;
  boundingBoxes: Array<{
    label: string;
    reason: string;
    severity: string;
    ymin: number;
    xmin: number;
    ymax: number;
    xmax: number;
  }>;
}

interface BatchScanSummary {
  scannedDirectory: string;
  totalScanned: number;
  duplicatesDetected: number;
  fraudCount: number;
  cleanCount: number;
  autoSaved: boolean;
  results: Array<AnalyzedResultView & { fileName: string }>;
}

export function AdminPortalPage({ onOpenCase }: AdminPortalPageProps) {
  const [tab, setTab] = useState<'upload' | 'batch' | 'api' | 'config'>('upload');

  // Option 1: Single Cheque Upload
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [demoSampleFiles, setDemoSampleFiles] = useState<string[]>([]);
  const [selectedSample, setSelectedSample] = useState('');
  const [customerMetaJson, setCustomerMetaJson] = useState(
    '{\n  "customer_id": "CUST-88410",\n  "account_age_days": 940,\n  "avg_cheque_amount": 3200,\n  "payee_history": "Recurring Vendor"\n}',
  );
  const [saveSingleToDb, setSaveSingleToDb] = useState(true);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadResult, setUploadResult] = useState<AnalyzedResultView | null>(null);

  // Option 2: Batch Folder Scan
  const [folderPath, setFolderPath] = useState('data/incoming_cheques');
  const [batchAutoSave, setBatchAutoSave] = useState(true);
  const [batchMaxFiles, setBatchMaxFiles] = useState(11);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [batchSummary, setBatchSummary] = useState<BatchScanSummary | null>(null);
  const [showBatchAlertModal, setShowBatchAlertModal] = useState(false);

  // Option 3: API Integration & Playground
  const [rotatedApiKey, setRotatedApiKey] = useState<string | null>(null);
  const [apiKeyBusy, setApiKeyBusy] = useState(false);
  const [apiTestBusy, setApiTestBusy] = useState(false);
  const [apiTestSample, setApiTestSample] = useState('');
  const [apiTestResponse, setApiTestResponse] = useState<string | null>(null);
  const [apiLogsList, setApiLogsList] = useState<
    Array<{
      id: number;
      requestId: string;
      caseId: string | null;
      clientIp: string;
      endpoint: string;
      statusCode: number;
      processingTimeMs: number;
      createdAt: string;
    }>
  >([]);
  const [copiedSnippet, setCopiedSnippet] = useState<string | null>(null);

  // Option 4: Config, Users & Direct Case Override
  const [settingsMap, setSettingsMap] = useState<Record<string, string>>({});
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);
  const [usersList, setUsersList] = useState<DbUser[]>([]);
  const [newUsername, setNewUsername] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<'analyst' | 'admin'>('analyst');
  const [overrideSearchId, setOverrideSearchId] = useState('CHK-2026-0001');
  const [overrideTargetCase, setOverrideTargetCase] = useState<ChequeCase | null>(null);
  const [overrideStatus, setOverrideStatus] = useState<CaseStatus>('true_positive');
  const [overrideNote, setOverrideNote] = useState('');
  const [overrideFeedback, setOverrideFeedback] = useState<string | null>(null);
  const [seedBusy, setSeedBusy] = useState(false);

  const loadSamples = useCallback(async () => {
    try {
      const res = await authFetch('/api/admin/demo-samples');
      if (res.ok) {
        const data = await res.json();
        const files = (data.files ?? []) as string[];
        setDemoSampleFiles(files);
        if (files.length > 0) {
          setSelectedSample((prev) => prev || files[0]);
          setApiTestSample((prev) => prev || files[0]);
        }
      }
    } catch {
      // Ignore non-fatal sample list error
    }
  }, []);

  const loadConfigAndUsers = useCallback(async () => {
    try {
      const [sRes, uRes, lRes] = await Promise.all([
        authFetch('/api/admin/settings'),
        authFetch('/api/admin/users'),
        authFetch('/api/admin/api-logs'),
      ]);
      if (sRes.ok) {
        const sData = await sRes.json();
        const map: Record<string, string> = {};
        for (const row of sData.settings ?? []) {
          map[row.settingKey] = row.settingValue;
        }
        setSettingsMap(map);
      }
      if (uRes.ok) {
        const uData = await uRes.json();
        setUsersList(uData.users ?? []);
      }
      if (lRes.ok) {
        const lData = await lRes.json();
        setApiLogsList(lData.logs ?? []);
      }
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    loadSamples();
    loadConfigAndUsers();
  }, [loadSamples, loadConfigAndUsers]);

  const handleLoadSampleFile = async (filename: string) => {
    if (!filename) return;
    setSelectedSample(filename);
    const res = await authFetch(
      `/api/admin/demo-samples/${encodeURIComponent(filename)}`,
    );
    if (res.ok) {
      const blob = await res.blob();
      const file = new File([blob], filename, { type: 'image/png' });
      setSelectedFile(file);
    }
  };

  const handleSingleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    let fileToSend = selectedFile;

    if (!fileToSend && selectedSample) {
      const res = await authFetch(
        `/api/admin/demo-samples/${encodeURIComponent(selectedSample)}`,
      );
      if (res.ok) {
        const blob = await res.blob();
        fileToSend = new File([blob], selectedSample, { type: 'image/png' });
      }
    }

    if (!fileToSend) {
      setUploadError('Select a cheque image or choose a demo sample first.');
      return;
    }

    setUploadBusy(true);
    try {
      const formData = new FormData();
      formData.append('chequeImage', fileToSend);
      formData.append('customerMetadata', customerMetaJson);
      formData.append('saveToDb', String(saveSingleToDb));

      const res = await authFetch('/api/admin/analyze-upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Analysis failed');
      setUploadResult(data.result);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadBusy(false);
    }
  };

  const handleBatchScan = async (e: React.FormEvent) => {
    e.preventDefault();
    setBatchBusy(true);
    setBatchError(null);
    try {
      const res = await authFetch('/api/admin/batch-scan', {
        method: 'POST',
        body: JSON.stringify({
          folderPath: folderPath.trim(),
          autoSave: batchAutoSave,
          maxFiles: batchMaxFiles,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Batch scan failed');
      setBatchSummary(data);
      setShowBatchAlertModal(true);
    } catch (err) {
      setBatchError(err instanceof Error ? err.message : 'Batch scan failed');
    } finally {
      setBatchBusy(false);
    }
  };

  const handleRotateApiKey = async () => {
    setApiKeyBusy(true);
    try {
      const res = await authFetch('/api/admin/api-key/rotate', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setRotatedApiKey(data.apiKey);
        loadConfigAndUsers();
      }
    } finally {
      setApiKeyBusy(false);
    }
  };

  const handleApiPlaygroundTest = async () => {
    if (!apiTestSample) return;
    setApiTestBusy(true);
    setApiTestResponse(null);
    try {
      const imgRes = await authFetch(
        `/api/admin/demo-samples/${encodeURIComponent(apiTestSample)}`,
      );
      if (!imgRes.ok) throw new Error('Failed to load sample image');
      const blob = await imgRes.blob();
      const formData = new FormData();
      formData.append('cheque_image', new File([blob], apiTestSample, { type: 'image/png' }));
      formData.append('customer_id', 'CUST-API-901');
      formData.append('account_age_days', '420');
      formData.append('avg_cheque_amount', '2800');
      formData.append('payee_history', 'Verified Vendor');
      formData.append('save_to_db', 'true');

      const res = await authFetch('/api/v1/analyze-cheque', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();
      setApiTestResponse(JSON.stringify(json, null, 2));
      loadConfigAndUsers();
    } catch (err) {
      setApiTestResponse(
        JSON.stringify(
          { error: err instanceof Error ? err.message : 'Test request failed' },
          null,
          2,
        ),
      );
    } finally {
      setApiTestBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsSavedMsg(null);
    const res = await authFetch('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({ settings: settingsMap }),
    });
    if (res.ok) {
      setSettingsSavedMsg('System settings persisted to Cloud SQL.');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername.trim() || !newUserEmail.trim()) return;
    const res = await authFetch('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify({
        username: newUsername,
        email: newUserEmail,
        role: newUserRole,
      }),
    });
    if (res.ok) {
      setNewUsername('');
      setNewUserEmail('');
      loadConfigAndUsers();
    }
  };

  const handleToggleUser = async (user: DbUser) => {
    const res = await authFetch(`/api/admin/users/${user.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !user.isActive }),
    });
    if (res.ok) loadConfigAndUsers();
  };

  const handleSwitchUserRole = async (user: DbUser) => {
    const nextRole = user.role === 'admin' ? 'analyst' : 'admin';
    const res = await authFetch(`/api/admin/users/${user.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ role: nextRole }),
    });
    if (res.ok) loadConfigAndUsers();
  };

  const handleLookupOverrideCase = async () => {
    setOverrideFeedback(null);
    const res = await authFetch(
      `/api/cases/${encodeURIComponent(overrideSearchId.trim())}`,
    );
    if (!res.ok) {
      setOverrideTargetCase(null);
      setOverrideFeedback(`Case ${overrideSearchId} not found.`);
      return;
    }
    const data = await res.json();
    setOverrideTargetCase(data.caseData);
    setOverrideStatus(data.caseData.finalStatus);
  };

  const handleDirectOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideTargetCase || overrideNote.trim().length < 5) {
      setOverrideFeedback('Enter an official explanation (minimum 5 characters).');
      return;
    }
    const res = await authFetch(
      `/api/cases/${encodeURIComponent(overrideTargetCase.caseId)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          newStatus: overrideStatus,
          explanation: overrideNote.trim(),
        }),
      },
    );
    if (res.ok) {
      setOverrideNote('');
      setOverrideFeedback(
        `Updated ${overrideTargetCase.caseId} to ${formatStatusLabel(overrideStatus)}.`,
      );
      await handleLookupOverrideCase();
    }
  };

  const handleResetDemoDataset = async () => {
    setSeedBusy(true);
    setSettingsSavedMsg(null);
    try {
      const res = await authFetch('/api/admin/seed', {
        method: 'POST',
        body: JSON.stringify({ forceReset: false }),
      });
      if (res.ok) {
        const data = await res.json();
        setSettingsSavedMsg(
          `Dataset verified: ${data.summary.seededCases} cases, ${data.summary.demoSamplesCount} demo samples.`,
        );
      }
    } finally {
      setSeedBusy(false);
    }
  };

  const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://your-app-url';
  const curlSnippet = `curl -X POST "${originUrl}/api/v1/analyze-cheque" \\
  -H "X-API-Key: ${rotatedApiKey || '<YOUR_API_KEY>'}" \\
  -F "cheque_image=@demo_samples/sample_01_amount_alteration.png" \\
  -F "customer_id=CUST-88410" \\
  -F "account_age_days=940" \\
  -F "avg_cheque_amount=3200"`;

  const pythonSnippet = `import requests

resp = requests.post(
    "${originUrl}/api/v1/analyze-cheque",
    headers={"X-API-Key": "${rotatedApiKey || '<YOUR_API_KEY>'}"},
    files={"cheque_image": open("demo_samples/sample_01_amount_alteration.png", "rb")},
    data={"customer_id": "CUST-88410", "account_age_days": 940, "avg_cheque_amount": 3200}
)
print(resp.json())`;

  return (
    <div className="space-y-6">
      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
        {(
          [
            ['upload', 'Single Cheque Upload', Upload],
            ['batch', 'Batch Folder Scan', FolderSearch],
            ['api', 'REST API Integration', Terminal],
            ['config', 'Settings, Users & Overrides', Settings],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === key
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: SINGLE CHEQUE UPLOAD */}
      {tab === 'upload' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSingleUpload}
            className="glass-surface space-y-4 rounded-xl border border-slate-200 p-5 dark:border-slate-800 lg:col-span-5"
          >
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Real-Time Single Cheque Analysis
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Upload a cheque image or load one of the 15 generated demo samples for instant Gemini Vision & dHash evaluation.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Quick-Load Demo Sample (from demo_samples/)
              </label>
              <div className="mt-1.5 flex gap-2">
                <select
                  value={selectedSample}
                  onChange={(e) => handleLoadSampleFile(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  {demoSampleFiles.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleLoadSampleFile(selectedSample)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  Load
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Or Upload Cheque Image (PNG, JPEG, WebP)
              </label>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white p-2 text-xs text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-sky-600 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              />
              {selectedFile && (
                <p className="mt-1 text-[11px] font-mono text-slate-500">
                  Selected: {selectedFile.name} ({Math.round(selectedFile.size / 1024)} KB)
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Optional Customer Metadata (JSON)
              </label>
              <textarea
                rows={4}
                value={customerMetaJson}
                onChange={(e) => setCustomerMetaJson(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white p-2.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={saveSingleToDb}
                onChange={(e) => setSaveSingleToDb(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-sky-600"
              />
              <span>Persist case record and annotated PNG to Cloud SQL & disk</span>
            </label>

            {uploadError && (
              <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                {uploadError}
              </div>
            )}

            <button
              type="submit"
              disabled={uploadBusy}
              className="w-full rounded-lg bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-sky-500 disabled:opacity-50"
            >
              {uploadBusy ? 'Running Gemini Vision & Forensics...' : 'Run Fraud Detection'}
            </button>
          </form>

          <div className="glass-surface rounded-xl border border-slate-200 p-5 dark:border-slate-800 lg:col-span-7">
            {!uploadResult ? (
              <div className="flex h-full min-h-[320px] flex-col items-center justify-center text-center text-xs text-slate-500 dark:text-slate-400">
                <p className="font-medium text-slate-700 dark:text-slate-200">
                  Awaiting Cheque Inference
                </p>
                <p className="mt-1 max-w-sm">
                  Submit a cheque image on the left to inspect red bounding-box discrepancy overlays, duplicate hashes, and structured field extraction.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-base font-bold text-slate-900 dark:text-slate-100">
                        {uploadResult.caseId}
                      </span>
                      <StatusText status={uploadResult.finalStatus} />
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Risk Score {Math.round(uploadResult.fraudScore * 100)}/100 ·{' '}
                      {uploadResult.fraudCategory} · {uploadResult.processingTimeMs}ms
                    </p>
                  </div>
                  {saveSingleToDb && (
                    <button
                      type="button"
                      onClick={() => onOpenCase(uploadResult.caseId)}
                      className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
                    >
                      Open in Inspector
                    </button>
                  )}
                </div>

                {uploadResult.isDuplicate && (
                  <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                    Duplicate Intercepted: Matches existing case{' '}
                    <strong className="font-mono">{uploadResult.duplicateOfCaseId}</strong>
                  </div>
                )}

                <ChequeImage
                  src={uploadResult.annotatedImageUrl}
                  alt={`Annotated result ${uploadResult.caseId}`}
                />

                <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                  <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">Payee</span>
                    <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-100 truncate">
                      {uploadResult.payeeName}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">Amount</span>
                    <p className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      ${uploadResult.numericAmount.toLocaleString()}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">Cheque #</span>
                    <p className="mt-0.5 font-mono text-slate-900 dark:text-slate-100">
                      {uploadResult.chequeNumber}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">Boxes</span>
                    <p className="mt-0.5 font-mono tabular-nums text-red-600 dark:text-red-400">
                      {uploadResult.boundingBoxes.length} flagged
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  {uploadResult.insights.map((ins, i) => (
                    <div
                      key={i}
                      className="rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-800"
                    >
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {ins.signal}:
                      </span>{' '}
                      <span className="text-slate-600 dark:text-slate-300">
                        {ins.explanation}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: BATCH FOLDER SCAN */}
      {tab === 'batch' && (
        <div className="space-y-6">
          <form
            onSubmit={handleBatchScan}
            className="glass-surface rounded-xl border border-slate-200 p-5 dark:border-slate-800"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Batch Directory Scanner & Duplicate Detector
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Scans a workspace folder, matches perceptual dHash fingerprints against archived deposits to intercept duplicates, and analyzes each instrument with Gemini Vision.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-12">
              <div className="md:col-span-6">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Server Directory Path
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="text"
                    value={folderPath}
                    onChange={(e) => setFolderPath(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setFolderPath('demo_samples')}
                    className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    demo_samples
                  </button>
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Max Files
                </label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={batchMaxFiles}
                  onChange={(e) => setBatchMaxFiles(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>

              <div className="flex items-end md:col-span-4">
                <button
                  type="submit"
                  disabled={batchBusy}
                  className="w-full rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
                >
                  {batchBusy ? 'Scanning Folder & Analyzing...' : 'Start Batch Folder Scan'}
                </button>
              </div>
            </div>

            <label className="mt-3 flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={batchAutoSave}
                onChange={(e) => setBatchAutoSave(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-sky-600"
              />
              <span>Auto-save scanned cheques and red-box annotations to Cloud SQL</span>
            </label>

            {batchError && (
              <div className="mt-4 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                {batchError}
              </div>
            )}
          </form>

          {batchSummary && (
            <div className="glass-surface rounded-xl border border-slate-200 p-5 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Batch Scan Results ({batchSummary.scannedDirectory})
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    Scanned {batchSummary.totalScanned} files · {batchSummary.fraudCount} flagged ·{' '}
                    <span className="font-semibold text-red-600 dark:text-red-400">
                      {batchSummary.duplicatesDetected} duplicate(s) intercepted
                    </span>
                  </p>
                </div>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="py-2 pr-4">Source File</th>
                      <th className="py-2 pr-4">Case ID</th>
                      <th className="py-2 pr-4">Duplicate Check</th>
                      <th className="py-2 pr-4">Vector</th>
                      <th className="py-2 pr-4 text-right">Risk</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                    {batchSummary.results.map((r) => (
                      <tr key={r.caseId}>
                        <td className="py-2.5 pr-4 font-mono text-slate-700 dark:text-slate-200">
                          {r.fileName}
                        </td>
                        <td className="py-2.5 pr-4 font-mono font-medium text-slate-900 dark:text-slate-100">
                          {r.caseId}
                        </td>
                        <td className="py-2.5 pr-4">
                          {r.isDuplicate ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-red-600 dark:text-red-400">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Duplicate of {r.duplicateOfCaseId}
                            </span>
                          ) : (
                            <span className="text-slate-500 dark:text-slate-400">Unique</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-4 text-slate-600 dark:text-slate-300">
                          {r.fraudCategory}
                        </td>
                        <td className="py-2.5 pr-4 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {Math.round(r.fraudScore * 100)}
                        </td>
                        <td className="py-2.5 text-right">
                          {batchSummary.autoSaved && (
                            <button
                              type="button"
                              onClick={() => onOpenCase(r.caseId)}
                              className="font-medium text-sky-600 hover:underline dark:text-sky-400"
                            >
                              Inspect
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Completion Alert Modal */}
          {showBatchAlertModal && batchSummary && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
              <div className="glass-surface w-full max-w-md rounded-xl border border-slate-200 p-6 dark:border-slate-700">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      Batch Folder Scan Complete
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowBatchAlertModal(false)}
                    className="text-slate-400 hover:text-slate-200"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-4 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                  <p>
                    Scanned <strong>{batchSummary.totalScanned}</strong> cheque images from{' '}
                    <code className="font-mono">{batchSummary.scannedDirectory}</code>.
                  </p>
                  <p>
                    Detected <strong>{batchSummary.fraudCount}</strong> high-risk instruments and{' '}
                    <strong className="text-red-500">
                      {batchSummary.duplicatesDetected} duplicate cheque(s)
                    </strong>
                    .
                  </p>
                </div>

                <div className="mt-6 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowBatchAlertModal(false)}
                    className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500"
                  >
                    Review Batch Table
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: EXTERNAL REST API INTEGRATION */}
      {tab === 'api' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-6">
            <div className="glass-surface rounded-xl border border-slate-200 p-5 dark:border-slate-800">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    REST API Key Management
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Endpoint: <code className="font-mono">POST /api/v1/analyze-cheque</code>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRotateApiKey}
                  disabled={apiKeyBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>{apiKeyBusy ? 'Rotating...' : 'Generate New API Key'}</span>
                </button>
              </div>

              {rotatedApiKey && (
                <div className="mt-4 rounded-lg border border-amber-400/60 bg-amber-50 p-3 text-xs dark:bg-amber-950/30">
                  <p className="font-semibold text-amber-800 dark:text-amber-300">
                    Copy this key now — only its SHA-256 hash is stored on the server:
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2 rounded bg-slate-950 px-3 py-2 font-mono text-xs text-emerald-400">
                    <span className="truncate">{rotatedApiKey}</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(rotatedApiKey);
                        setCopiedSnippet('key');
                      }}
                      className="text-slate-300 hover:text-white"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <div className="mt-4 space-y-3">
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>cURL Multipart Example</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(curlSnippet);
                        setCopiedSnippet('curl');
                      }}
                      className="text-sky-600 hover:underline dark:text-sky-400"
                    >
                      {copiedSnippet === 'curl' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre className="mt-1 overflow-x-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-slate-200">
                    {curlSnippet}
                  </pre>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Python Requests Example</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(pythonSnippet);
                        setCopiedSnippet('python');
                      }}
                      className="text-sky-600 hover:underline dark:text-sky-400"
                    >
                      {copiedSnippet === 'python' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre className="mt-1 overflow-x-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-slate-200">
                    {pythonSnippet}
                  </pre>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-6 lg:col-span-6">
            <div className="glass-surface rounded-xl border border-slate-200 p-5 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Interactive API Playground
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Execute a live request to <code className="font-mono">/api/v1/analyze-cheque</code> and inspect the raw JSON payload.
              </p>

              <div className="mt-4 flex gap-2">
                <select
                  value={apiTestSample}
                  onChange={(e) => setApiTestSample(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  {demoSampleFiles.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleApiPlaygroundTest}
                  disabled={apiTestBusy}
                  className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50 whitespace-nowrap"
                >
                  {apiTestBusy ? 'Calling API...' : 'Send Test Request'}
                </button>
              </div>

              {apiTestResponse && (
                <pre className="mt-4 max-h-72 overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
                  {apiTestResponse}
                </pre>
              )}
            </div>

            <div className="glass-surface rounded-xl border border-slate-200 p-5 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Recent API Ingestion Logs
              </h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="py-2 pr-3">Request ID</th>
                      <th className="py-2 pr-3">Endpoint</th>
                      <th className="py-2 pr-3">Case</th>
                      <th className="py-2 text-right">Latency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                    {apiLogsList.slice(0, 8).map((l) => (
                      <tr key={l.id}>
                        <td className="py-2 pr-3 font-mono text-slate-700 dark:text-slate-200">
                          {l.requestId}
                        </td>
                        <td className="py-2 pr-3 font-mono text-slate-500 dark:text-slate-400">
                          {l.endpoint}
                        </td>
                        <td className="py-2 pr-3 font-mono text-sky-600 dark:text-sky-400">
                          {l.caseId ?? '—'}
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {l.processingTimeMs}ms
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: CONFIGURATION, USERS & DIRECT OVERRIDE CONSOLE */}
      {tab === 'config' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* System Settings */}
          <form
            onSubmit={handleSaveSettings}
            className="glass-surface space-y-4 rounded-xl border border-slate-200 p-5 dark:border-slate-800 lg:col-span-6"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                System Configuration
              </h2>
              <button
                type="button"
                onClick={handleResetDemoDataset}
                disabled={seedBusy}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {seedBusy ? 'Verifying...' : 'Verify / Seed Demo Dataset'}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Image Storage Directory
                </label>
                <input
                  type="text"
                  value={settingsMap.image_storage_dir ?? 'data/cheques'}
                  onChange={(e) =>
                    setSettingsMap((p) => ({ ...p, image_storage_dir: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Risk Score Alert Threshold (0.0–1.0)
                </label>
                <input
                  type="number"
                  step="0.05"
                  min="0.1"
                  max="0.99"
                  value={settingsMap.risk_score_threshold ?? '0.75'}
                  onChange={(e) =>
                    setSettingsMap((p) => ({ ...p, risk_score_threshold: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Duplicate dHash Hamming Threshold
                </label>
                <input
                  type="number"
                  min="0"
                  max="20"
                  value={settingsMap.duplicate_hamming_threshold ?? '6'}
                  onChange={(e) =>
                    setSettingsMap((p) => ({
                      ...p,
                      duplicate_hamming_threshold: e.target.value,
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Alert Webhook URL (Optional)
                </label>
                <input
                  type="url"
                  value={settingsMap.webhook_url ?? ''}
                  onChange={(e) =>
                    setSettingsMap((p) => ({ ...p, webhook_url: e.target.value }))
                  }
                  placeholder="https://hooks.bank.internal/alerts"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={settingsMap.save_annotated_images !== 'false'}
                onChange={(e) =>
                  setSettingsMap((p) => ({
                    ...p,
                    save_annotated_images: e.target.checked ? 'true' : 'false',
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-sky-600"
              />
              <span>Save red bounding-box annotated PNG images to disk (ON by default)</span>
            </label>

            {settingsSavedMsg && (
              <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {settingsSavedMsg}
              </p>
            )}

            <button
              type="submit"
              className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500"
            >
              Save System Settings
            </button>
          </form>

          {/* Direct Case Approval & Override Console */}
          <div className="glass-surface space-y-4 rounded-xl border border-slate-200 p-5 dark:border-slate-800 lg:col-span-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Direct Case Approval & Override Console
            </h2>
            <div className="flex gap-2">
              <input
                type="text"
                value={overrideSearchId}
                onChange={(e) => setOverrideSearchId(e.target.value)}
                placeholder="Enter Case ID (e.g., CHK-2026-0001)"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleLookupOverrideCase}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                Lookup Case
              </button>
            </div>

            {overrideTargetCase && (
              <form onSubmit={handleDirectOverride} className="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                    {overrideTargetCase.caseId} · ${overrideTargetCase.numericAmount.toLocaleString()}
                  </span>
                  <StatusText status={overrideTargetCase.finalStatus} />
                </div>
                <select
                  value={overrideStatus}
                  onChange={(e) => setOverrideStatus(e.target.value as CaseStatus)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="fraud">Fraud / Pending Review</option>
                  <option value="true_positive">True Positive</option>
                  <option value="false_positive">False Positive</option>
                  <option value="legitimate">Legitimate</option>
                </select>
                <input
                  type="text"
                  value={overrideNote}
                  onChange={(e) => setOverrideNote(e.target.value)}
                  placeholder="Official administrative override note..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenCase(overrideTargetCase.caseId)}
                    className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                  >
                    View Visual Inspector
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500"
                  >
                    Apply Admin Override
                  </button>
                </div>
              </form>
            )}

            {overrideFeedback && (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {overrideFeedback}
              </p>
            )}
          </div>

          {/* User & Analyst Management */}
          <div className="glass-surface rounded-xl border border-slate-200 p-5 dark:border-slate-800 lg:col-span-12">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-sky-500" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  User & Analyst Access Management
                </h2>
              </div>

              <form onSubmit={handleCreateUser} className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="Analyst Name"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <input
                  type="email"
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="analyst@bank.com"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <select
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as 'analyst' | 'admin')}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="analyst">Analyst</option>
                  <option value="admin">Admin</option>
                </select>
                <button
                  type="submit"
                  className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
                >
                  Add User
                </button>
              </form>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2 pr-4">Name</th>
                    <th className="py-2 pr-4">Email</th>
                    <th className="py-2 pr-4">Role</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {usersList.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-slate-100">
                        {u.username}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-slate-600 dark:text-slate-300">
                        {u.email}
                      </td>
                      <td className="py-2.5 pr-4 uppercase font-mono text-[11px] text-slate-700 dark:text-slate-200">
                        {u.role}
                      </td>
                      <td className="py-2.5 pr-4">
                        <span
                          className={
                            u.isActive
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }
                        >
                          {u.isActive ? 'Active' : 'Deactivated'}
                        </span>
                      </td>
                      <td className="py-2.5 text-right space-x-3">
                        <button
                          type="button"
                          onClick={() => handleSwitchUserRole(u)}
                          className="text-sky-600 hover:underline dark:text-sky-400"
                        >
                          Make {u.role === 'admin' ? 'Analyst' : 'Admin'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleUser(u)}
                          className="text-slate-600 hover:underline dark:text-slate-300"
                        >
                          {u.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
