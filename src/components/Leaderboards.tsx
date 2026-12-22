import { useEffect, useState } from 'react';
import { ArrowLeft, RefreshCw, Trophy } from 'lucide-react';
import type { RankedGame } from './gameResults';

const games={ludo:'Ludo',rush:'Chatter Rush',lake:'Drift Lake'};
type Data={
  balance:number;earned:number;week:string;
  leaders:{game:RankedGame;name:string;mine:boolean;place:number;score:number;award:number}[];
  history:{week:string;game:RankedGame;place:number;award:number}[];
};
function metric(game:RankedGame,score:number) {
  if(game==='lake') return (score/10).toFixed(1)+' kg';
  if(game==='rush') return score.toLocaleString()+' m';
  return score+(score===1?' win':' wins');
}
export function Leaderboards({token,back}:{token:string;back:()=>void}) {
  const [game,choose]=useState<RankedGame>('ludo');
  const [data,setData]=useState<Data>();
  const [error,fail]=useState(false);
  const [nonce,refresh]=useState(0);
  const [busy,loading]=useState(true);
  useEffect(()=>{
    const controller=new AbortController();
    async function read(){
      loading(true);
      try {
        const res=await fetch('/api/games/standings',{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal});
        if(!res.ok) throw Error();
        const result=await res.json();
        if(!controller.signal.aborted){setData(result);fail(false);}
      }catch{if(!controller.signal.aborted)fail(true);}
      finally{if(!controller.signal.aborted)loading(false);}
    }
    void read();
    const id=window.setInterval(()=>{if(!document.hidden)void read()},60000);
    return ()=>{controller.abort();clearInterval(id)};
  },[token,nonce]);
  const rows=data?.leaders.filter(r=>r.game===game)??[];
  return <section className="min-h-0 flex-1 overflow-y-auto bg-slate-50 text-slate-900 dark:bg-zinc-950 dark:text-white">
    <div className="mx-auto max-w-xl p-4">
      <div className="mb-3 flex items-center justify-between">
        <button onClick={back} className="flex min-h-11 items-center gap-1 font-semibold"><ArrowLeft size={18}/>Games</button>
        <button aria-label="Refresh rankings" disabled={busy} onClick={()=>refresh(n=>n+1)} className="p-3"><RefreshCw size={18} className={busy?'animate-spin':''}/></button>
      </div>
      <div className="rounded-3xl bg-gradient-to-br from-indigo-950 to-indigo-700 p-5 text-white">
        <div className="flex items-center justify-between"><span className="text-xs font-bold uppercase tracking-widest text-indigo-100">Weekly leaderboards</span><Trophy className="text-amber-300"/></div>
        <p className="mt-2 text-3xl font-black">{data?.earned??'—'} <span className="text-base font-medium">weekly points earned</span></p><p className="text-sm">Available to play · {data?.balance??"—"} pts</p>
        <div className="mt-4 flex gap-2">{['🥇 100','🥈 50','🥉 25'].map(prize=><span key={prize} className="flex-1 rounded-xl bg-white/15 py-2 text-center text-sm font-bold">{prize} pts</span>)}</div>
        <p className="mt-3 text-xs leading-5 text-indigo-100">Each game awards points Monday at 00:00 UTC. Weekly scores reset. Your points stay.</p>
      </div>
      <div className="my-4 flex gap-1 rounded-2xl bg-slate-200 p-1 dark:bg-zinc-800">
        {(Object.keys(games) as RankedGame[]).map(id=><button key={id} aria-pressed={game===id} onClick={()=>choose(id)}
          className={'min-h-11 flex-1 rounded-xl text-xs font-bold '+(id===game?'bg-white text-indigo-700 shadow-sm':'')}>{games[id]}</button>)}
      </div>
      <h2 className="text-lg font-bold">{{ludo:'Most wins · Solo and online',lake:'Heaviest catch',rush:'Longest run'}[game]}</h2>
      <p className="mb-3 text-xs opacity-70">This week · Ties go to the first player to reach the score.</p>
      {error && <p role="alert" className="py-4">Couldn’t refresh scores. Tap refresh to retry.</p>}
      {data&&!rows.length&&<p className="rounded-2xl bg-white p-6 text-center text-sm dark:bg-zinc-900">No scores yet. {game==='ludo'?'Win a match':game==='rush'?'Finish a run':'Land a fish'} to take the lead.</p>}
      {rows.map(r=><div key={r.place} className={'mb-2 flex items-center gap-3 rounded-2xl p-3 '+(r.mine?'bg-indigo-100 text-indigo-950 ring-1 ring-indigo-300':'bg-white dark:bg-zinc-900')}>
        <span className="w-8 text-center font-bold">{['🥇','🥈','🥉'][r.place-1]??'#'+r.place}</span>
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{r.name}{r.mine?' (you)':''}</p>
        {!!r.award&&<span className="text-xs opacity-75">{r.award} pts if held</span>}</div>
        <strong className="text-sm tabular-nums">{metric(game,r.score)}</strong>
      </div>)}
      {!!data?.history.length&&<><h3 className="mt-6 mb-2 font-bold">Your recent awards</h3>{data.history.map(h=><div key={h.game+h.week} className="flex justify-between py-2 text-xs"><span>Week of {h.week} · {games[h.game]} #{h.place}</span><b>+{h.award} pts</b></div>)}</>}
    </div>
  </section>
}
