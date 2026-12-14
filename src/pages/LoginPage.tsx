import { Shield, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { signInWithGoogle } from '../lib/firebase.ts';

interface LoginPageProps {
  mode: 'user' | 'admin';
  onSwitchMode: (mode: 'user' | 'admin') => void;
  authError: string | null;
}

export function LoginPage({ mode, onSwitchMode, authError }: LoginPageProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    setSigningIn(true);
    setLocalError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.',
      );
    } finally {
      setSigningIn(false);
    }
  };

  const isAdminPortal = mode === 'admin';

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-6 py-12 dark:bg-slate-950">
      <div className="glass-surface w-full max-w-md rounded-xl border border-slate-200 p-8 dark:border-slate-800">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            {isAdminPortal ? (
              <ShieldAlert className="h-6 w-6 text-red-500" />
            ) : (
              <Shield className="h-6 w-6 text-sky-500" />
            )}
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              VeriCheque Enterprise
            </span>
          </div>
        </div>

        {/* Portal Switcher */}
        <div className="mt-6 grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => onSwitchMode('user')}
            className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              !isAdminPortal
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Analyst Login
          </button>
          <button
            type="button"
            onClick={() => onSwitchMode('admin')}
            className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              isAdminPortal
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Admin Login
          </button>
        </div>

        <div className="mt-6">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {isAdminPortal
              ? 'System Administrator Console'
              : 'Fraud Operations Analyst Portal'}
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {isAdminPortal
              ? 'Authenticate with Google to access cheque ingestion pipelines, perceptual duplicate batch scanning, API key management, and role controls.'
              : 'Authenticate with Google to inspect AI-flagged cheques, verify red bounding-box forensics, and log adjudication overrides.'}
          </p>
        </div>

        {(localError || authError) && (
          <div className="mt-5 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {localError || authError}
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={signingIn}
          className={`mt-6 flex w-full items-center justify-center gap-2.5 rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-50 ${
            isAdminPortal
              ? 'bg-red-600 hover:bg-red-500'
              : 'bg-sky-600 hover:bg-sky-500'
          }`}
        >
          <span>{signingIn ? 'Authenticating...' : 'Continue with Google'}</span>
        </button>

        <div className="mt-6 border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <p>
            Access Control: First verified Google workspace account is provisioned as System Administrator; additional operators receive Analyst permissions manageable in the Admin Portal alongside 5 pre-seeded analyst profiles.
          </p>
        </div>
      </div>
    </div>
  );
}
