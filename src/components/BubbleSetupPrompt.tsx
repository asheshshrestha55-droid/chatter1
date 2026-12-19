import { Capacitor, registerPlugin } from '@capacitor/core';
import { useEffect, useState } from 'react';

interface BubblePermissionPlugin {
  check(): Promise<{ supported: boolean; allowed: boolean }>;
  openSettings(): Promise<void>;
}

const BubblePermission = registerPlugin<BubblePermissionPlugin>('BubblePermission');

interface BubbleSetupPromptProps {
  onClose: () => void;
}

export function BubbleSetupPrompt({ onClose }: BubbleSetupPromptProps) {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [supported, setSupported] = useState(true);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');

  const checkPermission = async () => {
    try {
      const status = await BubblePermission.check();
      setSupported(status.supported);
      setAllowed(status.allowed);
    } catch {
      setSupported(false);
      setAllowed(false);
    }
  };

  useEffect(() => {
    void checkPermission();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void checkPermission();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const openSettings = async () => {
    setOpening(true);
    setError('');
    try {
      await BubblePermission.openSettings();
    } catch {
      setError('Could not open Android bubble settings. Open Settings → Apps → Chatter → Notifications → Bubbles.');
    } finally {
      setOpening(false);
    }
  };

  if (!Capacitor.isNativePlatform()) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="bubble-setup-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-[#242526]">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-blue-100 text-2xl dark:bg-blue-950">💬</div>
        <h2 id="bubble-setup-title" className="text-xl font-bold text-[#050505] dark:text-white">Set up Chatter chat bubbles</h2>
        <p className="mt-2 text-sm leading-6 text-[#65676B] dark:text-[#B0B3B8]">
          Allow notifications, then enable bubbles in Android settings to see floating chat heads when new messages arrive. Android asks you to approve this setting.
        </p>
        {!supported ? (
          <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200">
            Chat bubbles require Android 11 or newer. You can still receive normal message notifications.
          </p>
        ) : allowed ? (
          <p className="mt-3 rounded-lg bg-green-50 p-3 text-sm text-green-800 dark:bg-green-950 dark:text-green-200">
            Bubbles are enabled on this phone.
          </p>
        ) : (
          <p className="mt-3 rounded-lg bg-blue-50 p-3 text-sm text-blue-800 dark:bg-blue-950 dark:text-blue-200">
            Bubbles are not enabled yet. Tap below and choose to allow bubbles for Chatter.
          </p>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
        <div className="mt-5 flex flex-col gap-2">
          {supported && !allowed && (
            <button type="button" disabled={opening} onClick={() => void openSettings()} className="w-full rounded-xl bg-[#0084FF] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">
              {opening ? 'Opening settings…' : 'Open bubble settings'}
            </button>
          )}
          {supported && !allowed && (
            <button type="button" onClick={() => void checkPermission()} className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 dark:border-[#555] dark:text-white">
              I enabled it — check again
            </button>
          )}
          <button type="button" onClick={onClose} className="w-full rounded-xl px-4 py-3 text-sm font-semibold text-[#65676B] hover:bg-slate-100 dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]">
            {allowed || !supported ? 'Done' : 'Maybe later'}
          </button>
        </div>
      </section>
    </div>
  );
}
