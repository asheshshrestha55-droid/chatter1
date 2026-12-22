import {callBusy,useCallBusy} from './callActivity';
import {useEffect, useState, type ReactNode} from 'react';

const entrySelector = 'script[type="module"][src^="/assets/index-"]';
const key = 'chatter.requiredWebUpdate';
const entry = document.querySelector(entrySelector)?.getAttribute('src');
const enabled = !!entry && /iPhone|iPod/.test(navigator.userAgent) && window.top === window;

function hasPendingUpdate() {
  try { return localStorage.getItem(key) === entry; } catch { return false; }
}

export function IPhoneUpdateGate({children}: {children: ReactNode}) {
  const busy=useCallBusy();
  const [state, setState] = useState<'checking'|'ready'|'required'|'retry'>(() =>
    !enabled ? 'ready' : hasPendingUpdate() ? 'required' : 'checking');
  useEffect(() => {
    if (!enabled) return;
    // Clear the one-time cache bypass after the new app has loaded.
    const url = new URL(location.href);
    if (url.searchParams.has('chatterRefresh')) {
      url.searchParams.delete('chatterRefresh');
      history.replaceState(history.state, '', url);
    }
    let disposed = false;
    let active: AbortController | undefined;
    let blocked = hasPendingUpdate();
    async function check(refresh = false) {
      if (active || document.hidden) return;
      const request = new AbortController();
      active = request;
      const timeout = window.setTimeout(() => request.abort(), 6500);
      try {
        const response = await fetch('/index.html?chatterRefresh=' + Date.now(), {
          cache:'no-store', signal: request.signal, credentials:'same-origin'
        });
        if (!response.ok) throw Error();
        const html = new DOMParser().parseFromString(await response.text(),'text/html');
        const newest = html.querySelector(entrySelector)?.getAttribute('src');
        if (!newest || disposed) throw Error();
        blocked = newest !== entry;
        try {
          if (blocked) localStorage.setItem(key, entry!);
          else localStorage.removeItem(key);
        } catch { /* Private browsing may restrict storage. */ }
        if (blocked && refresh && !callBusy()) {
          const target = new URL(location.href);
          target.searchParams.set('chatterRefresh', String(Date.now()));
          location.replace(target.href);
          return;
        }
        setState(blocked ? 'required' : 'ready');
      } catch {
        if (!disposed) setState(blocked ? 'retry' : 'ready');
      } finally {
        clearTimeout(timeout);
        active = undefined;
      }
    }
    const resume = () => void check();
    const refresh = () => { if (!active) {setState('checking'); void check(true);} };
    window.addEventListener('chatter-refresh', refresh);
    window.addEventListener('pageshow',resume);
    window.addEventListener('online',resume);
    document.addEventListener('visibilitychange',resume);
    const poll = window.setInterval(resume, 300000);
    resume();
    return () => {
      disposed = true;
      active?.abort();
      window.clearInterval(poll);
      window.removeEventListener('chatter-refresh',refresh);
      window.removeEventListener('pageshow',resume);
      window.removeEventListener('online',resume);
      document.removeEventListener('visibilitychange',resume);
    };
  }, []);
  if (busy || state === 'ready') return <>{children}</>;
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-slate-50 p-6 text-center text-slate-950">
      <section className="m-auto w-full max-w-sm rounded-3xl bg-white p-6 shadow-lg" role="alert">
        <img src="/chatter-logo.svg" alt="Chatter" className="mx-auto mb-5 size-16" />
        {state === 'checking' ? <p>Checking for updates…</p> : <>
          <h1 className="text-2xl font-bold">Update Chatter to continue</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">{state === 'retry'
            ? 'Check your internet connection and try again.'
            : 'A newer version is available. Refresh Chatter to use it on this iPhone.'}</p>
          <button type="button" onClick={() => window.dispatchEvent(new Event('chatter-refresh'))}
            className="mt-6 w-full rounded-2xl bg-blue-600 px-4 py-4 font-bold text-white">
            {state === 'retry' ? 'Try again' : 'Update now'}
          </button>
        </>}
      </section>
    </main>
  );
}
