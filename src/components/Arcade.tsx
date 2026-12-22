import {Monitor} from './OrbitClub';
import {orbitHeaders,rememberOrbit,installed} from './orbitNative';
import {Reports,Presence,AccessSettings} from './OrbitReports';
import {OrbitLobby,gameName} from './OrbitLobby';
import {useState,useEffect} from 'react';
import {GamePicker} from './GamePicker';
type Account={id:number;username:string;balance:number;revision:number;enabled:boolean;created:string};
type Entry={id:string;account:string;operator:string;kind:string;created:string;amount:number;balance:number;actor_balance:number;actor:number;spin?:{room?:string;boss?:boolean;game?:string;bet:number;win:number}};
type Data=Account & {expires?:string;checkpoint:string;pool:number;claimed:boolean;available:boolean;accounts:Account[];events:Entry[];more:boolean};
const btn="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-40";
const input="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900";
const cell="whitespace-nowrap px-4 py-3 text-left";
const labels:Record<string,string>={limit:'Daily limit',fund:'Fund wheel',returnPool:'Return to balance',daily:'Daily wheel',create:'Create',generate:'Generate coins',recharge:'Recharge',redeem:'Redeem',password:'Reset password',disable:'Disable',enable:'Enable',spin:'Spin'};
export function Arcade({role,exit,embedded=false}:{embedded?:boolean;role:'super'|'store'|'player';exit?:()=>void}){
 const owner=role==='super',player=role==='player',child=owner?'store':'player';
 const [data,set]=useState<Data|null>(null);
 const [busy,wait]=useState(true),[msg,say]=useState(''),[play,start]=useState(false);
 const [tab,change]=useState(player?'Lobby':'Accounts'),[search,find]=useState(''),[page,go]=useState(0),[sort,order]=useState('Newest');
 const [dialog,open]=useState<{action:string;target:Account}|null>(null);
 const title=owner?'Super Admin':player?'Player':'Store';
 const path=owner?'/api/slots-admin/':'/api/arcade/'+role+'/';
 async function call(op:string,body:object){
   const r=await fetch(path+op,{method:'POST',headers:{...(player?orbitHeaders():{}),'X-Slots-Admin':'1','Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
   if(!r.ok){
    if(r.status===401||r.status===403){if(player)rememberOrbit();start(false);set(null);open(null);if(owner)exit?.();}
    throw Error((await r.json().catch(()=>null))?.error??(r.status===429?'Wait a minute before retrying.':op==='login'?'Check your username, password and account status.':'Please sign in again.'));
   }
   if(player&&op==='logout')rememberOrbit();
   if(installed&&player&&op==='login'){
     if(r.status!==200)throw Error('Please update Orbit before signing in.');
     const {session}=await r.json();
     if(!session)throw Error('Missing player session. Please sign in again.');
     rememberOrbit(session);return null;
   }
   return r.status===204?null:r.json();
 }
 async function run(op='console',body:Record<string,unknown>={action:'read'}){
   wait(true);say('');
   try{
    const result=await call(op,body);
    if(op==='logout'){change(player?'Lobby':'Accounts');set(null);open(null);return;}
    if(body.action==='read'){set(prev=>body.before&&prev?{...result,events:[...prev.events,...result.events]}:result);}
    else{if(op==='login'&&player)change('Lobby');open(null);set(await call('console',{action:'read'}));go(0);find('');say(op==='login'?'':'Saved.');}
   }catch(e){if(op!=='login'&&body.action!=='read')open(null);say(e instanceof Error?e.message:'Refresh and check records before retrying.');}
   finally{wait(false);}
 }
 useEffect(()=>{if(!embedded)document.title=title+' · Orbit Slots';void run()},[]);
 const size=embedded?'min-h-0 flex-1 overflow-auto':'h-[100dvh]';
 useEffect(()=>{
   if(!data||owner)return;
   const tick=setInterval(()=>{if(!document.hidden)void call('console',{action:'presence'}).catch(()=>{})},45000);
   return ()=>clearInterval(tick);
 },[data?.id,owner]);
 useEffect(()=>{
  if(!data?.expires||!player)return;
  const timer=window.setTimeout(()=>{start(false);set(null);change('Lobby');say('Session ended. Sign in again to continue.')},Math.max(0,Date.parse(data.expires)-Date.now()));
  return ()=>clearTimeout(timer)
 },[data?.expires,player]);
 if(!data)return <main className={'flex items-center justify-center bg-slate-950 p-5 text-slate-900 '+size}>
 <form className="w-full max-w-sm space-y-4 rounded-3xl bg-white p-7" onSubmit={e=>{e.preventDefault();void run('login',Object.fromEntries(new FormData(e.currentTarget)) as Record<string,unknown>)}}>
 <p className="text-xs font-bold uppercase tracking-widest text-blue-700">Orbit Slots</p><h1 className="text-2xl font-bold">{title} sign in</h1>{player&&<p className="text-sm text-slate-600">Use your store login details. Ask your store to reset a forgotten password.</p>}
 {owner?<button type="button" className={btn} onClick={()=>run()}>Reload</button>:<>
 {!player&&<p className="text-sm">Ask Super Admin to reset a forgotten store password.</p>}
 <label className="block">Username<input className={input+' mt-1 w-full'} autoComplete="username" name="username" required/></label>
 <label className="block">Password<input className={input+' mt-1 w-full'} name="password" type="password" autoComplete="current-password" required/></label>
 <button disabled={busy} className={btn+' w-full'}>Sign in</button></>}
 {msg!=='Sign in again'&&<p role="alert">{msg}</p>}</form></main>;
 if(play&&player)return <div className={'flex flex-col '+size}><GamePicker token="" game="orbit" select={()=>{start(false);void run()}}>{null}</GamePicker></div>;
 if(player&&tab==='Lobby')return <OrbitLobby query={body=>call("console",body)} expires={data.expires} timer={async minutes=>{const r=await call('console',{action:'timer',minutes});set(d=>d?{...d,expires:r.expires}:null)}} profile={()=>call('console',{action:'profile'})} claimed={data.claimed} available={data.available} daily={()=>call('console',{action:'daily'})} table={body=>call('table',body)} user={data.username} size={size} wallet={data} orbit={()=>start(true)} history={()=>{change('History');void run()}} logout={()=>void run('logout',{})} refresh={()=>void run()} send={body=>call('spin',body)}/>;
 const list=data.accounts.filter(x=>(x.username+' '+x.id).includes(search.toLowerCase())).sort((a,b)=>sort==='Balance'?b.balance-a.balance:sort==='Username'?a.username.localeCompare(b.username):b.id-a.id);
 const actions=dialog?.action??'';
 const tabs=player?['Lobby','History','Spins','Reports']:['Accounts','Reports','Online',...(owner?['Security','Monitor']:[]),'History','Recharges','Redemptions','Spins',...(owner?['Generated']:[])];
 const filter:Record<string,string>={Recharges:'recharge',Redemptions:'redeem',Spins:'spin',Generated:'generate'};
 return <main className={'flex flex-col overflow-auto bg-slate-100 text-sm text-slate-900 '+size}>
 <header className="flex flex-wrap items-center gap-4 bg-slate-950 px-5 py-4 text-white"><strong className="mr-auto text-lg">Orbit Slots</strong><span>{data.username} · {title}</span><strong className="text-amber-300">{data.balance.toLocaleString()} coins</strong><button disabled={busy} onClick={()=>exit?exit():run('logout',{})}>Sign out</button></header>
 <div className="flex flex-1 flex-col md:flex-row">
 <nav className="flex gap-1 overflow-auto bg-slate-800 p-3 md:w-48 md:flex-col">{tabs.map(t=><button key={t} className={'whitespace-nowrap rounded-lg px-4 py-3 text-left text-white '+(tab===t?'bg-blue-600':'hover:bg-slate-700')} onClick={()=>{change(t);find('');go(0)}}>{t==='Accounts'?(owner?'Stores':'Players'):t}</button>)}</nav>
 <section className="min-w-0 flex-1 space-y-4 p-4 sm:p-7">
 <div className="flex flex-wrap items-center gap-3"><h1 className="mr-auto text-2xl font-bold">{tab==='Accounts'?(owner?'Stores':'Players'):tab}</h1>
 <button className={input} disabled={busy} onClick={()=>run()}>Refresh</button>
 {player?<button className={btn} onClick={()=>change('Lobby')}>Game lobby</button>:<>
 {owner&&<button className={btn} onClick={()=>open({action:'generate',target:data})}>Generate coins</button>}
 <button className={btn} onClick={()=>open({action:'create',target:data})}>+ Create {child}</button></>}</div>
 <p className="text-slate-600">{owner?'Generate coins here, then recharge a store.':player?'Game coins only. Contact your store for balance changes.':'Recharges use your store balance. Redeemed coins return to your store.'}</p>
 {!player&&<a className="inline-block font-semibold text-blue-700" href={owner?'/slots/store':'/slots/play'} target="_blank" rel="noopener noreferrer">Open {child} sign-in ↗</a>}
 {msg&&<p role="status" className="rounded-lg bg-white p-3">{msg}</p>}
 {!owner&&!player&&<div className="flex flex-wrap items-center gap-3 rounded-xl bg-indigo-950 p-4 text-white"><strong>Daily wheel · {data.pool} coins</strong><span>{data.pool<10?'Paused · 10 coins required':'Active'}</span><button disabled={busy||!data.balance} className={btn} onClick={()=>open({action:'fund',target:data})}>Fund wheel</button><button className={btn} disabled={busy||!data.pool} onClick={()=>open({action:'returnPool',target:data})}>Return to balance</button><small className="w-full">Players get one free spin per UTC day. Prizes of 1–10 coins come only from this pool.</small></div>}
 {tab==='Monitor'?<Monitor query={body=>call('console',body)}/>:tab==='Reports'?<Reports query={body=>call('console',body)}/>:tab==='Online'?<Presence query={body=>call('console',body)}/>:tab==='Security'&&owner?<AccessSettings checkpoint={data.checkpoint} query={body=>call('security',body)}/>:tab==='Accounts'?<>
 <div className="flex flex-wrap gap-2"><input className={input} placeholder="Search username or ID" value={search} onChange={e=>{find(e.target.value);go(0)}}/><select className={input} aria-label="Sort accounts" value={sort} onChange={e=>{order(e.target.value);go(0)}}>{['Newest','Balance','Username'].map(x=><option key={x}>{x}</option>)}</select><button onClick={()=>{go(0);find('');order('Newest')}}>Reset</button></div>
 <div className="overflow-auto rounded-xl bg-white shadow-sm"><table className="w-full"><thead className="bg-slate-200"><tr>{['Actions','Status','ID','Account','Coins','Registered'].map(x=><th className={cell} key={x}>{x}</th>)}</tr></thead>
 <tbody>{list.slice(page*20,page*20+20).map(x=><tr key={x.id} className="border-t border-slate-100">
 <td className={cell}><select className={input} aria-label={'Manage '+x.username} value="" onChange={e=>open({action:e.target.value,target:x})}><option disabled value="">Manage</option>{['recharge','redeem','limit','password',x.enabled?'disable':'enable'].map(a=><option key={a} value={a}>{labels[a]}</option>)}</select></td>
 <td className={cell}><button role="switch" aria-checked={x.enabled} className={x.enabled?'text-blue-700':'text-slate-500'} onClick={()=>open({action:x.enabled?'disable':'enable',target:x})}>{x.enabled?'● Active':'○ Disabled'}</button></td>
 <td className={cell}>{x.id}</td><td className={cell}>{x.username}</td><td className={cell}>{x.balance}</td><td className={cell}>{new Date(x.created).toLocaleDateString()}</td></tr>)}</tbody></table>
 {!list.length&&<p className="p-6">No matching accounts.</p>}</div>
 <div className="flex items-center justify-end gap-3">{list.length} accounts<button className={input} disabled={!page} onClick={()=>go(page-1)}>Previous</button>{page+1}<button className={input} disabled={list.length<=(page+1)*20} onClick={()=>go(page+1)}>Next</button></div>
 </>:<>
 <div className="overflow-auto rounded-xl bg-white"><table className="w-full"><thead><tr>{['Date','By','Account','Action','Change','Account balance','Details'].map(t=><th className={cell} key={t}>{t}</th>)}</tr></thead>
 <tbody>{data.events.filter(x=>!filter[tab]||x.kind===filter[tab]).map(x=><tr className="border-t border-slate-100" key={x.id}>{[new Date(x.created).toLocaleString(),x.operator,x.account,labels[x.kind],x.amount,x.balance,x.spin?gameName(x.spin.game)+(x.spin.room?' · '+x.spin.room+(x.spin.boss?' · Boss':''):'')+' · Bet '+x.spin.bet+' · Won '+x.spin.win:''].map((v,i)=><td key={i} className={cell}>{v}</td>)}</tr>)}</tbody></table>
 <p className="p-4 text-slate-500">{data.events.length} recent records loaded</p></div>
 {data.more&&<button disabled={busy} className={btn} onClick={()=>run('console',{action:'read',before:data.events.at(-1)?.id})}>Load older records</button>}</>}
 </section></div>
 {dialog&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
 <form role="dialog" className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void run('console',{action:actions,id:dialog.target.id,revision:data.revision,targetRevision:dialog.target.revision,username:f.get('username'),password:f.get('password'),amount:Number(f.get('amount'))})}}>
 <h2 className="text-xl font-bold">{labels[actions]} {actions==='create'?child:'· '+dialog.target.username}</h2>
 {actions==='create'&&<label className="block">Username<input className={input+' w-full'} required name="username" pattern="[a-zA-Z0-9_]{3,32}" autoComplete="off"/></label>}
 {['create','password'].includes(actions)&&<label className="block">Password · 8–128 characters<input className={input+' w-full'} required name="password" type="password" minLength={8} maxLength={128} autoComplete="new-password"/></label>}
 {actions==='limit'&&<label className="block">{owner?'Daily store recharges':'Daily player stakes'} · UTC · 0 removes limit<input type="number" required min={0} max={2147483647} name="amount" className={input+' w-full'}/></label>}
 {['fund','returnPool','generate','recharge','redeem'].includes(actions)&&<label className="block">Coins<input className={input+' w-full'} type="number" name="amount" required min={1} max={Math.max(1,actions==='returnPool'?data.pool:actions==='generate'?2147483647:actions==='redeem'?dialog.target.balance:data.balance)}/></label>}
 {((actions==='recharge'&&!data.balance)||(actions==='redeem'&&!dialog.target.balance))?<p role="alert">{actions==='redeem'?'This account has no coins to redeem.':owner?'Generate coins before recharging a store.':'Ask Super Admin to fund your store first.'}</p>:null}
 <div className="flex justify-end gap-4"><button type="button" onClick={()=>open(null)}>Cancel</button><button className={btn} disabled={busy||(actions==='recharge'&&!data.balance)||(actions==='redeem'&&!dialog.target.balance)}>Confirm</button></div></form></div>}
 </main>
}
