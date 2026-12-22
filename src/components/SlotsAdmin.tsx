import {useEffect,useState} from 'react';
import {Arcade} from './Arcade';
const field="rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900";
const button="rounded-xl bg-indigo-700 px-4 py-2 font-semibold text-white disabled:opacity-50";
const headers={'X-Slots-Admin':'1','Content-Type':'application/json'};
function request(route:string,body:object={}){
  return fetch('/api/slots-admin/'+route,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
}
export function SlotsLogin(){
  const [recover,reset]=useState(false);
  const [active,setActive]=useState(false);
  const [mode,setMode]=useState<'loading'|'login'|'setup'|'retry'>('loading');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function check(){
    setError('');
    try{
      const response=await request('status');
      if(!response.ok)throw Error();
      const state=await response.json();
      setActive(state.active);
      setMode(state.configured?'login':'setup');
    }catch{setMode('retry');setError('Unable to reach Slots Admin. Please retry.');}
  }
  useEffect(()=>{void check()},[]);
  async function lock(){
    setActive(false);setMode('login');setBusy(true);
    try{if(!(await request('logout')).ok)throw Error();}
    catch{setError('Sign-out could not be confirmed. Clear site data on shared devices.');}
    finally{setBusy(false);}
  }
  if(active)return <Arcade role="super" exit={lock}/>;
  const setup=mode==='setup';
  return <main className="flex min-h-[100dvh] items-center justify-center bg-slate-950 p-5 text-slate-900">
    <section className="w-full max-w-md rounded-3xl bg-white p-7 shadow-xl">
      <p className="text-xs font-bold uppercase tracking-widest text-indigo-700">Chatter · Games</p>
      <h1 className="my-3 text-3xl font-bold">Slots Admin</h1>
      {mode==='loading'?<p>Checking session…</p>:mode==='retry'?<button className={button} onClick={check}>Retry</button>:
      <form key={String(recover)} className="space-y-4" onSubmit={async e=>{
        e.preventDefault();
        if(busy)return;
        const data=new FormData(e.currentTarget);
        const password=String(data.get('password'));
        if(setup&&password!==data.get('confirm')){setError('Passwords do not match.');return;}
        setBusy(true);setError('');
        try{
          const result=await request(recover?"recover":mode,{recovery:data.get("recovery"),code:data.get("code"),email:data.get('email'),password,key:data.get('key')});
          if(recover){if(result.ok){reset(false);setError('Password reset. Sign in and set up the authenticator again.')}else setError('Check the email, recovery key and new password.');return}
          if(result.status===428){setError('Enter your authenticator code.');return}
          if(result.ok||result.status===409){await check();return;}
          setError(result.status===429?'Too many attempts. Wait five minutes.':result.status===403?'Check your private setup key.':result.status===401?'Check your email, password and current authenticator code.':result.status===400?'Check the email and password length.':'Unable to sign in. Try again.');
        }catch{setError('Connection interrupted. Refresh to check your session.');}
        finally{setBusy(false);}
      }}>
        <p className="text-sm text-slate-600">{setup?'Create your separate admin login with your private setup key.':'Sign in with your Slots Admin account.'}</p>
        {recover&&<label className="block">One-time recovery key<input required name="recovery" className={field+' w-full'} type="password" autoComplete="off"/></label>}
        {!setup&&!recover&&<input name="code" className={field+' w-full'} placeholder="Authenticator code if enabled" autoComplete="one-time-code" inputMode="numeric"/>}
        {setup&&<label className="block">Setup key<input className={field+' mt-1 w-full'} name="key" type="password" required autoComplete="off"/></label>}
        <label className="block">Admin email<input className={field+' mt-1 w-full'} name="email" type="email" autoComplete="username" required/></label>
        <label className="block">{recover?'New password':'Password'}{setup?' (12–128 characters)':''}<input className={field+' mt-1 w-full'} type="password" name="password" autoComplete={recover||setup?'new-password':'current-password'} minLength={12} maxLength={128} required/></label>
        {setup&&<label className="block">Confirm password<input className={field+' mt-1 w-full'} name="confirm" type="password" autoComplete="new-password" required/></label>}
        <button disabled={busy} className={button+' w-full'}>{busy?'Please wait…':setup?'Create Super Admin account':recover?'Reset password':'Sign in'}</button>
        {!setup&&<button type="button" onClick={()=>{reset(!recover);setError('')}}>{recover?'Back to sign in':'Use a recovery key'}</button>}
      </form>}
      {error&&<p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
    </section>
  </main>
}
