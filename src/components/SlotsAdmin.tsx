import {useState,useEffect} from 'react';
type UserProfile={id:string;name:string;username:string};

type Row={revision:number;created_at:string;kind:string;amount:number;balance:number;actor:string|null;note:string|null;spin:{bet:number;win:number;grid:number[][]}|null};
type Wallet={balance:number;earned:number;revision:number;records:Row[];more:boolean;awards:{game:string;week:string;place:number;award:number}[]};
const field="rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900";
const button="rounded-xl bg-indigo-700 px-4 py-2 font-semibold text-white disabled:opacity-50";
type Props={users:UserProfile[];lock:()=>void};

export function SlotsAdmin(props:Props){
  const [search,setSearch]=useState('');
  const [id,select]=useState('');
  const player=props.users.find(u=>u.id===id);
  const results=props.users.filter(u=>(u.name+' @'+u.username).toLowerCase().includes(search.trim().toLowerCase()));
  return <main className="flex-1 overflow-auto bg-slate-100 text-sm text-slate-900">
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-7">
      <div className="flex flex-wrap items-center gap-4"><h1 className="mr-auto text-2xl font-bold">Slots accounts</h1><a className="text-indigo-700" href="/admin">Main admin</a><button className={field} onClick={props.lock}>Sign out</button></div>
      <div className="grid items-start gap-5 md:grid-cols-[16rem_1fr]">
        <aside className="rounded-2xl bg-white p-3 shadow-sm">
          <input className={field+' w-full'} placeholder="Find name or username" aria-label="Search accounts" value={search} onChange={e=>setSearch(e.target.value)}/>
          <div className="mt-2 max-h-40 overflow-auto md:max-h-[65vh]">{results.map(u=><button key={u.id} onClick={()=>select(u.id)} className={'block w-full truncate rounded-xl p-3 text-left '+(id===u.id?'bg-indigo-100 text-indigo-900':'hover:bg-slate-50')}><strong>{u.name}</strong><br/>@{u.username}</button>)}{!results.length&&'No accounts found'}</div>
        </aside>
        {player?<Account key={id} {...props} player={player}/>:<p className="rounded-2xl bg-white p-8">Select a player to view their points and records.</p>}
      </div>
    </div>
  </main>
}

function Account({player,users,lock}:Props & {player:UserProfile}){
  const [wallet,setWallet]=useState<Wallet|null>(null);
  const [tab,setTab]=useState('Transactions');
  const [amount,setAmount]=useState('');
  const [note,setNote]=useState('');
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(true);
  const [reset,setReset]=useState('');

  const path='/api/slots-admin/wallet/'+encodeURIComponent(player.id);
  const points=Number(amount);
  async function load(view:string,before?:number,signal?:AbortSignal){
    setBusy(true);
    try{
      const res=await fetch(path,{method:'POST',headers,signal,body:JSON.stringify({action:'read',before,spins:view==='Spins'})});
      if(res.status===403)return lock();
      if(!res.ok)throw Error();
      const data:Wallet=await res.json();
      if(!signal?.aborted)setWallet(prev=>before&&prev?{...data,records:[...prev.records,...data.records]}:data);
    }catch{if(!signal?.aborted){setWallet(null);setStatus('Could not load the wallet. Refresh to try again.');}}
    finally{if(!signal?.aborted)setBusy(false);}
  }
  useEffect(()=>{
    const controller=new AbortController();
    void load('Transactions',undefined,controller.signal);
    return ()=>controller.abort();
  },[player.id]);
  async function adjust(action:'credit'|'redeem'){
    if(!wallet||busy||!window.confirm((action==='credit'?'Add ':'Redeem ')+points+' points for @'+player.username+'?'))return;
    setBusy(true);
    setStatus('');
    try{
      const res=await fetch(path,{method:'POST',headers,body:JSON.stringify({action,amount:points,note,revision:wallet.revision})});
      if(res.status===403)return lock();
      if(res.ok){setAmount('');setNote('');setStatus('Recorded '+action+' of '+points+' points.');}
      else if(res.status===409)setStatus('No change made. Check the latest balance before trying again.');
      else throw Error();
    }catch{setStatus('Could not confirm the change. Check transactions before retrying.');}
    setTab('Transactions');
    await load('Transactions');
  }
  async function issue(){
    if(!window.confirm('Email a password reset code to @'+player.username+'? This affects their entire Chatter account.'))return;
    setBusy(true);setReset('');setStatus('');
    try{
      const res=await fetch('/api/slots-admin/reset/'+encodeURIComponent(player.id),{method:'POST',headers});
      if(res.status===403)return lock();
      if(!res.ok)throw Error();
      setReset('Reset code emailed to the player. It expires in 15 minutes.');
    }catch{setStatus('Could not send the email. Only verified member accounts are eligible.');}finally{setBusy(false);}
  }
  const invalid=busy||!Number.isSafeInteger(points)||points<1||!note.trim();
  return <section className="min-w-0 space-y-4">
    <div className="rounded-2xl bg-slate-900 p-5 text-white">
      <button className="float-right text-sky-200" disabled={busy} onClick={()=>{setStatus('');void load(tab)}}>Refresh</button>
      <h2 className="break-words font-semibold">{player.name} · @{player.username}</h2>
      <p className="my-3 text-3xl font-bold">{wallet?.balance.toLocaleString()??'—'} points</p>
      <p className="text-slate-300">Lifetime leaderboard awards · {wallet?.earned??'—'} points</p>
    </div>
    <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
      <div className="flex flex-wrap gap-2">
        <input className={field+' w-32'} type="number" min="1" step="1" placeholder="Points" aria-label="Points" value={amount} disabled={busy} onChange={e=>setAmount(e.target.value)}/>
        <input className={field+' min-w-0 flex-1'} placeholder="Reason (required)" aria-label="Reason" maxLength={160} disabled={busy} value={note} onChange={e=>setNote(e.target.value)}/>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={button} onClick={()=>adjust('credit')} disabled={!wallet||invalid}>Add points</button>
        <button className={field+' disabled:opacity-40'} onClick={()=>adjust('redeem')} disabled={!wallet||invalid||points>wallet.balance}>Redeem points</button>
        <button className="ml-auto text-indigo-700" disabled={busy} onClick={issue}>Email password reset code</button>
      </div>
      {reset&&<div className="rounded-lg bg-amber-50 p-3">{reset} <button className="underline" onClick={()=>setReset('')}>Hide</button></div>}
      <p role="status">{busy?'Updating…':status}</p>
    </div>
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap gap-2">{['Transactions','Spins','Awards'].map(t=><button key={t} className={t===tab?button:field} disabled={busy} onClick={()=>{setTab(t);setWallet(null);void load(t)}}>{t}</button>)}</div>
      <p className="mb-2 text-xs text-slate-500">Spin and transaction history starts when tracking was enabled. Weekly awards are listed separately.</p>
      {wallet&&(tab==='Awards'?wallet.awards.length?wallet.awards.map(a=><p key={a.week+a.game} className="border-t py-3">{a.week} · {a.game} · Place {a.place} · +{a.award} pts</p>):'No awards yet.':<>
        {!wallet.records.length&&'No records yet.'}
        {wallet.records.map(r=><article className="flex justify-between gap-3 border-t border-slate-100 py-3" key={r.revision}>
          <div className="min-w-0 break-words"><strong className="capitalize">{r.kind}</strong> · {new Date(r.created_at).toLocaleString()}
            {r.spin?<p>Bet {r.spin.bet} · Won {r.spin.win}</p>:<p>{r.note} · @{users.find(u=>u.id===r.actor)?.username??r.actor}</p>}
          </div><div className="shrink-0 text-right"><strong className={r.amount<0?'text-rose-700':'text-emerald-700'}>{r.amount>0?'+':''}{r.amount} pts</strong><p>Balance {r.balance}</p></div>
        </article>)}
        {wallet.more&&<button disabled={busy} className={field} onClick={()=>load(tab,wallet.records[wallet.records.length-1].revision)}>Older records</button>}
      </>)}
    </div>
  </section>
}

const headers={'X-Slots-Admin':'1','Content-Type':'application/json'};
function request(route:string,body:object={}){
  return fetch('/api/slots-admin/'+route,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
}
export function SlotsLogin(){
  const [users,setUsers]=useState<UserProfile[]|null>(null);
  const [mode,setMode]=useState<'loading'|'login'|'setup'|'retry'>('loading');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function check(){
    setError('');
    try{
      const response=await request('status');
      if(!response.ok)throw Error();
      const state=await response.json();
      if(state.active){
        const players=await request('players');
        if(!players.ok)throw Error();
        setUsers(await players.json());
      }
      setMode(state.configured?'login':'setup');
    }catch{setMode('retry');setError('Unable to reach Slots Admin. Please retry.');}
  }
  useEffect(()=>{void check()},[]);
  async function lock(){
    setUsers(null);setMode('login');setBusy(true);
    try{if(!(await request('logout')).ok)throw Error();}
    catch{setError('Sign-out could not be confirmed. Clear site data on shared devices.');}
    finally{setBusy(false);}
  }
  if(users)return <div className="flex h-[100dvh] flex-col"><SlotsAdmin users={users} lock={lock}/></div>;
  const setup=mode==='setup';
  return <main className="flex min-h-[100dvh] items-center justify-center bg-slate-950 p-5 text-slate-900">
    <section className="w-full max-w-md rounded-3xl bg-white p-7 shadow-xl">
      <p className="text-xs font-bold uppercase tracking-widest text-indigo-700">Chatter · Games</p>
      <h1 className="my-3 text-3xl font-bold">Slots Admin</h1>
      {mode==='loading'?<p>Checking session…</p>:mode==='retry'?<button className={button} onClick={check}>Retry</button>:
      <form className="space-y-4" onSubmit={async e=>{
        e.preventDefault();
        if(busy)return;
        const data=new FormData(e.currentTarget);
        const password=String(data.get('password'));
        if(setup&&password!==data.get('confirm')){setError('Passwords do not match.');return;}
        setBusy(true);setError('');
        try{
          const result=await request(mode,{email:data.get('email'),password,key:data.get('key')});
          if(result.ok||result.status===409){await check();return;}
          setError(result.status===429?'Too many attempts. Wait five minutes.':result.status===403?'Check your private setup key.':result.status===401?'Check your Slots Admin email and password.':result.status===400?'Check the email and password length.':'Unable to sign in. Try again.');
        }catch{setError('Connection interrupted. Refresh to check your session.');}
        finally{setBusy(false);}
      }}>
        <p className="text-sm text-slate-600">{setup?'Create your separate admin login with your private setup key.':'Sign in with your Slots Admin account.'}</p>
        {setup&&<label className="block">Setup key<input className={field+' mt-1 w-full'} name="key" type="password" required autoComplete="off"/></label>}
        <label className="block">Admin email<input className={field+' mt-1 w-full'} name="email" type="email" autoComplete="username" required/></label>
        <label className="block">Password{setup?' (12–128 characters)':''}<input className={field+' mt-1 w-full'} type="password" name="password" autoComplete={setup?'new-password':'current-password'} minLength={12} maxLength={128} required/></label>
        {setup&&<label className="block">Confirm password<input className={field+' mt-1 w-full'} name="confirm" type="password" autoComplete="new-password" required/></label>}
        <button disabled={busy} className={button+' w-full'}>{busy?'Please wait…':setup?'Create Slots Admin account':'Sign in'}</button>
      </form>}
      {error&&<p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
    </section>
  </main>
}
