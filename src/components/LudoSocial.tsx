import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, PhoneOff, Send, MessageCircle } from 'lucide-react';
import type { LudoRoom, VoicePacket, WsClientEvent } from '../shared/types';

type Props={room:LudoRoom; send:(event:WsClientEvent)=>boolean; token:string};
type Peer={pc:RTCPeerConnection; audio:HTMLAudioElement; queue:RTCIceCandidateInit[]};

function Voice({room,send,token}:Props) {
 const [state,setState]=useState<'off'|'joining'|'live'>('off');
 const [muted,setMuted]=useState(false);
 const [notice,setNotice]=useState('');
 const [connected,setConnected]=useState<string[]>([]);
 const stream=useRef<MediaStream|null>(null);
 const ice=useRef<RTCIceServer[]>([]);
 const peers=useRef(new Map<string,Peer>());
 const attempt=useRef(0);
 const roomId=room.id;
 function signal(action:VoicePacket['action'],extra:Partial<VoicePacket>={}){
   return send({type:'ludo:voice',payload:{roomId,action,...extra}});
 }
 function remove(id:string){
   const p=peers.current.get(id);
   peers.current.delete(id);
   if(p){p.pc.close();p.audio.srcObject=null;}
   setConnected(old=>old.filter(x=>x!==id));
 }
 function leave(){
   attempt.current++;
   if(stream.current)signal('leave');
   stream.current?.getTracks().forEach(t=>t.stop());
   stream.current=null;
   for(const id of peers.current.keys())remove(id);
   setMuted(false);setState('off');setNotice('');
 }
 async function join(){
   const gen=++attempt.current;
   setState('joining');setNotice('');
   try{
     if(!navigator.mediaDevices?.getUserMedia)throw Error();
     const local=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
     if(gen!==attempt.current){local.getTracks().forEach(t=>t.stop());return;}
     stream.current=local;
     local.getAudioTracks()[0].onended=()=>{if(stream.current===local)leave()};
     ice.current=[{urls:'stun:stun.l.google.com:19302'}];
     try{
       const r=await fetch('/api/turn/ice-servers',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(4500)});
       const data=r.ok?await r.json():null;
       if(gen===attempt.current&&data?.iceServers?.length)ice.current=data.iceServers;
     }catch{ /* Direct connections still work without a relay. */ }
     if(gen!==attempt.current)return;
     if(!signal('join')){leave();setNotice('Reconnect to Chatter and try again.');return;}
     setState('live');
   }catch{
     if(gen===attempt.current){leave();setNotice('Allow microphone access. On Android, install Chatter 0.4.0 or newer.');}
   }
 }
 useEffect(()=>{
   async function receive({detail:m}:CustomEvent<VoicePacket>){
     if(m.roomId!==roomId||!stream.current)return;
     if(m.action==='busy'){leave();setNotice('Voice is already open on another device.');return;}
     const id=m.peer;
     if(!id)return;
     if(m.action==='leave'){remove(id);return;}
     let p=peers.current.get(id);
     if(!p){
       const pc=new RTCPeerConnection({iceServers:ice.current});
       const audio=new Audio();
       audio.autoplay=true;
       p={pc,audio,queue:[]};peers.current.set(id,p);
       pc.onicecandidate=e=>{if(e.candidate&&peers.current.get(id)?.pc===pc)signal('ice',{peer:id,ice:e.candidate.toJSON()})};
       pc.ontrack=e=>{audio.srcObject=new MediaStream([e.track]);audio.play().catch(()=>setNotice('Tap to enable sound'))};
       pc.onconnectionstatechange=()=>{
         if(peers.current.get(id)?.pc!==pc)return;
         if(pc.connectionState==='connected')setConnected(old=>[...new Set([...old,id])]);
         if(pc.connectionState==='failed'){remove(id);setNotice('Voice connection failed. Leave voice and rejoin.');}
       };
       stream.current.getTracks().forEach(t=>pc.addTrack(t,stream.current!));
     }
     const {pc,queue}=p;
     if(m.action==='ice'&&m.ice){
       if(!pc.remoteDescription)queue.push(m.ice);else await pc.addIceCandidate(m.ice);
       return;
     }
     if(m.action==='join'){
       await pc.setLocalDescription(await pc.createOffer());
       signal('offer',{peer:id,sdp:pc.localDescription?.sdp});return;
     }
     if((m.action==='offer'||m.action==='answer')&&m.sdp){
       await pc.setRemoteDescription({type:m.action,sdp:m.sdp});
       for(const candidate of queue.splice(0))await pc.addIceCandidate(candidate);
       if(m.action==='offer'){
         await pc.setLocalDescription(await pc.createAnswer());
         signal('answer',{peer:id,sdp:pc.localDescription?.sdp});
       }
     }
   }
   const listener=(e:Event)=>{void receive(e as CustomEvent<VoicePacket>).catch(()=>{if(stream.current)setNotice('Voice interrupted. Leave voice and rejoin.')})};
   const hide=()=>{if(document.hidden)leave()};
   window.addEventListener('chatter-voice',listener);
   document.addEventListener('visibilitychange',hide);
   window.addEventListener('pagehide',leave);
   return ()=>{window.removeEventListener('chatter-voice',listener);document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',leave);leave()};
 },[roomId,send]);
 return <div>
 <div className="flex items-center gap-2">
 {state==='off'?<button onClick={join} className="flex min-h-11 items-center gap-2 rounded-2xl bg-violet-600 px-4 text-sm font-bold text-white"><Mic size={17}/>Join voice</button>:
 <>
 {state==='live'&&<button className="flex min-h-11 items-center gap-2 rounded-xl bg-emerald-100 px-3 text-sm font-bold text-emerald-900" onClick={()=>{stream.current?.getAudioTracks().forEach(t=>t.enabled=muted);setMuted(!muted)}}>{muted?<MicOff size={17}/>:<Mic size={17}/>}{muted?'Unmute':'Mute'}</button>}
 <button aria-label="Leave voice" onClick={leave} className="rounded-xl bg-rose-100 p-3 text-rose-700"><PhoneOff size={18}/></button></>}
 <span className="min-w-0 flex-1 text-xs">{state==='off'?'Mic off · Players only':state==='joining'?'Connecting…':(muted?'Muted':'Mic on')+' · '+(connected.length?room.players.filter(p=>connected.includes(p.userId)).map(p=>p.name).join(', '):'Waiting for friends')}</span>
 </div>
 {notice==='Tap to enable sound'?<button onClick={()=>{setNotice('');peers.current.forEach(p=>p.audio.play().catch(()=>setNotice(notice)))}}>{notice}</button>:notice&&<p role="alert" className="mt-1 text-xs">{notice}</p>}
 </div>
}

export function LudoSocial(props:Props & {online:boolean}){
 const {room,send,online}=props;
 const [text,setText]=useState('');
 const [open,setOpen]=useState(false);
 const log=useRef<HTMLDivElement>(null);
 const last=room.chat.at(-1);
 useEffect(()=>{if(log.current)log.current.scrollTop=log.current.scrollHeight},[open,last?.id]);
 function post(value:string){
   if(value.trim()&&send({type:'ludo:chat',payload:{roomId:room.id,text:value.trim()}}))setText('');
 }
 return <aside className="sticky bottom-0 z-30 self-start rounded-3xl border border-slate-200 bg-white p-3 text-slate-900 shadow-lg xl:top-2 xl:bottom-auto dark:border-slate-700 dark:bg-slate-900 dark:text-white">
 {online?<Voice {...props}/>:<p>Reconnecting…</p>}
 <button aria-expanded={open} onClick={()=>setOpen(!open)} className="mt-2 flex min-h-10 w-full items-center gap-2 rounded-xl bg-slate-100 px-3 text-left text-sm dark:bg-slate-800">
 <MessageCircle size={17}/><span className="flex-1 truncate">{open?'Room chat':last?last.userName+': '+last.text:'Chat with players'}</span>{open?'Hide':'Open'}</button>
 {open&&<><div ref={log} role="log" className="max-h-[20dvh] overflow-auto py-2 text-sm">
 {room.chat.map(m=><p className="break-words py-1" key={m.id}><b className="text-violet-600 dark:text-violet-300">{m.userName} </b>{m.text}</p>)}</div>
 <div className="mb-2 flex gap-2">{['Nice move!','🎯','😂','GG!'].map(x=><button key={x} disabled={!online} className="rounded-xl bg-violet-100 px-3 py-2 text-xs text-violet-900" onClick={()=>post(x)}>{x}</button>)}</div>
 <form className="flex gap-2" onSubmit={e=>{e.preventDefault();post(text)}}>
 <input aria-label="Message players" maxLength={240} className="min-w-0 flex-1 rounded-xl border px-3" value={text} placeholder="Message players…" onChange={e=>setText(e.target.value)}/>
 <button aria-label="Send to room" disabled={!online||!text.trim()} className="rounded-xl bg-violet-600 p-3 text-white disabled:opacity-40"><Send size={18}/></button></form></>}
 </aside>
}
