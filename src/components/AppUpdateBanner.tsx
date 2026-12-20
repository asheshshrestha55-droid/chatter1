import { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { Download, X } from 'lucide-react';

const RELEASES_API = 'https://api.github.com/repos/asheshshrestha55-droid/chatter1/releases/latest';
const CURRENT_VERSION = import.meta.env.VITE_APP_VERSION || '1.0.0';
const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

type ReleaseInfo = {
  tag_name?: string;
  name?: string;
  html_url?: string;
  assets?: Array<{ name: string; browser_download_url: string; content_type?: string }>;
  draft?: boolean;
  prerelease?: boolean;
};

function compareVersions(current: string, latest: string): boolean {
  const parse = (value: string) => value.replace(/^v/i, '').split('.').map((part) => Number.parseInt(part, 10) || 0);
  const a = parse(current);
  const b = parse(latest);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    if ((b[i] ?? 0) > (a[i] ?? 0)) return true;
    if ((b[i] ?? 0) < (a[i] ?? 0)) return false;
  }
  return false;
}

export function AppUpdateBanner() {
  const [release, setRelease] = useState<ReleaseInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [openingDownload, setOpeningDownload] = useState(false);

  const checkForUpdate = useCallback(async () => {
    // APK updates are only relevant to the installed Android app, not desktop browsers.
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return;
    try {
      const response = await fetch(RELEASES_API, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
      });
      if (!response.ok) return;
      const latest = (await response.json()) as ReleaseInfo;
      if (latest.draft || latest.prerelease || !latest.tag_name) return;
      const apk = latest.assets?.find((asset) => asset.name.toLowerCase().endsWith('.apk'));
      if (apk && compareVersions(CURRENT_VERSION, latest.tag_name)) {
        setRelease(latest);
        setDismissed(false);
      } else {
        setRelease(null);
      }
    } catch {
      // Update checks are optional; keep Chatter usable if GitHub is unavailable.
    }
  }, []);

  useEffect(() => {
    void checkForUpdate();
    const intervalId = window.setInterval(() => void checkForUpdate(), UPDATE_CHECK_INTERVAL_MS);
    return () => window.clearInterval(intervalId);
  }, [checkForUpdate]);

  const openDownload = async (url: string) => {
    setOpeningDownload(true);
    try {
      if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
        // Open the APK link in Android's browser so the user can download and install it.
        await Browser.open({ url });
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    } finally {
      setOpeningDownload(false);
    }
  };

  if (!release || dismissed) return null;
  const releaseTag = release.tag_name;
  const apk = release.assets?.find((asset) => asset.name.toLowerCase().endsWith('.apk'));
  if (!releaseTag || !apk) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-1/2 z-[70] flex w-[min(92vw,26rem)] -translate-x-1/2 items-center gap-3 rounded-2xl border border-violet-200 bg-white p-3.5 text-slate-900 shadow-2xl dark:border-violet-900 dark:bg-[#242036] dark:text-white md:bottom-5"
    >
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-900/50 dark:text-violet-200">
        <Download className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold">Chatter update available</p>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          Version {releaseTag.replace(/^v/i, '')} is ready to install.
        </p>
        <button
          type="button"
          onClick={() => void openDownload(apk.browser_download_url)}
          disabled={openingDownload}
          className="mt-2 inline-flex min-h-8 items-center rounded-lg bg-violet-600 px-3 text-xs font-bold text-white hover:bg-violet-700 disabled:opacity-60"
        >
          {openingDownload ? 'Opening download…' : 'Download update'}
        </button>
        <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
          Android will ask you to confirm installation.
        </p>
      </div>
      <button
        type="button"
        aria-label="Dismiss update notification"
        onClick={() => setDismissed(true)}
        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
