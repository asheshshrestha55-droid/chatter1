import {createContext,useRef,useState,useEffect} from 'react';
import {orbitHeaders} from './orbitNative';
export const ChatterGames=createContext<{
 friends:{id:string;name:string;online:boolean}[];
 invite:(id:string,text:string)=>Promise<void>;
 post:(text:string)=>Promise<unknown>
}|null>(null);
type Seat={name:string;mine:boolean;voice?:boolean};
export type Signal={from:string;desc:RTCSessionDescriptionInit};
export function useTableVoice(seats:Seat[],send:(body:object)=>Promise<any>,say:(msg:string)=>void){
 const [enabled,set]=useState(false),[muted,mute]=useState(false);
 const tracks=useRef<MediaStream|null>(null);
 const generation=useRef(0),connections=useRef(new Map<string,{pc:RTCPeerConnection;audio:HTMLAudioElement}>());
 const ice=useRef<RTCIceServer[]>([]);
 const sendRef=useRef(send);sendRef.current=send;
 function drop(name:string){
   const item=connections.current.get(name);
   item?.pc.close();if(item)item.audio.srcObject=null;
   connections.current.delete(name);
 }
 function end(notify=true){
   generation.current++;
   if(notify&&tracks.current)void sendRef.current({cmd:'voice',enabled:false}).catch(()=>{});
   tracks.current?.getTracks().forEach(t=>t.stop());tracks.current=null;
   for(const name of connections.current.keys())drop(name);
   set(false);mute(false);
 }
 useEffect(()=>{const hide=()=>{if(document.hidden)end()};document.addEventListener('visibilitychange',hide);return()=>{document.removeEventListener('visibilitychange',hide);end(false)}},[]);
 async function begin(){
  const n=++generation.current;
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:true});
    if(generation.current!==n){stream.getTracks().forEach(t=>t.stop());return}
    tracks.current=stream;
    const r=await fetch('/api/arcade/player/ice',{headers:orbitHeaders(),signal:AbortSignal.timeout(6000)});
    if(!r.ok)throw Error();
    ice.current=(await r.json()).iceServers;
    if(generation.current!==n)return;
    await sendRef.current({cmd:'voice',enabled:true});
    if(generation.current===n){set(true);say('Voice on · Use Tools to mute or leave')}
  }catch{if(generation.current===n){end();say('Voice unavailable. Check microphone permission.')}}
 }
 function peer(name:string){
   const existing=connections.current.get(name);if(existing)return existing.pc;
   const pc=new RTCPeerConnection({iceServers:ice.current});
   const audio=new Audio();audio.autoplay=true;
   connections.current.set(name,{pc,audio});
   tracks.current!.getTracks().forEach(t=>pc.addTrack(t,tracks.current!));
   pc.ontrack=e=>{audio.srcObject=e.streams[0]??new MediaStream([e.track]);void audio.play().catch(()=>say('Tap Resume audio in Tools'))};
   pc.onconnectionstatechange=()=>{if(pc.connectionState==='failed'){drop(name);say('Voice interrupted. Rejoin voice to retry.')}};
   return pc;
 }
 async function sendDescription(pc:RTCPeerConnection,to:string,desc:RTCSessionDescriptionInit){
   await pc.setLocalDescription(desc);
   if(pc.iceGatheringState!=='complete')await new Promise<void>(resolve=>{
     const timer=setTimeout(resolve,4000);
     pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete'){clearTimeout(timer);resolve()}}
   });
   if(pc.signalingState!=='closed')await sendRef.current({cmd:'rtc',to,desc:pc.localDescription?.toJSON()});
 }
 async function signal({from,desc}:Signal){
   if(!tracks.current)return;
   try{
    if(desc.type==='offer')drop(from);
    const pc=peer(from);await pc.setRemoteDescription(desc);
    if(desc.type==='offer')await sendDescription(pc,from,await pc.createAnswer());
   }catch{drop(from);say('Could not connect voice. Try again.')}
 }
 useEffect(()=>{
   if(!enabled)return;
   const mine=seats.find(s=>s.mine);
   if(!mine?.voice)return;
   const others=seats.filter(s=>s.voice&&!s.mine);
   for(const name of connections.current.keys())if(!others.some(s=>s.name===name))drop(name);
   for(const s of others)if(mine.name<s.name&&!connections.current.has(s.name)){
     const pc=peer(s.name);void pc.createOffer().then(desc=>sendDescription(pc,s.name,desc)).catch(()=>drop(s.name));
   }
 },[enabled,seats]);
 return {enabled,muted,signal,end,begin,toggle:()=>{tracks.current?.getAudioTracks().forEach(t=>t.enabled=muted);mute(!muted)},resume:()=>connections.current.forEach(p=>void p.audio.play().catch(()=>{}))};
}