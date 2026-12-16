import {
  CheckCircle2,
  Download,
  Laptop,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'rail' | 'compact' | 'card';
}

export function PWAInstallButton({ variant = 'rail' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!showGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowGuide(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showGuide]);

  const handleAction = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        setShowGuide(false);
      }
      return;
    }
    setShowGuide(true);
  };

  if (isInstalled) {
    if (variant !== 'card') {
      return null;
    }
    return (
      <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-3 dark:border-emerald-800/60 dark:bg-emerald-950/30">
        <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#050505] dark:text-[#E4E6EB]">
            Installed as an app
          </p>
          <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
            Chatter is running in standalone app mode on this device.
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      {variant === 'rail' && (
        <button
          type="button"
          onClick={() => void handleAction()}
          aria-label="Install Chatter app"
          title={
            isInstallable
              ? 'Install Chatter app'
              : 'Install on Android, iOS & Desktop'
          }
          className="flex h-10 w-10 items-center justify-center rounded-xl text-[#0084FF] transition-colors hover:bg-[#E7F3FF] focus-visible:outline-2 focus-visible:outline-[#0084FF] dark:text-[#4599FF] dark:hover:bg-[#0084FF]/20"
        >
          <Download className="h-5 w-5" />
        </button>
      )}

      {variant === 'compact' && (
        <button
          type="button"
          onClick={() => void handleAction()}
          aria-label="Install Chatter app"
          title="Install Chatter app"
          className="md:hidden flex h-9 w-9 items-center justify-center rounded-full bg-[#E7F3FF] text-[#0084FF] transition-colors hover:bg-[#D5E9FF] dark:bg-[#0084FF]/20 dark:text-[#4599FF]"
        >
          <Download className="h-4 w-4" />
        </button>
      )}

      {variant === 'card' && (
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-[#F7F8FA] p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-[#3A3B3C] dark:bg-[#18191A]">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#050505] dark:text-[#E4E6EB]">
              Use Chatter like a native app
            </p>
            <p className="mt-0.5 text-xs text-[#65676B] dark:text-[#B0B3B8]">
              {isInstallable
                ? 'One-tap install available for your browser.'
                : isIOS
                  ? 'Add to your iPhone or iPad Home Screen via Safari Share.'
                  : 'Installable on Android Chrome, iOS Safari, and Desktop.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleAction()}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0084FF] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0073E6]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{isInstallable ? 'Install app' : 'How to install'}</span>
          </button>
        </div>
      )}

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          onClick={() => setShowGuide(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-[#3A3B3C] dark:bg-[#242526]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="Chatter app icon"
                  className="h-11 w-11 rounded-xl border border-slate-200 object-cover dark:border-[#3A3B3C]"
                />
                <div>
                  <h2
                    id="pwa-install-guide-title"
                    className="font-display text-base font-bold text-[#050505] dark:text-[#E4E6EB]"
                  >
                    Install Chatter
                  </h2>
                  <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
                    Android, iOS &amp; Desktop App Experience
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              <div
                className={`rounded-xl border p-3 ${
                  isIOS
                    ? 'border-[#0084FF] bg-[#E7F3FF]/60 dark:bg-[#0084FF]/15'
                    : 'border-slate-200 bg-[#F7F8FA] dark:border-[#3A3B3C] dark:bg-[#18191A]'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold text-[#050505] dark:text-[#E4E6EB]">
                  <Share className="h-4 w-4 text-[#0084FF]" />
                  <span>iPhone &amp; iPad (Safari)</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#65676B] dark:text-[#B0B3B8]">
                  Open Chatter in Safari, tap the <strong>Share</strong> icon at
                  the bottom of the screen, then tap{' '}
                  <strong>Add to Home Screen</strong>.
                </p>
              </div>

              <div
                className={`rounded-xl border p-3 ${
                  isAndroid
                    ? 'border-[#0084FF] bg-[#E7F3FF]/60 dark:bg-[#0084FF]/15'
                    : 'border-slate-200 bg-[#F7F8FA] dark:border-[#3A3B3C] dark:bg-[#18191A]'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold text-[#050505] dark:text-[#E4E6EB]">
                  <Smartphone className="h-4 w-4 text-[#0084FF]" />
                  <span>Android (Chrome / Edge)</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#65676B] dark:text-[#B0B3B8]">
                  Tap Chrome&apos;s menu (<strong>⋮</strong>) and choose{' '}
                  <strong>Install app</strong> or{' '}
                  <strong>Add to Home screen</strong>.
                </p>
              </div>

              <div
                className={`rounded-xl border p-3 ${
                  !isIOS && !isAndroid
                    ? 'border-[#0084FF] bg-[#E7F3FF]/60 dark:bg-[#0084FF]/15'
                    : 'border-slate-200 bg-[#F7F8FA] dark:border-[#3A3B3C] dark:bg-[#18191A]'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold text-[#050505] dark:text-[#E4E6EB]">
                  <Laptop className="h-4 w-4 text-[#0084FF]" />
                  <span>Desktop (Chrome / Edge / Brave)</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#65676B] dark:text-[#B0B3B8]">
                  Click the <strong>Install Chatter</strong> icon in your
                  browser&apos;s address bar, or open the browser menu and select{' '}
                  <strong>Save and share &rarr; Install page as app</strong>.
                </p>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-end gap-2">
              {isInstallable && (
                <button
                  type="button"
                  onClick={() => void handleAction()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0084FF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0073E6]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Install now</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-[#050505] hover:bg-[#F0F2F5] dark:border-[#3A3B3C] dark:text-[#E4E6EB] dark:hover:bg-[#3A3B3C]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
