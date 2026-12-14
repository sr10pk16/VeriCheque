import { FileWarning } from 'lucide-react';
import { useEffect, useState } from 'react';
import { authFetch } from '../lib/firebase.ts';

interface ChequeImageProps {
  src: string;
  alt: string;
  className?: string;
}

export function ChequeImage({ src, alt, className = '' }: ChequeImageProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setError(false);
    setBlobUrl(null);

    authFetch(src)
      .then(async (res) => {
        if (!res.ok) throw new Error('Image fetch failed');
        const blob = await res.blob();
        objectUrl = URL.createObjectURL(blob);
        if (active) setBlobUrl(objectUrl);
      })
      .catch(() => {
        if (active) setError(true);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);

  if (error) {
    return (
      <div
        className={`flex aspect-[800/360] w-full flex-col items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 ${className}`}
      >
        <FileWarning className="h-6 w-6" />
        <span className="text-xs">Cheque image unavailable</span>
      </div>
    );
  }

  if (!blobUrl) {
    return (
      <div
        className={`aspect-[800/360] w-full animate-pulse rounded-lg border border-slate-200 bg-slate-200/70 dark:border-slate-800 dark:bg-slate-800/60 ${className}`}
      />
    );
  }

  return (
    <img
      src={blobUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      className={`aspect-[800/360] w-full rounded-lg border border-slate-200 object-contain dark:border-slate-800 ${className}`}
    />
  );
}
