import {useEffect,useState} from 'react';
type Ask=(b:object)=>Promise<any>;
const chip='orb-chip';
export function Club({query,back}:{query:Ask;back:()=>void}){
 const [data,set]=useState<any>(),[round,play]=useState<any>(),[error,say]=useState(''),[name,write]=useState(''),[busy,wait]=useState(false);
 async function ask(body:object={}){
  wait(true);say('');
  try{const r=await query({action:'community',...body});
    if(r.round){play(r.round);await new Promise(resolve=>setTimeout(resolve,190));if(r.round.turn===15)set(await query({action:'community'}))}
    else set(r)
  }catch(e){say((e as Error).message);play(null)}
  finally{wait(false)}
 }
 useEffect(()=>{void ask()},[]);
 const level=Math.min(100,1+Math.floor(Number(data?.awards.xp??0)/150));
 const rank=['Bronze','Silver','Gold','Diamond','Legend'][level>=65?4:level>=35?3:level>=12?2:level>=5?1:0];
 const known=new Set<string>();
 for(const c of data?.catches||[]){
   const kind=['reef','shark','marlin','koi'].indexOf(c.game);
   const species=c.species===8?8+kind:(c.species<4?0:4)+(c.species+kind)%4;
   known.add(['Clownfish','Shark','Marlin','Koi','Octopus','Manta','Turtle','Lionfish','Jade Dragon','Star Whale','Ruby Kraken','Deepfang'][species]);
 }
 return <section className="mx-auto max-w-3xl space-y-4 py-5">
 <button className={chip} onClick={back}>← Lobby</button> <button className={chip} disabled={busy} onClick={()=>ask()}>Refresh</button>
 <h2 className="text-2xl font-bold">{rank} · Level {level} · {data?.awards.xp??0} XP</h2>
 <p className="text-sm text-yellow-200">{error}</p>
 <div className="rounded-2xl bg-sky-950 p-5">
 <h3 className="text-xl font-bold">Reef Sprint · Free weekly tournament</h3>
 <p className="my-2 text-sm">Tap 15 fish in 45 seconds. Faster correct taps score higher. Best weekly score counts for your club and XP. Resets Monday UTC. No coins required.</p>
 {round&&round.turn<15?<div><p>Target {round.turn+1}/15 · {round.points} pts</p><div className="flex gap-2">{[0,1,2].map(n=><button className="h-24 flex-1 rounded-lg bg-sky-700 text-4xl" disabled={busy} key={n} onClick={()=>ask({cmd:'hit',lane:n,turn:round.turn})}>{busy?'…':round.lane===n?'🐠':'·'}</button>)}</div></div>:<>
 {round&&<p>Score {round.points}</p>}<button className={chip} disabled={busy} onClick={()=>ask({cmd:'start'})}>Start sprint</button></>}
 </div>
 <div className="space-y-3 rounded-2xl bg-white/10 p-4">
 <h3 className="font-bold">{data?.club?.name??'Join a fishing club'}</h3>
 {data?.club?<><p>Invite code · <code className="select-all">{data.club.code}</code></p>
 {data.members.map((m:any)=><p key={m.username}>{m.online?'🟢':'○'} {m.username} · {m.score} pts</p>)}
 <button className={chip} onClick={()=>{if(confirm('Leave club?'))void ask({cmd:'leave'})}}>Leave club</button></>:<>
 <input className="w-full rounded p-2 text-slate-950 bg-white" value={name} onChange={e=>write(e.target.value)} placeholder="New club name or invite code"/>
 <button className={chip} disabled={busy} onClick={()=>ask({cmd:'create',name})}>Create club</button> <button className={chip} disabled={busy} onClick={()=>ask({cmd:'join',code:name.trim()})}>Join by code</button></>}
 </div>
 <div className="grid grid-cols-2 gap-3">{['leaders','teams'].map(k=><div className="rounded-xl bg-white/10 p-3" key={k}><strong>{k==='leaders'?'Top players':'Top teams'}</strong>{data?.[k]?.map((m:any,i:number)=><p className="truncate py-1 text-sm" key={i}>{i+1}. {m.username??m.name} · {m.score}</p>)}</div>)}</div>
 <h3>Catch collection · {known.size}/12</h3><p>{[...known].join(' · ')||'Catch fish with a cannon to fill your collection.'}</p>
 </section>
}
export function Monitor({query}:{query:Ask}){
 const [data,set]=useState<any>(),[error,say]=useState('');
 useEffect(()=>{let live=true;async function refresh(){try{const start=performance.now(),r=await query({action:'monitor'});if(live){set({...r,latency:Math.round(performance.now()-start)});say('')}}catch{if(live)say('Monitoring unavailable')}}void refresh();const t=setInterval(refresh,60000);return()=>{live=false;clearInterval(t)}},[]);
 return <div className="space-y-3"><p>{error||('Response time · '+(data?.latency??'…')+' ms · updates every minute')}</p>{[['alerts','Review · 5 or more account changes in a minute'],['reports','Player reports'],['activity','Play activity · 24 hours']].map(([key,title])=><div className="max-h-72 overflow-auto rounded-xl bg-white p-4" key={key}><strong>{title}</strong>{data?.[key]?.length?data[key].map((r:any,i:number)=><p className="border-t py-2" key={i}>{Object.entries(r).map(([k,v])=>k+' '+v).join(' · ')}</p>):<p>None</p>}</div>)}</div>
}
