import {useEffect,useRef,useState} from 'react';
import {ChessBoard3D,WinnerNotice} from './ChessBoard3D';
import {ChessSolo} from './ChessSolo';
import {useChessVoice,type ChessSignal} from './useChessVoice';
import {colorOf,initialPosition,inCheck,legalMoves,other,squareName,type Color,type Position,type Result,type Move,type Promotion} from '../shared/chessRules';

type Player={name:string;color:Color;online:boolean;voice:boolean};
type View={code:string;me:Color;version:number;ply:number;position:Position;result:Result|null;draw:Color|null;players:Player[];chat:{id:string;color:Color;text:string;at:number}[];signals:ChessSignal[]};
const symbols:Record<string,string>={K:'♔',Q:'♕',R:'♖',B:'♗',N:'♘',P:'♙',k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
const colorName=(c:Color)=>c==='w'?'White':'Black';
const reasons:Record<Result['reason'],string>={checkmate:'Checkmate',stalemate:'Stalemate',repetition:'Threefold repetition','fifty-move':'Fifty-move rule',insufficient:'Insufficient material',resigned:'Resignation','draw-agreed':'Draw agreed',abandoned:'Match abandoned'};
const btn='rounded-xl border border-slate-600 bg-slate-800 px-3 py-2 font-semibold text-sm hover:bg-slate-700 disabled:opacity-45';
const primary='rounded-xl bg-emerald-300 px-5 py-3 font-bold text-emerald-950 disabled:opacity-45';
export function ChessGame({token}:{token:string}){
 const [solo,setSolo]=useState(false);
 const [view,setView]=useState<View|null>(null),[joinCode,setJoinCode]=useState(''),[notice,say]=useState(''),[busy,setBusy]=useState(false),[selected,select]=useState<number|null>(null),[promotion,setPromotion]=useState<Move|null>(null),[three,setThree]=useState(true),[message,setMessage]=useState(''),[chatVisible,showChat]=useState(true);
 const room=useRef<string|null>(null),current=useRef<View|null>(null),epoch=useRef(0),polling=useRef(false),active=useRef(true),receiver=useRef<(s:ChessSignal)=>void>(()=>{}),chatList=useRef<HTMLDivElement>(null),voiceActive=useRef(false);
 const viewCode=view?.code;
 async function request(body:object):Promise<View>{
  const currentEpoch=epoch.current;const response=await fetch('/api/games/chess',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({code:room.current,...body}),signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error((await response.json().catch(()=>null))?.error??(response.status===401?'Sign in again.':'Chess server is unavailable.'));
  const next=await response.json() as View;
  if(!active.current||epoch.current!==currentEpoch)throw Error('Match closed.');
  if(!room.current||room.current===next.code){
   room.current=next.code;
   if(!current.current||next.version>=current.current.version){if(next.ply!==current.current?.ply){select(null);setPromotion(null)}current.current=next;setView(next)}
   for(const s of next.signals??[])receiver.current(s);
  }
  return next;
 }
 const voice=useChessVoice(token,view?.me,Boolean(view?.players.find(p=>p.color!==view?.me)?.voice),request,say);
 receiver.current=s=>void voice.signal(s);voiceActive.current=voice.enabled||voice.connecting;
 useEffect(()=>{active.current=true;return()=>{active.current=false;epoch.current++;if(room.current)void fetch('/api/games/chess',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({cmd:'leave',code:room.current}),keepalive:true}).catch(()=>{});room.current=null}},[token]);
 useEffect(()=>{
  if(!viewCode)return;let live=true;
  async function pulse(){if(!live||polling.current||document.hidden)return;polling.current=true;try{await request({cmd:'pulse',voice:voiceActive.current});}catch(e){if(live){voice.end(false);say((e as Error).message)}}finally{polling.current=false}}
  const timer=setInterval(pulse,1500);void pulse();return()=>{live=false;clearInterval(timer)};
 },[viewCode,token]);
 useEffect(()=>{if(chatVisible&&chatList.current)chatList.current.scrollTop=chatList.current.scrollHeight},[view?.chat.at(-1)?.id,chatVisible]);
 async function action(body:object){if(busy)return;setBusy(true);say('');try{await request(body)}catch(e){say((e as Error).message)}finally{setBusy(false)}}
 async function enter(create:boolean){if(busy)return;setBusy(true);say('');epoch.current++;room.current=null;current.current=null;
  try{const v=await request(create?{cmd:'create'}:{cmd:'join',code:joinCode.trim().toLowerCase()});setJoinCode(v.code)}
  catch(e){say((e as Error).message)}finally{setBusy(false)}
 }
 function leave(){voice.end(false);const code=room.current;if(code)void request({cmd:'leave'}).catch(()=>{});epoch.current++;room.current=null;current.current=null;setView(null);select(null);setPromotion(null);say('')}
 const position=view?.position??initialPosition();
 const canMove=Boolean(view&&view.players.length===2&&!view.result&&position.turn===view.me&&!busy);
 const legal=selected===null||!canMove?[]:legalMoves(position,selected),destinations=[...new Set(legal.map(m=>m.to))];
 function square(i:number){
  if(!canMove||!view)return;
  const move=legal.find(m=>m.to===i);
  if(move){if(move.promotion){setPromotion({from:move.from,to:move.to});return}select(null);void action({cmd:'move',...move,ply:view.ply});return}
  const p=position.board[i];select(p&&colorOf(p)===view.me?i:null);
 }
 async function promote(p:Promotion){if(!view||!promotion)return;const m=promotion;setPromotion(null);select(null);await action({cmd:'move',...m,promotion:p,ply:view.ply})}
 async function chat(){if(!message.trim()||busy)return;const text=message.trim();setBusy(true);say('');try{await request({cmd:'chat',text});setMessage('')}catch(e){say((e as Error).message)}finally{setBusy(false)}}
 async function copy(){if(!view)return;try{await navigator.clipboard.writeText(view.code);say('Room code copied. Share it with your opponent.')}catch{say('Share this code: '+view.code)}}
 if(solo)return <ChessSolo back={()=>setSolo(false)}/>;
 if(!view)return <section className="min-h-0 flex-1 overflow-y-auto bg-[#101b25] px-5 py-8 text-slate-100"><div className="mx-auto max-w-md space-y-5"><div className="rounded-3xl border border-amber-200/25 bg-gradient-to-br from-[#203d3a] to-[#151b28] p-6 shadow-xl"><div className="mb-3 text-center text-7xl text-amber-100">♔ ♞</div><h2 className="text-3xl font-bold">Chatter Chess</h2><p className="mt-2 text-sm text-slate-300">Play against AI or join a private two-player match. No coins or wagers.</p></div>
 <button className={primary+' w-full'} disabled={busy} onClick={()=>setSolo(true)}>Play vs AI</button>
 <button className={btn+' w-full'} disabled={busy} onClick={()=>void enter(true)}>Create multiplayer match</button>
 <form className="space-y-2" onSubmit={e=>{e.preventDefault();void enter(false)}}><label htmlFor="chess-room-code" className="block text-sm font-semibold">Room code</label><input id="chess-room-code" className="w-full rounded-xl border border-slate-600 bg-slate-900 px-4 py-3 font-mono" value={joinCode} autoComplete="off" maxLength={12} onChange={e=>setJoinCode(e.target.value.trim().toLowerCase())} placeholder="12-character code"/><button className={btn+' w-full'} disabled={busy||!/^[a-f0-9]{12}$/.test(joinCode)}>Join or resume match</button></form>
 <p role="status" className="text-sm text-amber-100">{notice}</p></div></section>;
 const mine=view.players.find(p=>p.color===view.me),opponent=view.players.find(p=>p.color!==view.me);
 const status=view.result?(view.result.winner?colorName(view.result.winner)+' wins · ':'Draw · ')+reasons[view.result.reason]:view.players.length<2?'Waiting for an opponent':colorName(position.turn)+' to move'+(inCheck(position)?' · Check':'');
 const squares=Array.from({length:64},(_,i)=>view.me==='w'?i:63-i);
 return <section className="min-h-0 flex-1 overflow-y-auto bg-[#101b25] px-3 py-4 text-slate-100 sm:px-5"><div className="mx-auto max-w-5xl space-y-3">
 <div className="flex flex-wrap items-center justify-between gap-2"><button className={btn} onClick={leave}>‹ Chess rooms</button><button className={btn} onClick={()=>void copy()}>Copy room code</button><code className="rounded-lg bg-slate-800 px-2 py-1 text-amber-100">{view.code}</code></div>
 <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
 <div className="space-y-2"><div className="flex items-center justify-between rounded-xl border border-slate-600/50 bg-slate-800/60 px-3 py-2"><span className="font-semibold">{opponent?.name??'Invited opponent'} <small className="text-slate-400">{colorName(other(view.me))}</small></span><small className={opponent?.online?'text-emerald-300':'text-slate-400'}>{opponent?.online?'Online':'Waiting / away'}</small></div>
 <div className="flex justify-between gap-2"><p role="status" className="self-center font-bold text-amber-100">{status}</p><button className={btn} onClick={()=>setThree(v=>!v)}>{three?'2D view':'3D view'}</button></div>
 {view.result?.winner&&<WinnerNotice result={view.result} name={view.players.find(p=>p.color===view.result?.winner)?.name||colorName(view.result.winner)}/>}
 {three?<ChessBoard3D result={view.result} position={position} side={view.me} selected={selected} legal={destinations} onSquare={square} onFallback={()=>{setThree(false);say('3D unavailable. The accessible 2D board is active.')}}/>:<div className="mx-auto grid aspect-square w-full max-w-[640px] grid-cols-8 overflow-hidden rounded-xl border-[5px] border-[#76583f]">{squares.map(s=>{const p=position.board[s],lite=(Math.floor(s/8)+s%8)%2===0;return <button key={s} type="button" onClick={()=>square(s)} aria-label={squareName(s)+(p?' '+colorName(colorOf(p))+' '+(({k:'king',q:'queen',r:'rook',b:'bishop',n:'knight',p:'pawn'} as Record<string,string>)[p.toLowerCase()]??'piece'):' empty')} aria-pressed={selected===s} className={'relative grid aspect-square place-items-center text-[clamp(20px,8vw,54px)] leading-none '+(view.result?.reason==='checkmate'&&p===(position.turn==='w'?'K':'k')?'bg-red-600':selected===s?'bg-emerald-400':destinations.includes(s)?'bg-emerald-600/80':position.lastMove?.to===s||position.lastMove?.from===s?'bg-amber-500':lite?'bg-[#d8bc93]':'bg-[#6a4f3c]')+' '+(p&&colorOf(p)==='w'?'text-[#fff5df] [text-shadow:0_1px_2px_#292016]':'text-[#15202c]')}>{p?symbols[p]:destinations.includes(s)?<span className="size-3 rounded-full bg-emerald-200/80"/>:null}<span className="absolute bottom-0.5 left-0.5 text-[8px] font-bold text-white/85">{squareName(s)}</span></button>})}</div>}
 <div className="flex justify-between rounded-xl bg-slate-800/70 px-3 py-2"><span className="font-semibold">{mine?.name??'You'} · {colorName(view.me)}</span><small className="text-slate-300">{view.ply} moves</small></div>
 {promotion&&<div role="dialog" aria-label="Promote pawn" className="rounded-xl border border-amber-300/60 bg-slate-800 p-3"><strong>Promote to</strong><div className="mt-2 flex flex-wrap gap-2">{(['q','r','b','n'] as const).map(p=><button key={p} className={btn} onClick={()=>void promote(p)}>{{q:'Queen',r:'Rook',b:'Bishop',n:'Knight'}[p]}</button>)}<button className={btn} onClick={()=>setPromotion(null)}>Cancel</button></div></div>}
 <div className="flex flex-wrap items-center gap-2">{opponent&&!view.result&&<><button className={btn} disabled={busy||view.draw===view.me} onClick={()=>void action({cmd:'draw'})}>{view.draw===other(view.me)?'Accept draw':'Offer draw'}</button><button className={btn} disabled={busy} onClick={()=>{if(confirm('Resign this match?'))void action({cmd:'resign'})}}>Resign</button></>}{view.result&&<button className={primary} onClick={leave}>New match</button>}</div></div>
 <aside className="space-y-3"><div className="rounded-2xl border border-slate-600/50 bg-slate-800/70 p-4"><h3 className="font-bold">Voice</h3><p className="my-2 text-xs text-slate-300">{voice.connected?'Voice connected':voice.enabled?'Voice enabled · connecting when opponent joins':voice.connecting?'Requesting microphone…':'Microphone off'}</p>
 <div className="flex flex-wrap gap-2">{voice.enabled?<><button className={btn} onClick={voice.toggle}>{voice.muted?'Unmute':'Mute'}</button><button className={btn} onClick={()=>voice.end()}>Leave voice</button><button className={btn} onClick={voice.resume}>Resume audio</button></>:<button className={btn} disabled={!opponent||voice.connecting} onClick={()=>void voice.begin()}>Join voice</button>}</div><p className="mt-2 text-xs text-slate-400">Voice is optional and only between the two players.</p></div>
 <div className="rounded-2xl border border-slate-600/50 bg-slate-800/70 p-3"><div className="flex items-center justify-between gap-2"><h3 className="font-bold">Match chat</h3><button className={btn} onClick={()=>showChat(v=>!v)}>{chatVisible?'Hide':'Show'}</button></div>{chatVisible&&<><div ref={chatList} className="my-3 max-h-64 min-h-24 space-y-2 overflow-y-auto" aria-live="polite">{view.chat.length?view.chat.map(m=><div key={m.id} className={'rounded-xl px-3 py-2 text-sm break-words '+(m.color===view.me?'bg-emerald-950/80':'bg-slate-900')}><small className="font-semibold text-amber-100">{view.players.find(p=>p.color===m.color)?.name??colorName(m.color)}</small><p className="whitespace-pre-wrap">{m.text}</p></div>):<p className="text-sm text-slate-400">No messages yet.</p>}</div>
 <form onSubmit={e=>{e.preventDefault();void chat()}} className="flex gap-2"><input aria-label="Chat message" maxLength={240} value={message} onChange={e=>setMessage(e.target.value)} disabled={!opponent} placeholder="Message…" className="min-w-0 flex-1 rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm"/><button disabled={busy||!opponent||!message.trim()} className={btn}>Send</button></form></>}</div>
 <p role="status" className="text-sm text-amber-100">{notice}</p></aside></div></div></section>
}

