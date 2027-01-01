import {useEffect,useMemo,useState} from 'react';
import {ChessBoard3D,WinnerNotice} from './ChessBoard3D';
import {applyMove,colorOf,initialPosition,inCheck,legalMoves,other,resultFor,squareName,type Color,type Move,type Position,type Promotion,type Result} from '../shared/chessRules';
import {chooseChessMove,type Difficulty} from '../shared/chessAI';
const btn='rounded-xl border border-slate-600 bg-slate-800 px-3 py-2 font-semibold text-sm hover:bg-slate-700 disabled:opacity-45';
const primary='rounded-xl bg-emerald-300 px-5 py-3 font-bold text-emerald-950';
const colorName=(c:Color)=>c==='w'?'White':'Black';
const symbols:Record<string,string>={K:'♔',Q:'♕',R:'♖',B:'♗',N:'♘',P:'♙',k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
const names:Record<string,string>={k:'king',q:'queen',r:'rook',b:'bishop',n:'knight',p:'pawn'};
const reasons:Record<Result['reason'],string>={checkmate:'Checkmate',stalemate:'Stalemate',repetition:'Threefold repetition','fifty-move':'Fifty-move rule',insufficient:'Insufficient material',resigned:'Resignation','draw-agreed':'Draw agreed',abandoned:'Match abandoned'};
const levels:{id:Difficulty;name:string;description:string}[]=[{id:'easy',name:'Easy',description:'Relaxed practice'},{id:'medium',name:'Medium',description:'Looks ahead'},{id:'hard',name:'Hard',description:'Deeper tactical search'}];
export function ChessSolo({back}:{back:()=>void}){
 const [difficulty,setDifficulty]=useState<Difficulty>('medium'),[side,setSide]=useState<Color>('w'),[playing,setPlaying]=useState(false),[position,setPosition]=useState<Position>(initialPosition),[selection,select]=useState<number|null>(null),[promotion,setPromotion]=useState<Move|null>(null),[three,setThree]=useState(true),[resigned,setResigned]=useState(false),[message,say]=useState('');
 const result=useMemo<Result|null>(()=>resigned?{winner:other(side),reason:'resigned'}:resultFor(position),[resigned,side,position]);
 const thinking=playing&&!result&&position.turn!==side;
 useEffect(()=>{
  if(!thinking)return;
  let live=true,worker:Worker|null=null,timer:number|undefined,timeout:number|undefined,finished=false;
  const finish=(move:Move|null)=>{
   if(!live||finished)return;finished=true;window.clearTimeout(timeout);worker?.terminate();
   const legal=move?applyMove(position,move):null;
   if(legal){setPosition(legal);select(null);return}
   const fallback=chooseChessMove(position,'easy',{budgetMs:65});
   if(fallback){const next=applyMove(position,fallback);if(next){setPosition(next);select(null);return}}
   if(!resultFor(position))say('AI could not move. Try restarting the match.');
  };
  const fallback=()=>{if(!live||finished)return;worker?.terminate();worker=null;finish(chooseChessMove(position,'easy',{budgetMs:90}))};
  timer=window.setTimeout(()=>{
   if(!live)return;
   try{
    worker=new Worker(new URL('./chessAI.worker.ts',import.meta.url),{type:'module'});
    worker.onmessage=event=>event.data?.move?finish(event.data.move):fallback();
    worker.onerror=fallback;
    worker.postMessage({position,difficulty});
    timeout=window.setTimeout(fallback,3000);
   }catch{fallback()}
  },300);
  return()=>{live=false;window.clearTimeout(timer);window.clearTimeout(timeout);worker?.terminate()};
 },[thinking,position,difficulty,side]);
 function reset(){setPosition(initialPosition());setResigned(false);select(null);setPromotion(null);say('');setPlaying(true)}
 function setup(){setPlaying(false);select(null);setPromotion(null);say('')}
 const moves=selection===null||!playing||thinking||result?[]:legalMoves(position,selection),destinations=[...new Set(moves.map(m=>m.to))];
 function play(move:Move){const next=applyMove(position,move);if(next){setPosition(next);select(null);setPromotion(null);say('')}}
 function square(i:number){if(!playing||thinking||result||promotion)return;const move=moves.find(m=>m.to===i);if(move){if(move.promotion)setPromotion({from:move.from,to:move.to});else play(move);return}const p=position.board[i];select(p&&colorOf(p)===side?i:null)}
 const status=result?(result.winner===null?'Draw':result.winner===side?'You win':'AI wins')+' · '+reasons[result.reason]:thinking?'AI thinking…':'Your turn'+(inCheck(position)?' · Check':'');
 if(!playing)return <section className="min-h-0 flex-1 overflow-y-auto bg-[#101b25] px-5 py-6 text-slate-100"><div className="mx-auto max-w-md space-y-5">
 <button className={btn} onClick={back}>‹ Chess lobby</button>
 <div className="rounded-3xl border border-amber-200/20 bg-gradient-to-br from-[#203d3a] to-[#151b28] p-6"><div className="mb-2 text-center text-6xl text-amber-100">♕ ♞</div><h2 className="text-2xl font-bold">Play vs AI</h2><p className="mt-2 text-sm text-slate-300">A private practice match against an on-device chess engine. No opponent or match code needed.</p></div>
 <fieldset className="space-y-2"><legend className="mb-2 text-sm font-semibold text-slate-200">Difficulty</legend>{levels.map(l=><button type="button" key={l.id} aria-pressed={difficulty===l.id} className={'flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left '+(difficulty===l.id?'border-emerald-300 bg-emerald-950 text-emerald-100':'border-slate-600 bg-slate-800')} onClick={()=>setDifficulty(l.id)}><strong>{l.name}</strong><small>{l.description}</small></button>)}</fieldset>
 <fieldset><legend className="mb-2 text-sm font-semibold">Play as</legend><div className="grid grid-cols-2 gap-2">{(['w','b'] as const).map(c=><button type="button" key={c} className={'rounded-xl border px-4 py-3 font-semibold '+(side===c?'border-emerald-300 bg-emerald-950':'border-slate-600 bg-slate-800')} aria-pressed={side===c} onClick={()=>setSide(c)}>{colorName(c)}</button>)}</div></fieldset>
 <button className={primary+' w-full'} onClick={reset}>Start AI match</button></div></section>;
 const squares=Array.from({length:64},(_,i)=>side==='w'?i:63-i);
 return <section className="min-h-0 flex-1 overflow-y-auto bg-[#101b25] px-3 py-4 text-slate-100 sm:px-5"><div className="mx-auto max-w-[650px] space-y-3">
 <div className="flex flex-wrap items-center justify-between gap-2"><button className={btn} onClick={()=>{if(result||confirm('Leave this practice match?'))back()}}>‹ Chess lobby</button><button className={btn} onClick={()=>setThree(v=>!v)}>{three?'2D view':'3D view'}</button></div>
 <div className="flex items-center justify-between rounded-xl bg-slate-800/70 p-3"><span className="font-semibold">AI · {levels.find(l=>l.id===difficulty)?.name} · {colorName(other(side))}</span><span className="text-sm text-emerald-200">{thinking?'Thinking…':'Computer'}</span></div>
 <p role="status" className="font-bold text-amber-100">{status}</p>
 {result?.winner&&<WinnerNotice result={result} name={result.winner===side?'champion':'Chatter AI'}/>}
 {three?<ChessBoard3D result={result} position={position} side={side} selected={selection} legal={destinations} onSquare={square} onFallback={()=>{setThree(false);say('3D unavailable. Switched to 2D.')}}/>:<div className="mx-auto grid aspect-square w-full max-w-[640px] grid-cols-8 overflow-hidden rounded-xl border-[5px] border-[#76583f]">{squares.map(i=>{const p=position.board[i],lite=(Math.floor(i/8)+i%8)%2===0;return <button key={i} type="button" onClick={()=>square(i)} aria-label={squareName(i)+(p?' '+colorName(colorOf(p))+' '+names[p.toLowerCase()]:' empty')} aria-pressed={selection===i} className={'relative grid aspect-square place-items-center text-[clamp(20px,8vw,54px)] leading-none '+(result?.reason==='checkmate'&&p===(position.turn==='w'?'K':'k')?'bg-red-600':selection===i?'bg-emerald-400':destinations.includes(i)?'bg-emerald-600/80':position.lastMove?.to===i||position.lastMove?.from===i?'bg-amber-500':lite?'bg-[#d8bc93]':'bg-[#6a4f3c]')+' '+(p&&colorOf(p)==='w'?'text-[#fff5df] [text-shadow:0_1px_2px_#292016]':'text-[#15202c]')}>{p?symbols[p]:destinations.includes(i)?<span className="size-3 rounded-full bg-emerald-200/80"/>:null}<span className="absolute bottom-0.5 left-0.5 text-[8px] font-bold text-white/85">{squareName(i)}</span></button>})}</div>}
 <div className="flex justify-between rounded-xl bg-slate-800/70 p-3"><span className="font-semibold">You · {colorName(side)}</span><span className="text-sm text-slate-300">{position.lastMove?squareName(position.lastMove.from)+' → '+squareName(position.lastMove.to):'New match'}</span></div>
 {promotion&&<div role="dialog" aria-label="Promote pawn" className="rounded-xl border border-amber-300/60 bg-slate-800 p-3"><strong>Promote to</strong><div className="mt-2 flex flex-wrap gap-2">{(['q','r','b','n'] as const).map(p=><button key={p} className={btn} onClick={()=>play({...promotion,promotion:p as Promotion})}>{{q:'Queen',r:'Rook',b:'Bishop',n:'Knight'}[p]}</button>)}<button className={btn} onClick={()=>setPromotion(null)}>Cancel</button></div></div>}
 <div className="flex flex-wrap gap-2"><button className={btn} onClick={()=>{if(result||confirm('Restart this match?'))reset()}}>Restart</button><button className={btn} onClick={()=>{if(result||confirm('Change match settings?'))setup()}}>Difficulty / color</button>{!result&&<button className={btn} onClick={()=>{if(confirm('Resign this practice match?')){setResigned(true);select(null);setPromotion(null)}}}>Resign</button>}</div>
 <p role="status" className="text-sm text-amber-100">{message}</p></div></section>
}

