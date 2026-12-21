import { useEffect, useState, type ReactNode } from 'react';

const installer = 'https://github.com/asheshshrestha55-droid/chatter1/releases/download/expo-v0.7.0/Chatter-0.7.0.apk';
type State = 'checking' | 'required' | 'ready';

// Newer installers identify themselves independently of the old permission bridge.
export function checkAndroidShell(): State {
  if (!/Android/i.test(navigator.userAgent) || window.top !== window) return 'ready';
  const shell = window as Window & { chatterInstallerVersion?: string; chatterPermissionResult?: unknown; ReactNativeWebView?: unknown };
  if (shell.chatterInstallerVersion || typeof shell.chatterPermissionResult === 'function') return 'ready';
  if (document.getElementById('chatter-mobile-theme')) return 'required';
  return shell.ReactNativeWebView || /; wv\)/.test(navigator.userAgent) ? 'checking' : 'ready';
}

export function AndroidUpdateGate({children}: {children: ReactNode}) {
  const [state, setState] = useState(checkAndroidShell);
  useEffect(() => {
    if (!/Android/i.test(navigator.userAgent)) return;
    let settled = false;
    let timer: number | undefined;
    function check() {
      const status = checkAndroidShell();
      setState(status === 'checking' && settled ? 'ready' : status);
    }
    function loaded() {
      timer = window.setTimeout(() => { settled = true; check(); }, 1800);
    }
    const observer = new MutationObserver(check);
    observer.observe(document.head, {childList:true});
    window.addEventListener('pageshow', check);
    document.addEventListener('visibilitychange', check);
    if (document.readyState === 'complete') loaded();
    else window.addEventListener('load', loaded);
    check();
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
      window.removeEventListener('load', loaded);
      window.removeEventListener('pageshow', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  if (state === 'ready') return <>{children}</>;
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-slate-50 p-6 text-center text-slate-950">
      <section className="m-auto w-full max-w-sm rounded-3xl bg-white p-6 shadow-lg" role="alert">
        <img src="/chatter-logo.svg" alt="Chatter" className="mx-auto mb-5 size-16" />
        {state === 'checking' ? <p>Checking your Chatter version…</p> : <>
          <h1 className="text-2xl font-bold">Update Chatter to continue</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">Version 0.7.0 uses Android’s built-in camera and microphone permission handling.</p>
          <a href="/api/android/Chatter-0.7.0.apk" download="Chatter-0.7.0.apk" className="mt-6 block rounded-2xl bg-blue-600 px-4 py-4 font-bold text-white">Download update</a>
          <p className="mt-4 text-sm leading-6 text-slate-600">Check Downloads for Chatter-0.7.0.apk. Open the file, tap Update, then reopen Chatter. Keep your current app installed.</p>
          <a href={installer} className="mt-4 inline-block p-2 font-semibold text-blue-700 underline">Backup download</a>
        </>}
      </section>
    </main>
  );
}
