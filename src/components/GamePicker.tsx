import {orbitHeaders,installed} from './orbitNative';
import { ArrowLeft, ChevronRight, Dices, Zap, Fish, Orbit, Trophy, Crosshair, Target, Crown } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Leaderboards } from './Leaderboards';
import { ChessGame } from './ChessGame';
import { beginRun } from './gameResults';

const games = [
  { id: 'lake', name: 'Drift Lake', description: 'Solo · Aim your cast, collect 8 species and battle Crownfin', Icon: Fish, color: 'bg-teal-300 text-teal-950' },
  { id: 'orbit', name: 'Orbit Slots', description: 'Store player login required', Icon: Orbit, color: 'bg-fuchsia-300 text-purple-950' },
  { id: 'rc', name: 'Chatter RC Stunt', description: 'Solo · Dirt racing · Ramps and flips', Icon: Zap, color: 'bg-orange-200 text-orange-950' },
  { id: 'rush', name: 'Chatter Rush', description: 'Solo · Dodge traffic on the streets of Kathmandu', Icon: Zap, color: 'bg-lime-300 text-indigo-950' },
  { id: 'defense', name: 'Frontline Assault', description: 'Solo · 3D combat missions · Three waves', Icon: Crosshair, color: 'bg-cyan-200 text-cyan-950' },
  { id: 'range', name: 'Last Survivor', description: 'Solo · Shrinking battlefield · AI opponents', Icon: Target, color: 'bg-emerald-200 text-emerald-950' },
  { id: 'chess', name: 'Chatter Chess', description: 'Multiplayer · 3D board · Voice and chat', Icon: Crown, color: 'bg-amber-200 text-amber-950' },
  { id: 'ludo', name: 'Ludo', description: 'Play solo or with friends', Icon: Dices, color: 'bg-indigo-600 text-white' },
] as const;
export type Game = typeof games[number]['id'] | null;

export function GamePicker({ game, select, children, token }: {
  token:string;
  game: Game;
  select: (game: Game) => void;
  children: ReactNode;
}) {
  const [boards,showBoards]=useState(false);
  const [failed,setFailed]=useState(false);
  const frame=useRef<HTMLIFrameElement>(null);
  const observer=useRef<MutationObserver|null>(null);
  useEffect(()=>{
    const failure=()=>setFailed(true);
    window.addEventListener('chatter-score-failed',failure);
    return ()=>window.removeEventListener('chatter-score-failed',failure);
  },[]);
  useEffect(()=>{
    let finish:ReturnType<typeof beginRun>|undefined;
    function onCatch(e:MessageEvent){
      if(game==='orbit'&&e.source===frame.current?.contentWindow&&e.origin===location.origin&&e.data?.type==='orbit'){
        const target=frame.current.contentWindow;
        const {nonce,request}=e.data;
        const reply=(wallet:unknown)=>target?.postMessage({type:'wallet',nonce,wallet},location.origin);
        void fetch('/api/arcade/player/spin',{method:'POST',headers:{...orbitHeaders(),'X-Slots-Admin':'1','Content-Type':'application/json'},body:JSON.stringify(request),signal:AbortSignal.timeout(11000)})
          .then(r=>{if(r.status===401||r.status===403)select(null);return r.ok?r.json():null}).then(reply).catch(()=>reply(null));
        return;
      }
      if(game!=='lake'||e.origin!==location.origin||e.source!==frame.current?.contentWindow)return;
      if(e.data?.type==='cast')finish=beginRun('lake',token);
      if(e.data?.type==='land')void finish?.(e.data.weight);
    }
    window.addEventListener('message',onCatch);
    return ()=>{observer.current?.disconnect();window.removeEventListener('message',onCatch)};
  },[game,token]);
  function watchRush(doc:Document){
    observer.current?.disconnect();
    let finish:ReturnType<typeof beginRun>|undefined;
    const observe=()=>{
      const state=doc.body.dataset.view;
      if(state==='run'&&!finish)finish=beginRun('rush',token);
      if(state==='over'&&finish){
        const metres=parseInt(doc.getElementById('hint')?.textContent??'',10);
        if(metres>0)void finish(metres);
        finish=undefined;
      }
    };
    observer.current=new MutationObserver(observe);
    observer.current.observe(doc.body,{attributes:true,attributeFilter:['data-view']});
    observe();
  }
  if (!game && boards) return <Leaderboards token={token} back={()=>showBoards(false)}/>;
  if (game) return (
    <div className="flex min-h-0 flex-1 flex-col bg-white dark:bg-[#18191A]">
      <div className="flex shrink-0 items-center gap-4 border-b border-slate-200 px-3 py-1 dark:border-white/10">
        <button type="button" onClick={() => select(null)} className="flex min-h-10 items-center gap-1 font-semibold text-blue-600 dark:text-blue-400">
          <ArrowLeft size={18} /> {game==='orbit'?'Player lobby':'Games'}
        </button>
        <strong className="text-slate-900 dark:text-white">{games.find(g => g.id === game)?.name}</strong>
      </div>
      {game === 'chess' ? <ChessGame token={token}/> : game === 'ludo' ? children : (
        <iframe key={game} ref={frame} title={games.find(g => g.id === game)?.name} src={game === 'orbit' ? (installed?'/games/orbit-slots.html':'/api/arcade/player/game') : game === 'lake' ? '/games/drift-lake.html' : game === 'defense' ? '/games/chatter-frontline.html?mode=assault' : game === 'range' ? '/games/chatter-frontline.html?mode=survival' : game === 'rc' ? '/games/chatter-rc.html' : '/games/chatter-rush.html'} className="min-h-0 w-full flex-1 border-0 bg-slate-950"
          onLoad={event => {
            if(game==='orbit'&&!event.currentTarget.contentDocument?.querySelector('canvas')){select(null);return;}
            event.currentTarget.contentWindow?.focus();
            if(game==='rush'&&event.currentTarget.contentDocument)watchRush(event.currentTarget.contentDocument);
          }} />
      )}
    </div>
  );
  return (
    <section aria-label="Games" className="min-h-0 flex-1 overflow-y-auto bg-slate-50 px-4 py-8 text-slate-900 dark:bg-[#18191A] dark:text-white">
      <div className="mx-auto max-w-xl">
        <h1 className="mb-5 text-3xl font-bold">Games</h1>
        <button type="button" onClick={()=>showBoards(true)} className="mb-4 flex w-full items-center gap-4 rounded-2xl bg-indigo-950 p-4 text-left text-white">
          <Trophy size={32} className="ml-3 mr-3 shrink-0 text-amber-300"/>
          <span className="min-w-0 flex-1"><strong className="block text-lg">Leaderboards</strong>
          <span className="text-sm text-indigo-100">Weekly prizes · 100 / 50 / 25 pts</span></span><ChevronRight/>
        </button>
        {failed&&<p role="status" className="mb-3 text-sm">A score couldn’t be saved. Check your connection before your next game.</p>}
        {games.map(({ id, name, description, Icon, color }) => (
          <button key={id} type="button" onClick={() => select(id)}
            className="mb-3 flex w-full items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm hover:border-blue-400 dark:border-white/10 dark:bg-[#242526]">
            <span className={'grid size-14 shrink-0 place-items-center rounded-2xl ' + color}><Icon size={30} /></span>
            <span className="flex-1"><strong className="block text-lg">{name}</strong>
              <span className="text-sm text-slate-600 dark:text-slate-300">{description}</span>
            </span>
            <ChevronRight className="shrink-0 text-slate-400" />
          </button>
        ))}
      </div>
    </section>
  );
}

