import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Copy, Crown, Dices, DoorOpen, Gamepad2, MessageCircle, Send, Users, Wifi } from 'lucide-react';
import type { LudoRoom, UserProfile, WsClientEvent, WsServerEvent } from '../shared/types';

interface Props {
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
const SAFE = new Set([0,8,13,21,26,34,39,47]);
function position(color:keyof typeof COLORS,steps:number,index:number):[number,number] {
 if(steps<0)return HOMES[color][index];
 if(steps>=51)return LANES[color][Math.min(5,steps-51)];
 return TRACK[(STARTS[color]+steps)%52];
}
function tileColor(r:number,c:number):string {
 if(r<6&&c<6)return COLORS.red.soft;
 if(r<6&&c>8)return COLORS.green.soft;
 if(r>8&&c>8)return COLORS.yellow.soft;
 if(r>8&&c<6)return COLORS.blue.soft;
 for(const [color,cells] of Object.entries(LANES)) if(cells.some(([rr,cc])=>rr===r&&cc===c)) return COLORS[color as keyof typeof COLORS].soft;
 if(r>=6&&r<=8&&c>=6&&c<=8)return '#ddd6fe';
 return TRACK.some(([rr,cc])=>rr===r&&cc===c)?'#fff':'#f8fafc';
}

export function LudoGame({currentUser,friends,onlineUserIds,sendEvent,events}:Props) {
 const [room,setRoom]=useState<LudoRoom|null>(null);
 const [code,setCode]=useState('');
 const [error,setError]=useState('');
 const [invite,setInvite]=useState<Extract<WsServerEvent,{type:'ludo:invite-received'}>['payload']|null>(null);
 const [chatText,setChatText]=useState('');
 const [copied,setCopied]=useState(false);
 useEffect(()=>{
  const event=events[events.length-1];
  if(!event)return;
  if(event.type==='ludo:room'){setRoom(event.payload.room);setError('');setInvite(null);}
  if(event.type==='ludo:error')setError(event.payload.message);
  if(event.type==='ludo:invite-received')setInvite(event.payload);
  if(event.type==='ludo:room-closed')setRoom(old=>old?.id===event.payload.roomId?null:old);
 },[events]);
 const tokens=useMemo(()=>{
  const map=new Map<string,{userId:string;color:keyof typeof COLORS;index:number}[]>();
  room?.players.forEach(p=>p.tokens.forEach((steps,index)=>{
   const [r,c]=position(p.color,steps,index),key=r+'-'+c;
   map.set(key,[...(map.get(key)??[]),{userId:p.userId,color:p.color,index}]);
  }));
  return map;
 },[room]);
 const active=room?.players[room.turnIndex],myTurn=active?.userId===currentUser.id,isHost=room?.hostId===currentUser.id;
 const emit=(event:WsClientEvent)=>{if(!sendEvent(event))setError('Chatter is reconnecting. Try again in a moment.');else setError('');};
 const leave=()=>{if(room)emit({type:'ludo:leave',payload:{roomId:room.id}});setRoom(null);};
 const sendChat=(e:FormEvent)=>{e.preventDefault();if(!room||!chatText.trim())return;emit({type:'ludo:chat',payload:{roomId:room.id,text:chatText.trim()}});setChatText('');};
 const copyCode=async()=>{if(!room)return;try{await navigator.clipboard.writeText(room.code);setCopied(true);window.setTimeout(()=>setCopied(false),1200);}catch{setError('Select the room code and copy it.');}};

 return <main className="h-full min-w-0 flex-1 overflow-y-auto bg-slate-50 p-3 dark:bg-[#18191A] sm:p-6">
  <div className="mx-auto max-w-7xl">
   <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
    <div><p className="text-xs font-bold uppercase tracking-[.2em] text-violet-500">Chatter Games</p><h1 className="text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">Ludo Arena 🎲</h1><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Play live with Chatter friends.</p></div>
    <span className="flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700"><Wifi size={14}/> Live multiplayer</span>
   </header>
   {error&&<div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
   {!room&&<div className="mx-auto grid max-w-5xl gap-5 lg:grid-cols-2">
    <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-[#242526]">
     <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-100 text-violet-700"><Gamepad2 size={28}/></div>
     <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Create a private game</h2>
     <p className="mt-2 text-sm leading-6 text-slate-500">Create a room for up to four players. Share its code or invite accepted contacts.</p>
     <button onClick={()=>emit({type:'ludo:create'})} className="mt-6 flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-3 font-bold text-white"><Users size={18}/> Create room</button>
     <div className="my-6 flex items-center gap-3 text-xs font-bold uppercase text-slate-400"><span className="h-px flex-1 bg-slate-200"/>Join with code<span className="h-px flex-1 bg-slate-200"/></div>
     <form onSubmit={e=>{e.preventDefault();emit({type:'ludo:join',payload:{code}});}} className="flex flex-col gap-2 sm:flex-row">
      <input value={code} onChange={e=>setCode(e.target.value.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g,'').slice(0,6))} maxLength={6} placeholder="6-character room code" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold tracking-[.2em] dark:bg-slate-900 dark:text-white"/>
      <button disabled={code.length!==6} className="rounded-xl bg-slate-900 px-5 py-3 text-sm font-bold text-white disabled:opacity-40">Join room</button>
     </form>
     {invite&&<div className="mt-5 rounded-xl border border-violet-200 bg-violet-50 p-4"><p className="font-bold text-violet-900">Game invitation</p><p className="mt-1 text-sm text-violet-700">{invite.fromUser.name} invited you · {invite.roomCode}</p><button onClick={()=>{setCode(invite.roomCode);emit({type:'ludo:join',payload:{code:invite.roomCode}});}} className="mt-3 rounded-lg bg-violet-600 px-4 py-2 text-sm font-bold text-white">Join game</button></div>}
    </section>
    <section className="rounded-3xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-[#242526]"><h2 className="font-extrabold text-slate-900 dark:text-white">Your Chatter friends</h2><p className="mt-1 text-sm text-slate-500">Online friends can be invited from a room.</p>
     <div className="mt-4 space-y-2">{friends.slice(0,8).map(f=><div key={f.id} className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-900"><div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-violet-100 font-bold text-violet-700">{f.avatarUrl?<img src={f.avatarUrl} alt="" className="h-full w-full object-cover"/>:f.name[0]?.toUpperCase()}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold dark:text-white">{f.name}</p><p className="text-xs text-slate-500">{onlineUserIds.has(f.id)?'Online':'Offline'}</p></div></div>)}{friends.length===0&&<p className="rounded-xl border border-dashed p-5 text-center text-sm text-slate-500">Add accepted contacts to invite them.</p>}</div>
    </section>
   </div>}
   {room&&<div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
    <section className="min-w-0 rounded-3xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-[#242526] sm:p-5">
     <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><span className="rounded-full bg-violet-100 px-3 py-1 text-[10px] font-extrabold uppercase text-violet-700">{room.status==='playing'?'Game in progress':'Waiting room'}</span><h2 className="mt-2 text-lg font-extrabold dark:text-white">Room {room.code}</h2></div><div className="flex gap-2"><button onClick={()=>void copyCode()} className="flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold dark:border-slate-700 dark:text-white"><Copy size={14}/>{copied?'Copied':'Copy code'}</button><button onClick={leave} className="flex items-center gap-2 rounded-xl border border-red-200 px-3 py-2 text-xs font-bold text-red-600"><DoorOpen size={14}/> Leave</button></div></div>
     <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">{room.players.map(p=><div key={p.userId} className="flex items-center gap-2 rounded-xl border p-2" style={{borderColor:COLORS[p.color].fill,background:COLORS[p.color].soft}}><span className="h-3 w-3 rounded-full" style={{background:COLORS[p.color].fill}}/><div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-slate-800">{p.name}</p><p className="text-[10px] text-slate-500">{p.userId===room.hostId?'Host':p.userId===currentUser.id?'You':'Player'}</p></div>{p.userId===room.hostId&&<Crown size={13}/>}</div>)}</div>
     {room.status==='waiting'?<div className="mx-auto flex min-h-[330px] max-w-xl flex-col items-center justify-center rounded-2xl border border-dashed border-violet-200 bg-violet-50 p-7 text-center"><Users size={34} className="text-violet-600"/><h3 className="mt-4 text-xl font-extrabold text-slate-900">Waiting for players</h3><p className="mt-2 text-sm text-slate-500">{room.statusMessage}</p><div className="mt-5 flex flex-wrap justify-center gap-2">{friends.filter(f=>onlineUserIds.has(f.id)&&!room.players.some(p=>p.userId===f.id)).map(f=><button key={f.id} onClick={()=>emit({type:'ludo:invite',payload:{roomId:room.id,targetUserId:f.id}})} className="rounded-full border border-violet-200 bg-white px-3 py-2 text-xs font-bold text-violet-700">+ Invite {f.name.split(' ')[0]}</button>)}</div>{isHost?<button disabled={room.players.length<2} onClick={()=>emit({type:'ludo:start',payload:{roomId:room.id}})} className="mt-6 rounded-xl bg-violet-600 px-7 py-3 font-bold text-white disabled:opacity-40">Start game ({room.players.length}/2 minimum)</button>:<p className="mt-6 text-xs text-slate-500">Waiting for the host to start…</p>}</div>:<>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2"><p className="text-sm font-bold text-slate-700">{room.statusMessage}</p>{active&&<span className="rounded-full px-3 py-1 text-xs font-extrabold" style={{color:COLORS[active.color].fill,background:COLORS[active.color].soft}}>{myTurn?'Your turn':active.name+"'s turn"}</span>}</div>
      <div className="mx-auto max-w-[620px] rounded-2xl border-4 border-amber-100 bg-amber-50 p-1"><div className="grid aspect-square gap-px overflow-hidden rounded-lg bg-slate-300" style={{gridTemplateColumns:'repeat(15,minmax(0,1fr))'}}>{Array.from({length:225},(_,i)=>{const r=Math.floor(i/15),c=i%15,key=r+'-'+c,items=tokens.get(key)??[],trackIndex=TRACK.findIndex(([rr,cc])=>rr===r&&cc===c),safe=trackIndex>=0&&SAFE.has(trackIndex);return <div key={key} className="relative flex min-h-0 min-w-0 items-center justify-center" style={{background:tileColor(r,c)}}>{safe&&<span className="absolute text-[7px] text-slate-400">★</span>}{items.map(t=>{const selectable=myTurn&&room.dice!==null&&room.movableTokenIndexes.includes(t.index)&&t.userId===currentUser.id;return <button key={t.userId+'-'+t.index} disabled={!selectable} onClick={()=>emit({type:'ludo:move',payload:{roomId:room.id,tokenIndex:t.index}})} aria-label={'Move token '+(t.index+1)} className="relative z-10 flex h-[78%] w-[78%] items-center justify-center rounded-full border-2 border-white text-[7px] font-black text-white shadow-sm disabled:cursor-default" style={{background:COLORS[t.color].fill,outline:selectable?'2px solid #7c3aed':'none',outlineOffset:1}}>{t.index+1}</button>;})}</div>;})}</div></div>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-3"><button onClick={()=>emit({type:'ludo:roll',payload:{roomId:room.id}})} disabled={!myTurn||room.dice!==null||Boolean(room.winnerId)} className="flex min-w-40 items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3 font-bold text-white disabled:opacity-40"><Dices size={20}/> Roll dice</button><div className="flex h-12 w-12 items-center justify-center rounded-xl border-2 bg-white text-2xl font-black dark:bg-slate-800 dark:text-white">{room.dice??'–'}</div>{room.dice!==null&&myTurn&&<span className="text-xs text-violet-600">Choose a highlighted token</span>}</div>
      {room.winnerId&&<div className="mt-4 rounded-xl bg-amber-50 p-4 text-center font-extrabold text-amber-800">🏆 {room.players.find(p=>p.userId===room.winnerId)?.name??'Player'} wins!</div>}
     </>}
    </section>
    <aside className="space-y-4"><section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-[#242526]"><h3 className="flex items-center gap-2 font-bold dark:text-white"><MessageCircle size={17}/> Room chat <span className="ml-auto text-[10px] text-emerald-600">LIVE</span></h3><div className="mt-3 flex max-h-72 min-h-36 flex-col gap-2 overflow-y-auto rounded-xl bg-slate-50 p-3 dark:bg-slate-900">{room.chat.map(m=><p key={m.id} className="break-words text-sm"><strong className="text-violet-700">{m.userName}: </strong>{m.text}</p>)}{room.chat.length===0&&<p className="m-auto text-center text-xs text-slate-400">Messages from everyone in this room appear here.</p>}</div><form onSubmit={sendChat} className="mt-3 flex gap-2"><input value={chatText} onChange={e=>setChatText(e.target.value.slice(0,240))} maxLength={240} placeholder="Message players…" className="min-w-0 flex-1 rounded-xl border px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"/><button disabled={!chatText.trim()} aria-label="Send message" className="rounded-xl bg-violet-600 px-3 text-white disabled:opacity-40"><Send size={17}/></button></form></section><section className="rounded-2xl border bg-white p-4 dark:border-slate-700 dark:bg-[#242526]"><h3 className="font-bold dark:text-white">Fair play</h3><p className="mt-2 text-xs leading-5 text-slate-500">Dice, turns, legal moves and captures are validated by Chatter's server and synchronized to every player. Group voice is the next upgrade.</p></section></aside>
   </div>}
  </div>
 </main>;
}
