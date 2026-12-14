import {
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { CaseStatus } from '../types.ts';

export function formatStatusLabel(status: string): string {
  switch (status) {
    case 'true_positive':
      return 'True Positive';
    case 'false_positive':
      return 'False Positive';
    case 'fraud':
      return 'Fraud / Pending';
    case 'legitimate':
      return 'Legitimate';
    default:
      return status;
  }
}

export function StatusText({ status }: { status: CaseStatus | string }) {
  switch (status) {
    case 'true_positive':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400 whitespace-nowrap">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
          <span>True Positive</span>
        </span>
      );
    case 'fraud':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 whitespace-nowrap">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>Fraud / Pending</span>
        </span>
      );
    case 'false_positive':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400 whitespace-nowrap">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>False Positive</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
          <span>Legitimate</span>
        </span>
      );
  }
}
