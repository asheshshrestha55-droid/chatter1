import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';

const RELEASES_API = 'https://api.github.com/repos/asheshshrestha55-droid/chatter1/releases/latest';
const CURRENT_VERSION = import.meta.env.VITE_APP_VERSION || '1.0.0';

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

  useEffect(() => {
    let active = true;
    const checkForUpdate = async () => {
      try {
        const response = await fetch(RELEASES_API, {
          headers: { Accept: 'application/vnd.github+json' },
          cache: 'no-store',
        });
        if (!response.ok) return;
        const latest = (await response.json()) as ReleaseInfo;
        if (!active || latest.draft || latest.prerelease || !latest.tag_name) return;
        const apk = latest.assets?.find((asset) => asset.name.toLowerCase().endsWith('.apk'));
        if (apk && compareVersions(CURRENT_VERSION, latest.tag_name)) {
          setRelease(latest);
        }
      } catch {
        // Update checks are optional; keep Chatter usable if GitHub is unavailable.
      }
    };
    void checkForUpdate();
    return () => {
      active = false;
    };
  }, []);

  if (!release || dismissed) return null;

  const releaseTag = release.tag_name;
  if (!releaseTag) return null;

  const apk = release.assets?.find((asset) => asset.name.toLowerCase().endsWith('.apk'));
  if (!apk) return null;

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
        <a
          href={apk.browser_download_url}
          className="mt-2 inline-flex min-h-8 items-center rounded-lg bg-violet-600 px-3 text-xs font-bold text-white hover:bg-violet-700"
        >
          Download update
        </a>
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
