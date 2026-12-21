import { beginRun } from './gameResults';
import { defaults, destination, safe, rollDice, movePiece } from '../shared/ludoRules';
import { RulePanel } from './LudoRules';
import { diceSound, stepSound, finishSound, soundEnabled, toggleSound, unlockSound } from './ludoSound';
import { LudoSocial } from './LudoSocial';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { Volume2, VolumeX, Crown, Dices, DoorOpen, Gamepad2, Users, Wifi } from 'lucide-react';
import type { LudoRoom, UserProfile, WsClientEvent, WsServerEvent } from '../shared/types';

interface Props {
  token:string; online:boolean;
  currentUser: UserProfile;
  friends: UserProfile[];
  onlineUserIds: Set<string>;
  sendEvent: (event: WsClientEvent) => boolean;
  events: WsServerEvent[];
}
const COLORS = {
  red: { fill: '#ef4444', soft: '#fee2e2' },
  green: { fill: '#16a34a', soft: '#dcfce7' },
  yellow: { fill: '#eab308', soft: '#fef9c3' },
  blue: { fill: '#2563eb', soft: '#dbeafe' },
} as const;
const TRACK: [number,number][] = [
 [1,6],[2,6],[3,6],[4,6],[5,6],[6,5],[6,4],[6,3],[6,2],[6,1],[6,0],[7,0],[8,0],
 [8,1],[8,2],[8,3],[8,4],[8,5],[9,6],[10,6],[11,6],[12,6],[13,6],[14,6],[14,7],
 [14,8],[13,8],[12,8],[11,8],[10,8],[9,8],[8,9],[8,10],[8,11],[8,12],[8,13],[8,14],
 [7,14],[6,14],[6,13],[6,12],[6,11],[6,10],[6,9],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8],[0,7],[0,6],
];
const STARTS = {red:0,green:13,yellow:26,blue:39} as const;
const LANES: Record<keyof typeof COLORS,[number,number][]> = {
 red:[[7,1],[7,2],[7,3],[7,4],[7,5],[7,6]], green:[[1,7],[2,7],[3,7],[4,7],[5,7],[6,7]],
 yellow:[[7,13],[7,12],[7,11],[7,10],[7,9],[7,8]], blue:[[13,7],[12,7],[11,7],[10,7],[9,7],[8,7]],
};
const HOMES: Record<keyof typeof COLORS,[number,number][]> = {
 red:[[1,1],[1,4],[4,1],[4,4]], green:[[1,10],[1,13],[4,10],[4,13]],
 yellow:[[10,10],[10,13],[13,10],[13,13]], blue:[[10,1],[10,4],[13,1],[13,4]],
};
function position(color:keyof typeof COLORS,steps:number,index:number):[number,number] {
 if(steps<0)return HOMES[color][index];
 if(steps===56)return [7,7];
 if(steps>=51)return LANES[color][Math.min(5,steps-51)];
 const [c,r]=TRACK[(STARTS[color]+steps)%52];return [r,c];
}
type SoloDifficulty = 'easy' | 'medium' | 'hard';
function chooseSoloToken(room: LudoRoom, difficulty: SoloDifficulty): number {
 const player=room.players[room.turnIndex];
 const roll=room.dice??1;
 const ranked=room.movableTokenIndexes.map(index=>{
  const old=player.tokens[index],next=destination(old,roll);
  let score=next===56?1000:next>=51?100+next:next;
  if(old===-1)score+=difficulty==='easy'?0:25;
  if(next<51){
   const landing=(STARTS[player.color]+next)%52;
   if(!safe(landing,room.rules)&&room.players.some((opponent,i)=>i!==room.turnIndex&&opponent.tokens.some(value=>value>=0&&value<51&&(STARTS[opponent.color]+value)%52===landing)))score+=difficulty==='easy'?5:150;
  }
  return {index,score};
 }).sort((a,b)=>b.score-a.score);
 if(difficulty==='easy')return room.movableTokenIndexes[Math.floor(Math.random()*room.movableTokenIndexes.length)];
 if(difficulty==='medium'&&ranked.length>1&&Math.random()<0.35)return ranked[1].index;
 return ranked[0]?.index??room.movableTokenIndexes[0];
}

export function LudoGame({currentUser,friends,onlineUserIds,sendEvent,events,token,online}:Props) {
 const [room,setRoom]=useState<LudoRoom|null>(null);
 const soloFinish=useRef<ReturnType<typeof beginRun>|null>(null);
 const [soloMode,setSoloMode]=useState(false);
 const [soloOpponents,setSoloOpponents]=useState(1);
 const [soloDifficulty,setSoloDifficulty]=useState<SoloDifficulty>('medium');
 const [pendingInviteTarget,setPendingInviteTarget]=useState<string|null>(null);
 const [error,setError]=useState('');
 const [rules,setRules]=useState(defaults);
 const [sound,setSound]=useState(soundEnabled);
 const [moving,setMoving]=useState(false);
 const sounds=<button aria-label={sound?'Mute game sounds':'Enable game sounds'} aria-pressed={sound} title="Game sounds" onClick={()=>setSound(toggleSound())} className="grid h-10 w-10 place-items-center rounded-xl bg-violet-100 text-violet-800">{sound?<Volume2 size={19}/>:<VolumeX size={19}/>}</button>;
 const [sprint,setSprint]=useState(false);
 const [settled,setSettled]=useState(()=>{
   const last=events.find(e=>e.type==='ludo:room');
   return last?.type==='ludo:room'?last.payload.room.id+':'+last.payload.room.rollId:'';
 });
 const rollKey=room?.lastRoll&&room.rollId?room.id+':'+room.rollId:'';
 const rolling=!!rollKey&&settled!==rollKey;
 useEffect(()=>{
   if(!rolling)return;
   diceSound(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
   const timer=window.setTimeout(()=>setSettled(rollKey),window.matchMedia('(prefers-reduced-motion: reduce)').matches?450:1580);
   return ()=>clearTimeout(timer);
 },[rolling,rollKey]);
 const seen=useRef<WsServerEvent|null>(null);
 useEffect(()=>{
  const event=events[events.length-1];
  if(!event||seen.current===event)return;
  seen.current=event;
  if(event.type==='ludo:room')setSoloMode(false);
  if(event.type==='ludo:room'){
   setRoom(event.payload.room);setError('');
   if(pendingInviteTarget && event.payload.room.hostId===currentUser.id){
    sendEvent({type:'ludo:invite',payload:{roomId:event.payload.room.id,targetUserId:pendingInviteTarget}});
    setPendingInviteTarget(null);
   }
  }
  if(event.type==='ludo:error'){
    const prior=events.find(e=>e.type==='ludo:room');
    if(prior?.type==='ludo:room')setRoom(prior.payload.room);
    setError(event.payload.message);
  }
  if(event.type==='ludo:error')setPendingInviteTarget(null);
  if(event.type==='ludo:room-closed')setRoom(old=>old?.id===event.payload.roomId?null:old);
 },[events,pendingInviteTarget,currentUser.id,sendEvent,soloMode]);
 useEffect(()=>{
  if(rolling||moving||!soloMode||!room||room.status!=='playing'||room.winnerId)return;
  const player=room.players[room.turnIndex];
  if(!player||player.userId===currentUser.id)return;
  const timer=window.setTimeout(()=>{
   setRoom(current=>{
    if(!current||!soloMode||current.status!=='playing'||current.winnerId)return current;
    const activePlayer=current.players[current.turnIndex];
    if(!activePlayer||activePlayer.userId===currentUser.id)return current;
    if(current.dice===null){
     const dice=1+Math.floor(Math.random()*6);
     return rollDice(current,dice);
    }
    const tokenIndex=chooseSoloToken(current,soloDifficulty);
    return movePiece(current,tokenIndex);
   });
  },room.dice===null?850:650);
  return ()=>window.clearTimeout(timer);
 },[moving,rolling,soloMode,room,currentUser.id,soloDifficulty]);
 const active=room?.players[room.turnIndex],myTurn=active?.userId===currentUser.id,isHost=room?.hostId===currentUser.id;
 const emit=(event:WsClientEvent)=>{
  if(soloMode&&room){
   if(event.type==='ludo:roll'&&room.status==='playing'&&!room.winnerId&&room.players[room.turnIndex]?.userId===currentUser.id&&room.dice===null){
    setRoom(rollDice(room,1+Math.floor(Math.random()*6)));
   }else if(event.type==='ludo:move'&&room.players[room.turnIndex]?.userId===currentUser.id){setRoom(movePiece(room,event.payload.tokenIndex));}
   return;
  }
  if(!sendEvent(event)){setPendingInviteTarget(null);setError('Chatter is reconnecting. Try again in a moment.');}else setError('');
 };
 const leave=()=>{if(room&&!soloMode)emit({type:'ludo:leave',payload:{roomId:room.id}});setRoom(null);setSoloMode(false);};
 useEffect(()=>{
  if(soloMode && room?.winnerId===currentUser.id && soloFinish.current){
    void soloFinish.current(1);
    soloFinish.current=null;
  }
 },[soloMode,room?.winnerId,currentUser.id]);
 const startSolo=()=>{
  soloFinish.current=beginRun('ludo',token);
  const colors=['red','green','yellow','blue'] as const;
  const players=[{userId:currentUser.id,name:currentUser.name,color:colors[0],tokens:[sprint?0:-1,-1,-1,-1]},...Array.from({length:soloOpponents},(_,index)=>({userId:'cpu-'+(index+1),name:['Nova Bot','Pixel Bot','Comet Bot'][index],color:colors[index+1],tokens:[sprint?0:-1,-1,-1,-1]}))];
  setRoom({sprint,rules,id:'solo-'+Date.now(),code:'SOLO',hostId:currentUser.id,status:'playing',players,turnIndex:0,dice:null,movableTokenIndexes:[],chat:[],statusMessage:'Solo match started. Your turn — roll the dice!',createdAt:Date.now(),updatedAt:Date.now()});
  setSoloMode(true);setError('');
 };
 const inviteFriend=(friendId:string)=>{
  if(room){emit({type:'ludo:invite',payload:{roomId:room.id,targetUserId:friendId}});return;}
  setPendingInviteTarget(friendId);
  emit({type:'ludo:create'});
 };

 return <main onPointerDownCapture={unlockSound} onKeyDownCapture={unlockSound} className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-slate-50 p-2 dark:bg-[#18191A] sm:p-6">
  <div className="mx-auto max-w-7xl">
   {!room&&<header className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-gradient-to-br from-indigo-950 via-indigo-900 to-violet-700 p-5 shadow-md">
    <div><p className="text-xs font-bold uppercase tracking-[.22em] text-violet-300">Chatter Games</p><h1 className="mt-1 text-3xl font-black tracking-tight text-white">Ludo Arena</h1><p className="mt-1 text-sm text-indigo-100">{'Invite friends, talk and play together.'}</p></div>
    <span className="flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700"><Wifi size={14}/>{online?'Live · 2–4 players':'Reconnecting'}</span>
    {sounds}
   </header>}
   {error&&<div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
   {!room&&<>

    <section className="mx-auto max-w-3xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-[#242526]">
    <div className="mb-5 flex items-center gap-3"><div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-100 text-violet-700"><Gamepad2 size={28}/></div><div><h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Invite a friend to play</h2><p className="mt-1 text-sm text-slate-500">Choose an accepted Chatter contact. They can accept or decline your game invitation.</p></div></div>
    <div className="space-y-2">{[...friends].sort((a,b)=>Number(onlineUserIds.has(b.id))-Number(onlineUserIds.has(a.id))).map(f=><div key={f.id} className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-900"><div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-violet-100 font-bold text-violet-700">{f.avatarUrl?<img src={f.avatarUrl} alt="" className="h-full w-full object-cover"/>:f.name[0]?.toUpperCase()}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold dark:text-white">{f.name}</p><p className="text-xs text-slate-500">{onlineUserIds.has(f.id)?'Online':'Offline'}</p></div><button onClick={()=>inviteFriend(f.id)} disabled={!online||!onlineUserIds.has(f.id)||Boolean(pendingInviteTarget)} className="rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{pendingInviteTarget===f.id?'Starting…':'Invite'}</button></div>)}{friends.length===0&&<p className="rounded-xl border border-dashed p-6 text-center text-sm text-slate-500">Add accepted Chatter contacts first, then invite them here.</p>}</div>

   </section>
    <section className="mx-auto mt-4 mb-5 max-w-3xl rounded-3xl border border-violet-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-[#242526]">
     <div className="flex flex-wrap items-center gap-3"><div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700"><Dices size={28}/></div><div className="min-w-0 flex-1"><h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Play alone against bots</h2><p className="mt-1 text-sm text-slate-500">No friends online? Start a solo match anytime.</p></div></div>
     <div className="mt-5 grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold text-slate-700 dark:text-slate-200">Computer opponents<select value={soloOpponents} onChange={e=>setSoloOpponents(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 dark:border-slate-700 dark:bg-slate-900"><option value={1}>1 bot (2 players)</option><option value={2}>2 bots (3 players)</option><option value={3}>3 bots (4 players)</option></select></label><label className="text-sm font-semibold text-slate-700 dark:text-slate-200">Difficulty<select value={soloDifficulty} onChange={e=>setSoloDifficulty(e.target.value as SoloDifficulty)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 dark:border-slate-700 dark:bg-slate-900"><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label></div>
     <Modes sprint={sprint} change={setSprint}/>
     <RulePanel rules={rules} onChange={setRules}/>
     <button onClick={startSolo} className="mt-4 w-full rounded-xl bg-violet-600 px-5 py-3 font-bold text-white hover:bg-violet-700">🎲 Play Solo</button>
    </section>
   </>}
   {room&&<div className="grid grid-cols-1 gap-2 xl:grid-cols-[minmax(0,1fr)_320px]">
    <section className="min-w-0 rounded-3xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-[#242526] sm:p-5">
     <div className="mb-2 flex items-center justify-between gap-2">
     <h2 className="text-lg font-black tracking-tight text-indigo-950 dark:text-white">Ludo <span className="text-violet-600 dark:text-violet-300">{room.sprint?'Sprint':'Classic'}</span></h2>
     <div className="flex gap-2">{sounds}<button onClick={leave} className="flex items-center gap-2 rounded-xl border border-red-200 px-3 py-2 text-xs font-bold text-red-600"><DoorOpen size={14}/> Leave</button></div></div>
     <div className="mb-2 grid grid-cols-2 gap-2 sm:grid-cols-4">{room.players.map(p=><div key={p.userId} className="flex items-center gap-2 rounded-xl border p-2" style={{borderColor:COLORS[p.color].fill,background:COLORS[p.color].soft}}><span className="h-3 w-3 rounded-full" style={{background:COLORS[p.color].fill}}/><div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-slate-800">{p.name}</p><p className="text-[10px] text-slate-500">{p.userId===room.hostId?'Host':p.userId===currentUser.id?'You':p.userId.startsWith('cpu-')?'Computer':'Player'}</p></div><span className="text-xs font-bold text-slate-800">{p.tokens.filter(t=>t===56).length}/{room.sprint?1:4}</span>{p.userId===room.hostId&&<Crown size={13}/>}</div>)}</div>
     {room.status==='waiting'?<div className="mx-auto flex min-h-[330px] max-w-xl flex-col items-center justify-center rounded-2xl border border-dashed border-violet-200 bg-violet-50 p-7 text-center"><Users size={34} className="text-violet-600"/><h3 className="mt-4 text-xl font-extrabold text-slate-900">Waiting for players</h3>
      {isHost?<Modes sprint={!!room.sprint} change={sprint=>emit({type:'ludo:mode',payload:{roomId:room.id,sprint}})}/>:<p>{room.sprint?'Sprint · First piece home wins':'Classic · Bring all four home'}</p>}<RulePanel rules={room.rules??defaults} onChange={isHost?rules=>emit({type:"ludo:rules",payload:{roomId:room.id,rules}}):undefined}/><p className="mt-2 text-sm text-slate-500">{room.statusMessage}</p><div className="mt-5 flex flex-wrap justify-center gap-2">{friends.filter(f=>onlineUserIds.has(f.id)&&!room.players.some(p=>p.userId===f.id)).map(f=><button key={f.id} onClick={()=>emit({type:'ludo:invite',payload:{roomId:room.id,targetUserId:f.id}})} className="rounded-full border border-violet-200 bg-white px-3 py-2 text-xs font-bold text-violet-700">+ Invite {f.name.split(' ')[0]}</button>)}</div>{isHost?<button disabled={room.players.length<2} onClick={()=>emit({type:'ludo:start',payload:{roomId:room.id}})} className="mt-6 rounded-xl bg-violet-600 px-7 py-3 font-bold text-white disabled:opacity-40">Start game · {room.players.length}/4 players</button>:<p className="mt-6 text-xs text-slate-500">Waiting for the host to start…</p>}</div>:<>
      <div role="status" className="mb-2 flex items-center gap-2 rounded-xl bg-slate-100 px-2 py-2 text-xs font-semibold text-slate-700">
       {active&&!rolling&&!room.winnerId&&<strong className="shrink-0 rounded-lg px-2 py-1 text-indigo-950" style={{background:COLORS[active.color].soft}}>{myTurn?'Your turn':active.name.slice(0,12)+"’s turn"}</strong>}
       <span>{rolling?'Rolling…':room.statusMessage}</span>
      </div>
      <Board key={room.id} onMoving={setMoving} rolling={rolling} room={room} me={currentUser.id} move={tokenIndex=>emit({type:"ludo:move",payload:{roomId:room.id,tokenIndex}})}/>
      {!room.winnerId&&!room.dice&&<div className="mt-2 flex items-center justify-center gap-3">
       <button onClick={()=>emit({type:'ludo:roll',payload:{roomId:room.id}})} disabled={!myTurn||rolling||moving} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-violet-600 px-5 font-bold text-white disabled:bg-slate-500"><Dices size={20}/>{rolling?'Rolling…':myTurn?'Roll dice':'Waiting for '+active?.name}</button>
       <div className="grid h-12 w-12 place-items-center rounded-xl bg-violet-100">{rolling?<Dices/>:diceFace(room.lastRoll)}</div>
      </div>}
      {room.winnerId&&!moving&&<div className="mt-4 rounded-xl bg-amber-50 p-4 text-center font-extrabold text-amber-800">🏆 {room.players.find(p=>p.userId===room.winnerId)?.name??'Player'} wins!{(soloMode||isHost)&&<button className="ml-3 rounded-xl bg-violet-700 px-4 py-3 text-white" onClick={()=>soloMode?startSolo():emit({type:'ludo:start',payload:{roomId:room.id}})}>Rematch</button>}</div>}
     </>}
    </section>
    {!soloMode&&<LudoSocial key={room.id} room={room} send={sendEvent} token={token} online={online}/> }
   </div>}
  </div>
 </main>;
}
function Modes({sprint,change}:{sprint:boolean;change:(s:boolean)=>void}){
 return <div className="my-4 w-full text-left">
 <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800">
 {['Classic','Sprint'].map((label,i)=><button key={label} aria-pressed={sprint===!!i} onClick={()=>change(!!i)}
 className={'rounded-xl py-3 text-sm font-bold '+(sprint===!!i?'bg-violet-600 text-white shadow':'text-slate-600 dark:text-slate-300')}>{label}</button>)}
 </div><p className="mt-2 text-xs text-slate-500 dark:text-slate-300">{sprint?'One piece starts on the track. First piece home wins.':'Get all four pieces home to win.'}</p></div>
}
function diceFace(n?:number|null){
 return n?<Die value={n} size={30}/>:<Dices/>;
}

const dots=[[],[4],[0,8],[0,4,8],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]];
function Die({value,size}:{value:number;size:number}){
 // Opposite faces sum to seven. Orient the selected face toward the viewer.
 const faces=[1,6,2,5,3,4];
 const orientation=['','rotateY(0deg)','rotateY(-90deg)','rotateX(-90deg)','rotateX(90deg)','rotateY(90deg)','rotateY(180deg)'][value];
 const rotations=['rotateY(0deg)','rotateY(180deg)','rotateY(90deg)','rotateY(-90deg)','rotateX(90deg)','rotateX(-90deg)'];
 return <div role="img" aria-label={'Rolled '+value} style={{width:size,height:size,position:'relative',transformStyle:'preserve-3d',transform:'rotateX(-12deg) rotateY(-14deg) '+orientation}}>
 {faces.map((n,i)=><div key={i} style={{
   position:'absolute',inset:0,transform:rotations[i]+' translateZ('+(size/2-.6)+'px)',backfaceVisibility:'hidden',
   display:'grid',gridTemplateColumns:'repeat(3,1fr)',gridTemplateRows:'repeat(3,1fr)',padding:'12%',
   borderRadius:'16%',background:n===value?'linear-gradient(145deg,#fff,#fffdf6 55%,#e6e1d5)':i===4?'#fffef8':'linear-gradient(140deg,#e8e4de,#b6ad9f)',
   boxShadow:'inset 0 0 0 1px #82787250, inset 1px 2px 3px #ffffffd9, inset -1px -2px 3px #75664b40'
 }}>{dots[n].map(d=><span key={d} style={{gridArea:(1+Math.floor(d/3))+' / '+(1+d%3),placeSelf:'center',width:n===1?'100%':'77%',aspectRatio:'1',borderRadius:'50%',background:n===1?'#e12a45':'#232338',boxShadow:'inset 1px 2px 3px #0009,0 1px 1px white'}}/>)}</div>)}
 </div>
}
function RollingDie({value,serial}:{value:number;serial:number}){
 const cube=useRef<HTMLDivElement>(null),shadow=useRef<HTMLDivElement>(null);
 useEffect(()=>{
   if(!cube.current||!shadow.current||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
   const w=cube.current.parentElement!.clientWidth;
   const side=serial%2?1:-1;
   const spin:Keyframe[]=[],shade:Keyframe[]=[];
   // Damped parabolic hops over a slowing diagonal slide.
   const hits=[0,.43,.69,.85,.95,1],heights=[.19,.075,.026,.008,.002];
   for(let i=0;i<=90;i++){
     const t=i/90,k=heights.findIndex((_,j)=>t<=hits[j+1]);
     const u=(t-hits[k])/(hits[k+1]-hits[k]);
     const h=4*u*(1-u)*heights[k]*w;
     const remaining=(1-t)**2;
     const x=-side*w*.32*remaining,y=w*.32*remaining;
     spin.push({transform:'translate3d('+x+'px,'+(y-h)+'px,'+h+'px) rotateX('+(720*remaining)+'deg) rotateY('+(-side*540*remaining)+'deg) rotateZ('+(side*200*remaining)+'deg)'});
     shade.push({transform:'translate('+x+'px,'+(y+14)+'px) scale('+(1+h/w*2)+')',opacity:.44-h/w*1.65});
   }
   const a=cube.current.animate(spin,{duration:1040,fill:'forwards'});
   const b=shadow.current.animate(shade,{duration:1040,fill:'forwards'});
   return ()=>{a.cancel();b.cancel()};
 },[serial]);
 return <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 grid place-items-center" style={{perspective:650}}>
   <div ref={shadow} className="absolute h-12 w-14 rounded-xl bg-black opacity-30 blur-md"/>
   <div ref={cube} style={{transformStyle:'preserve-3d'}}><Die value={value} size={50}/></div>
 </div>
}

const colors=Object.keys(COLORS) as (keyof typeof COLORS)[];
function Board({room,me,move,rolling,onMoving}:{onMoving:(moving:boolean)=>void;room:LudoRoom;rolling:boolean;me:string;move:(index:number)=>void}){
 const active=room.players[room.turnIndex];
 const board=useRef<HTMLDivElement>(null);
 const previous=useRef(room);
 useLayoutEffect(()=>{
   const old=previous.current;
   previous.current=room;
   if(!board.current||!old.dice||old.rollId!==room.rollId||room.dice!==null||!room.lastRoll)return;
   const from=old.players[old.turnIndex];
   const to=room.players.find(p=>p.userId===from.userId);
   if(!to)return;
   const index=to.tokens.findIndex((step,i)=>step>from.tokens[i]);
   if(index<0)return;
   return animateMove(board.current,old,room,to,index,onMoving);
 },[room.rollId,room.dice,room.lastRoll,onMoving]);
 const choices=!rolling&&active?.userId===me&&!room.winnerId&&room.dice?room.movableTokenIndexes:[];
 const [hover,focus]=useState(-1);
 const destinations=choices.map(i=>{
   const step=destination(active.tokens[i],room.dice!);
   const [r,c]=position(active.color,step,i);
   const index=step<51?(STARTS[active.color]+step)%52:-1;
   const capture=index>=0&&!safe(index,room.rules)&&room.players.some(p=>p.userId!==me&&p.tokens.some(t=>t>=0&&t<51&&(STARTS[p.color]+t)%52===index));
   return {i,r,c,title:step===56?'Home':capture?'Capture':step===0?'Enter':safe(index,room.rules)?'Safe':step>=51?'Home lane':'Move'};
 });
 const pieces=room.players.flatMap(player=>player.tokens.map((step,i)=>{
   const [r,c]=position(player.color,step,i);
   return {player,i,r,c,step};
 }));
 return <>
 <div style={{maxWidth:"min(530px, max(260px, 100dvh - 380px))"}} className="mx-auto w-full rounded-[22px] bg-indigo-950 p-2 shadow-lg">
 <div ref={board} className="relative grid aspect-square grid-cols-[repeat(15,minmax(0,1fr))] grid-rows-[repeat(15,minmax(0,1fr))] overflow-hidden rounded-2xl bg-white">
 {rolling&&room.lastRoll&&<RollingDie key={room.rollId} value={room.lastRoll} serial={room.rollId??0}/>}
 {Array.from({length:225},(_,i)=>{
   const r=Math.floor(i/15),c=i%15;
   const path=TRACK.findIndex(([x,y])=>x===c&&y===r);
   const lane=colors.find(k=>LANES[k].some(([y,x])=>r===y&&c===x));
   const start=colors.find(k=>STARTS[k]===path);
   const glow=destinations.some(d=>d.r===r&&d.c===c&&(!choices.includes(hover)||d.i===hover));
   return <div key={i} className="grid place-items-center" style={{background:start?COLORS[start].fill:lane?COLORS[lane].soft:'#fafaff',border:'0.5px solid #dcdff1',boxShadow:glow?'inset 0 0 0 3px #8b5cf6':undefined}}>
    {safe(path,room.rules)&&<span className="text-[10px] sm:text-sm" style={{color:start?'white':'#7369a2'}}>★</span>}
   </div>
 })}
 {colors.map((color,i)=>{
   const {fill,soft}=COLORS[color];
   const on=active?.color===color;
   return <div key={color} className="absolute" style={{width:'40%',height:'40%',left:i===1||i===2?'60%':0,top:i>=2?'60%':0,background:'linear-gradient(140deg,'+fill+','+fill+'cc)'}}>
    <div className="absolute inset-[9%] rounded-[20%]" style={{background:soft,boxShadow:on?'0 0 0 3px white,0 0 16px #ffffff88':'inset 0 2px 5px #0002'}}/>
    {HOMES[color].map(([r,c],n)=><span key={n} className="absolute rounded-full" style={{width:'18%',height:'18%',left:c%9===1?'16%':'66%',top:r%9===1?'16%':'66%',background:fill+'33',border:'2px solid '+fill+'55'}}/>)}
    {on&&<span className="absolute inset-0 grid place-items-center text-[10px] font-black uppercase tracking-wider" style={{color:'#27204a'}}>{active.userId===me?'You':'Turn'}</span>}
   </div>
 })}
 <div className="absolute left-[40%] top-[40%] grid h-1/5 w-1/5 place-items-center text-lg text-white" style={{background:'conic-gradient(from -45deg,#16a34a 25%,#eab308 0 50%,#2563eb 0 75%,#ef4444 0)'}}>★</div>
 {pieces.map(({player:p,i,r,c,step})=>{

   const stack=pieces.filter(t=>t.r===r&&t.c===c);
   const rank=stack.findIndex(t=>t.player===p&&t.i===i);
   const movable=p.userId===me&&choices.includes(i);
   const shift=stack.length>1?(rank-(stack.length-1)/2)*Math.min(.37,1/stack.length):0;
   return <button key={p.userId+i} data-piece={p.color+i} aria-hidden={step===56} aria-label={p.name+' · Piece '+(i+1)} disabled={!movable} onClick={()=>move(i)}
     className="absolute grid aspect-square -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-[9px] font-black text-white sm:text-xs"
     style={{opacity:step===56?0:1,pointerEvents:step===56?"none":undefined,left:(c+.5+shift)*100/15+'%',top:(r+.5+shift*.6)*100/15+'%',width:step<0?'7.7%':stack.length>1?'5%':'6%',background:'radial-gradient(circle at 32% 15%,#fffc,transparent 38%),radial-gradient(circle at 50% 40%,transparent 44%,#0003 70%),'+COLORS[p.color].fill,border:'1.5px solid white',zIndex:movable?14:2,boxShadow:movable?'0 0 0 3px #312e81,0 0 12px #a78bfa':'0 2px 0 #11154c66,0 3px 5px #0004'}}>{i+1}</button>
 })}
 </div></div>
 {room.dice&&<div className="mt-2 flex flex-wrap items-center justify-center gap-2">{rolling?<span className="grid h-11 place-items-center text-sm font-bold text-indigo-500">Rolling…</span>:diceFace(room.dice)}{destinations.map(d=><button key={d.i} onFocus={()=>focus(d.i)} onBlur={()=>focus(-1)} onMouseEnter={()=>focus(d.i)} onMouseLeave={()=>focus(-1)} onClick={()=>{focus(-1);move(d.i)}} className="min-h-11 rounded-xl bg-indigo-100 px-3 text-xs font-bold text-indigo-900">{d.i+1} · {d.title}</button>)}</div>}
 </>
}

// Animate against the last confirmed board. Each landing follows the actual track,
// including corners, the private lane, and the final square in the center.
function animateMove(board:HTMLElement,old:LudoRoom,room:LudoRoom,player:LudoRoom['players'][number],index:number,onMoving:(v:boolean)=>void){
 const start=old.players[old.turnIndex].tokens[index],end=player.tokens[index];
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const animations:Animation[]=[];
 const count=end-start;
 const stepMs=start===-1?330:count<=2?185:142;
 const duration=stepMs*count;
 const token=board.querySelector<HTMLElement>('[data-piece="'+player.color+index+'"]');
 if(!token||count<1||count>6)return;
 const frames:Keyframe[]=[];
 const cell=board.clientWidth/15;
 const keyframe=(r:number,c:number,h:number,offset:number,scale:number,angle:number):Keyframe=>({
   offset,top:(r+.5)*100/15+'%',left:(c+.5)*100/15+'%',
   transform:'translateY(' + (-cell*h) + 'px) rotate('+angle+'deg) scale('+scale+')',
   zIndex:18,opacity:1,
   boxShadow:'0 '+(2+h*cell)+'px '+(3+h*cell*.5)+'px rgba(19,15,58,'+(.4-h*.14)+')'
 });
 for(let i=0;i<count;i++){
   const [r,c]=position(player.color,start+i,index);
   const [nr,nc]=position(player.color,start+i+1,index);
   const lift=start===-1?1.18:.48;
   for(const t of [0,.2,.4,.6,.8,.94]){
     const arc=4*t*(1-t);
     frames.push(keyframe(r+(nr-r)*t,c+(nc-c)*t,lift*arc,(i+t)/count,1+.18*arc,(nc-c)*arc*4));
   }
   if(!reduced)stepSound(stepMs*(i+1)/1000,i);
 }
 const [r,c]=position(player.color,end,index);
 frames.push(keyframe(r,c,0,1,.96,0));
 if(reduced)stepSound(0,0);
 else animations.push(token.animate(frames,{duration}));
 let captured=false;
 for(const p of room.players){
   const before=old.players.find(o=>o.userId===p.userId);
   if(!before)continue;
   p.tokens.forEach((step,i)=>{
     if(step!==-1||before.tokens[i]<0||p.userId===player.userId)return;
     captured=true;
     const piece=board.querySelector<HTMLElement>('[data-piece="'+p.color+i+'"]');
     if(!piece||reduced)return;
     const [y,x]=position(p.color,-1,i);
     animations.push(piece.animate([keyframe(r,c,0,0,1,0),keyframe((r+y)/2,(c+x)/2,1.3,.45,1.18,-25),keyframe(y,x,0,1,1,0)],{delay:duration,duration:340,fill:'backwards'}));
   });
 }
 if(end===56||captured)finishSound(reduced?0:duration/1000,end===56);
 if(reduced)return;
 onMoving(true);
 const timer=window.setTimeout(()=>onMoving(false),duration+(captured?340:0));
 return ()=>{clearTimeout(timer);animations.forEach(a=>a.cancel());onMoving(false)};
}
