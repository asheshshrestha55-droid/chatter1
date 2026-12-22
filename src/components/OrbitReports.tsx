import {useEffect,useState} from 'react';
const field='rounded-lg border border-slate-300 px-3 py-2 bg-white';
const button='rounded-lg bg-blue-700 px-4 py-2 text-white disabled:opacity-50';
type Row=Record<string,string|number|null>;
type Props={query:(body:object)=>Promise<any>};
function Grid({rows}:{rows:Row[]}){
 if(!rows.length)return <p>No records for this period.</p>;
 const keys=Object.keys(rows[0]);
 return <div className="max-h-96 overflow-auto rounded-xl bg-white"><table className="w-full whitespace-nowrap text-left text-sm"><thead className="sticky top-0 bg-slate-200"><tr>{keys.map(k=><th key={k} className="p-3 capitalize">{k.replaceAll('_',' ')}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i} className="border-t border-slate-100">{keys.map(k=><td key={k} className="px-3 py-2">{k==='id'&&['recharge','redeem','generate'].includes(String(r.kind))?<a className="underline text-blue-700" download={'orbit-receipt-'+r.id+'.txt'} href={'data:text/plain;charset=utf-8,'+encodeURIComponent(['ORBIT GAMES · POINTS RECEIPT','Transaction #'+r.id,String(r.created),'Operator '+r.operator,'Account '+r.account,'Action '+r.kind,'Points change '+r.amount,'Balance after '+r.balance].join('\n'))}>#{r.id} ↓</a>:r[k]??'—'}</td>)}</tr>)}</tbody></table></div>
}
export function Reports({query}:Props){
 const today=new Date().toISOString().slice(0,10);
 const [from,start]=useState(today),[to,end]=useState(today),[username,find]=useState('');
 const [rows,set]=useState<Row[]>([]),[totals,summary]=useState<Row[]>([]),[busy,wait]=useState(false),[error,say]=useState('');
 async function read(first=from,last=to){
   if(first>last||!first||!last){say('Choose a valid UTC date range.');return}
   wait(true);say('');set([]);summary([]);
   try{
    let before:string|undefined;const all:Row[]=[];
    do{
     const r=await query({action:'report',from:first,to:last,username:username.trim(),before});
     if(!before)summary(r.totals);
     all.push(...r.entries);before=r.more?String(r.entries.at(-1).id):undefined;
    }while(before);
    set(all);
   }catch(e){say((e as Error).message)}finally{wait(false)}
 }
 useEffect(()=>{void read()},[]);
 function download(){
   const csv=[Object.keys(rows[0]),...rows.map(r=>Object.values(r))].map(cols=>cols.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
   const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
   const a=document.createElement('a');a.href=url;a.download='orbit-statement.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000)
 }
 const [page,go]=useState(0);
 return <div className="space-y-4">
 <form className="flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();go(0);void read()}}>
 {[1,7,30].map(days=><button type="button" key={days} className={field} disabled={busy} onClick={()=>{
 const d=new Date(),last=d.toISOString().slice(0,10);d.setUTCDate(d.getUTCDate()-days+1);
 const first=d.toISOString().slice(0,10);go(0);start(first);end(last);void read(first,last)
 }}>{days===1?'Today':'Last '+days+' days'}</button>)}
 <label>From (UTC)<br/><input className={field} type="date" value={from} onChange={e=>start(e.target.value)}/></label>
 <label>Through (UTC)<br/><input className={field} type="date" value={to} onChange={e=>end(e.target.value)}/></label>
 <input className={field} placeholder="Exact username" aria-label="Exact username" value={username} onChange={e=>find(e.target.value)}/>
 <button disabled={busy} className={button}>{busy?'Loading…':'Run report'}</button>
 <button type="button" disabled={busy||!rows.length} onClick={download} className={button}>CSV · {rows.length}</button></form>
 <p role="status">{error}</p><strong>Daily totals · UTC</strong><Grid rows={totals}/>
 <strong>Transactions · {rows.length}</strong><p className="text-xs">Select a linked transfer ID to download a points receipt.</p><Grid rows={rows.slice(page*50,page*50+50)}/>
 <button className={field} disabled={!page} onClick={()=>go(page-1)}>Previous</button> {page+1} <button className={field} disabled={(page+1)*50>=rows.length} onClick={()=>go(page+1)}>Next</button></div>
}
export function Presence({query}:Props){
 const [rows,set]=useState<Row[]>([]),[error,say]=useState('');
 useEffect(()=>{let live=true;async function load(){try{const r=await query({action:'presence'});if(live){say('');set(r.people.map((x:any)=>({username:x.username,role:x.role,store_id:x.parent||'—',status:!x.enabled?'Disabled':x.online?'Online':'Away',daily_limit:x.daily_limit||'None',last_seen:x.seen_at})))}}catch{if(live)say('Presence unavailable')}}void load();const timer=setInterval(load,30000);return()=>{live=false;clearInterval(timer)}},[]);
 return <><p>{error||'Online means active in the last 90 seconds. Updates every 30 seconds.'}</p><Grid rows={rows}/></>
}
export function AccessSettings({query,checkpoint}:{query:Props['query'];checkpoint:string}){
 const [secret,seed]=useState(''),[recovery,key]=useState(''),[error,say]=useState(''),[busy,wait]=useState(false);
 return <form className="max-w-xl space-y-4 rounded-xl bg-white p-5" onSubmit={async e=>{
  e.preventDefault();const form=e.currentTarget;const data=new FormData(form);const action=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
  if(!action||busy)return;
  say('');wait(true);
  try{
    const r=await query({action,password:data.get('password'),code:data.get('code')});
    if(r.secret){seed(r.secret);key('')}
    if(r.recovery){seed('');key(r.recovery);form.reset();say(action==='finish'?'Authenticator enabled.':'Recovery key replaced.')}
  }catch{say('Check your password and code. Setup requires a persistent server secret and is available only before enrollment.')}finally{wait(false)}
 }}>
 <strong>Super Admin security</strong><p>Use a time-based authenticator app. Save the recovery key privately. It is shown once and replaces any earlier key.</p>
 <input className={field+' w-full'} name="password" autoComplete="current-password" placeholder="Current password" type="password" required/>
 {secret&&<div>Enter this setup key in your authenticator within 10 minutes.<code className="block select-all break-all bg-slate-100 p-2">{secret}</code></div>}
 <input name="code" className={field+' w-full'} inputMode="numeric" placeholder="6-digit authenticator code if enabled"/>
 <div className="flex flex-wrap gap-2"><button disabled={busy} className={button} value={secret?'finish':'begin'}>{secret?'Verify and enable':'Set up authenticator'}</button>
 <button disabled={busy} className={field} value="recoveryKey">New recovery key</button></div>
 <p>{error}</p>{recovery&&<div>Save this one-time recovery key<code className="block select-all break-all bg-yellow-50 p-2">{recovery}</code><button type="button" onClick={()=>key('')}>Hide key</button></div>}
 <p>Last local database snapshot · {checkpoint?new Date(checkpoint).toLocaleString():'Pending'}</p></form>
}
