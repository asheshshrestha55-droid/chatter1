import {useCallBusy} from './callActivity';
import { createContext, useEffect, useState, type ReactNode } from 'react';

const fallback = {latest:'0.12.0', minimum:'0.5.0'};
const valid = (v: unknown): v is string => typeof v === 'string' && /^\d+\.\d+\.\d+$/.test(v);
function older(a: string, b: string) {
  const left = a.split('.').map(Number), right = b.split('.').map(Number);
  for (let i=0;i<3;i++) if (left[i] !== right[i]) return left[i] < right[i];
  return false;
}
function installed() {
  if (!/Android/i.test(navigator.userAgent) || window.top !== window) return '';
  const w = window as Window & {chatterInstallerVersion?:string; chatterPermissionResult?:unknown};
  return valid(w.chatterInstallerVersion) ? w.chatterInstallerVersion :
    typeof w.chatterPermissionResult === 'function' ? '0.5.0' : '';
}
function reminder(version:string) {
  try {return Number(localStorage.getItem('chatter:remind:'+version)) || 0;} catch {return 0;}
}
export const UpdateContext = createContext<{version:string; open:()=>void} | null>(null);

function UpdateActions({version}:{version:string}) {
  const [notice, setNotice] = useState('');
  const [showLink, setShowLink] = useState(false);
  const file = 'Chatter-'+version+'.apk';
  const url = 'https://chatter-133o.onrender.com/api/android/'+file;
  const shell = window as Window & {
    chatterInstallerVersion?:string;
    ReactNativeWebView?:{postMessage:(value:string)=>void};
  };
  const native = valid(shell.chatterInstallerVersion) && typeof shell.ReactNativeWebView?.postMessage === 'function';
  const [requested, setRequested] = useState(false);
  const requestDownload = () => {
    setRequested(true);
    setNotice('Open '+file+' from Android Downloads, then tap Update. If no download appears, copy the link and open it in Chrome.');
  };
  const update = () => {
    try {
      if (!shell.ReactNativeWebView) throw Error();
      shell.ReactNativeWebView.postMessage(JSON.stringify({type:'installChatter',version}));
      setNotice('Confirm the Android prompts. If nothing opens, use Manual download.');
    } catch {
      setNotice('The installer could not open. Use Update now above.');
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setNotice('Link copied. Paste it in Chrome, then open the downloaded APK and tap Update.');
    } catch {
      setShowLink(true);
      setNotice('Copy this link and open it in Chrome.');
    }
  };
  return <div className="mt-5">
    {native ? <button type="button" onClick={update} className="block w-full rounded-xl bg-teal-700 p-3 font-semibold text-white">Update now</button> :
      <a href={'/api/android/manual/'+file} onClick={requestDownload} className="block w-full rounded-xl bg-teal-700 p-3 font-semibold text-white">{requested?'Download again':'Update now'}</a>}
    {!requested && <p className="mt-2 text-xs text-slate-600">{native?'Chatter checks the update and opens the Android installer.':'Open the APK from Downloads to finish updating.'}</p>}
    {notice && <p role="status" className="mt-3 text-sm text-slate-700">{notice}</p>}
    {showLink && <input readOnly aria-label="APK link" className="mt-2 w-full select-text rounded border bg-white p-2 text-slate-950" value={url} onFocus={e=>e.target.select()} />}
    <div className="mt-2 flex flex-wrap justify-center gap-1 text-sm font-semibold">
      {native && <a href={'/api/android/manual/'+file} onClick={requestDownload} className="rounded-xl bg-teal-50 px-3 py-3 text-teal-800">Manual download</a>}
      <button type="button" onClick={copy} className="rounded-xl px-3 py-3 text-teal-800">Copy link</button>
    </div>
  </div>;
}

type State = 'checking' | 'required' | 'ready';

// Newer installers identify themselves independently of the old permission bridge.
export function checkAndroidShell(): State {
  if (!/Android/i.test(navigator.userAgent) || window.top !== window) return 'ready';
  const shell = window as Window & { chatterInstallerVersion?: string; chatterPermissionResult?: unknown; ReactNativeWebView?: unknown };
  if (valid(shell.chatterInstallerVersion) || typeof shell.chatterPermissionResult === 'function') return 'ready';
  if (document.getElementById('chatter-mobile-theme')) return 'required';
  return shell.ReactNativeWebView || /; wv\)/.test(navigator.userAgent) ? 'checking' : 'ready';
}

export function AndroidUpdateGate({children}: {children: ReactNode}) {
  const busy=useCallBusy();
  const [requested, setRequested] = useState(false);
  const [release, setRelease] = useState(fallback);
  const [current, setCurrent] = useState(installed);
  const [now, setNow] = useState(Date.now);
  const [later, setLater] = useState({version:'',until:0});
  const [state, setState] = useState(checkAndroidShell);
  useEffect(() => {
    if (!/Android/i.test(navigator.userAgent)) return;
    let settled = false;
    let timer: number | undefined;
    function check() {
      const status = checkAndroidShell();
      setCurrent(installed());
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
  useEffect(() => {
    if (!current && state !== 'required') return;
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if (document.hidden || pending) return;
      pending = true;
      setNow(Date.now());
      try {
        const response = await fetch('/api/android/version',{cache:'no-store',signal:controller.signal});
        if (!response.ok) return;
        const data = await response.json();
        if (valid(data.latest) && valid(data.minimum) && !older(data.latest,data.minimum) && !controller.signal.aborted) {
          setRelease(data);
        }
      } catch { /* Retain the last known release while offline. */ }
      finally { pending = false; }
    }
    void refresh();
    const interval = window.setInterval(refresh, 5*60*1000);
    document.addEventListener('visibilitychange',refresh);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange',refresh);
    };
  }, [current,state]);
  const version = release.latest;
  const file = 'Chatter-'+version+'.apk';
  const installer = 'https://github.com/asheshshrestha55-droid/chatter1/releases/download/expo-v'+version+'/'+file;
  const required = state === 'required' || (!!current && older(current,release.minimum));
  const snoozed = Math.max(reminder(version),later.version===version ? later.until : 0);
  if (busy || (state === 'ready' && !required)) return <>
    <UpdateContext.Provider value={current && older(current,version) ? {version,open:()=>setRequested(true)} : null}>
      {children}
    </UpdateContext.Provider>
    {!busy && current && older(current,version) && (requested || snoozed <= now) && (
      <div className="fixed inset-0 z-[999] grid place-items-center overflow-y-auto bg-slate-950/50 p-4">
        <section role="dialog" aria-labelledby="android-update-title" className="w-full max-w-sm rounded-3xl bg-white p-6 text-center text-slate-950 shadow-xl">
          <img src="/chatter-logo.svg" alt="" className="mx-auto mb-4 size-16"/>
          <h2 id="android-update-title" className="text-xl font-bold">Chatter {version} is available</h2>
          <p className="mt-2 text-sm text-slate-600">{version==='0.12.0' ? 'Get live call controls and open verified updates directly in Android.' : 'A new Android update is ready to install.'}</p>
          <UpdateActions key={version} version={version}/>
          <button type="button" className="mt-2 w-full p-3 font-semibold text-teal-800" onClick={()=>{
            const until = Date.now()+86400000;
            setRequested(false);
            setLater({version,until});
            try {localStorage.setItem('chatter:remind:'+version,String(until));} catch {}
          }}>Remind me later</button>
          <p className="text-xs text-slate-500">Installed {current} · Reminders pause for 24 hours</p>
        </section>
      </div>
    )}
  </>;
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-slate-50 p-6 text-center text-slate-950">
      <section className="m-auto w-full max-w-sm rounded-3xl bg-white p-6 shadow-lg" role="alert">
        <img src="/chatter-logo.svg" alt="Chatter" className="mx-auto mb-5 size-16" />
        {state === 'checking' ? <p>Checking your Chatter version…</p> : <>
          <h1 className="text-2xl font-bold">Update Chatter to continue</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">Version {version} is required to keep using Chatter.</p>
          <UpdateActions key={version} version={version}/>
          <p className="mt-4 text-sm leading-6 text-slate-600">Check Downloads for {file}. Open the file, tap Update, then reopen Chatter. Keep your current app installed.</p>
          <a href={installer} className="mt-4 inline-block p-2 font-semibold text-blue-700 underline">Backup download</a>
        </>}
      </section>
    </main>
  );
}
