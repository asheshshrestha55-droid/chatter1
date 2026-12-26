import {useEffect,useRef,useState} from 'react';
import type {Color} from '../shared/chessRules';
export type ChessSignal={from:Color;desc:RTCSessionDescriptionInit};
export function useChessVoice(token:string,color:Color|undefined,opponentVoice:boolean,send:(body:object)=>Promise<unknown>,notice:(msg:string)=>void){
 const [enabled,setEnabled]=useState(false),[muted,setMuted]=useState(false),[connecting,setConnecting]=useState(false),[connected,setConnected]=useState(false);
 const media=useRef<MediaStream|null>(null),pc=useRef<RTCPeerConnection|null>(null),audio=useRef<HTMLAudioElement|null>(null),ice=useRef<RTCIceServer[]>([]),generation=useRef(0);
 const sendRef=useRef(send),noticeRef=useRef(notice);sendRef.current=send;noticeRef.current=notice;
 function drop(){pc.current?.close();pc.current=null;if(audio.current)audio.current.srcObject=null;audio.current=null;setConnected(false)}
 function end(notify=true){generation.current++;if(notify&&media.current)void sendRef.current({cmd:'voice',enabled:false}).catch(()=>{});media.current?.getTracks().forEach(t=>t.stop());media.current=null;drop();setEnabled(false);setMuted(false);setConnecting(false)}
 useEffect(()=>{const hide=()=>{if(document.hidden)end()};document.addEventListener('visibilitychange',hide);return()=>{document.removeEventListener('visibilitychange',hide);end(false)}},[]);
 async function begin(){
  const n=++generation.current;setConnecting(true);
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:true});
   if(generation.current!==n){stream.getTracks().forEach(t=>t.stop());return}
   media.current=stream;
   const r=await fetch('/api/turn/ice-servers',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(6000)}).catch(()=>null);
   ice.current=r?.ok?(await r.json()).iceServers??[]:[];
   if(generation.current!==n)return;
   await sendRef.current({cmd:'voice',enabled:true});
   if(generation.current===n){setEnabled(true);setConnecting(false);noticeRef.current(r?.ok?'Voice enabled. Waiting for your opponent.':'Voice enabled; relay unavailable, direct connection may fail.')}
  }catch{if(generation.current===n){end();noticeRef.current('Microphone unavailable. Check permissions or use chat.')}}
 }
 function peer(){
  if(pc.current)return pc.current;if(!media.current)throw Error('Microphone unavailable');
  const p=new RTCPeerConnection({iceServers:ice.current});pc.current=p;
  const a=new Audio();a.autoplay=true;audio.current=a;media.current.getTracks().forEach(t=>p.addTrack(t,media.current!));
  p.ontrack=e=>{a.srcObject=e.streams[0]??new MediaStream([e.track]);void a.play().catch(()=>noticeRef.current('Tap Resume audio to hear voice.'))};
  p.onconnectionstatechange=()=>{if(pc.current!==p)return;setConnected(p.connectionState==='connected');if(p.connectionState==='failed'){drop();noticeRef.current('Voice could not connect. Rejoin voice or use text chat.')}};
  return p;
 }
 async function description(p:RTCPeerConnection,to:Color,desc:RTCSessionDescriptionInit){
  await p.setLocalDescription(desc);
  if(p.iceGatheringState!=='complete')await new Promise<void>(resolve=>{const timer=setTimeout(resolve,4000);p.onicegatheringstatechange=()=>{if(p.iceGatheringState==='complete'){clearTimeout(timer);resolve()}}});
  if(pc.current===p&&p.signalingState!=='closed'&&media.current)await sendRef.current({cmd:'rtc',to,desc:p.localDescription?.toJSON()});
 }
 async function signal(s:ChessSignal){
  if(!media.current||s.from===color)return;
  try{if(s.desc.type==='offer')drop();const p=peer();await p.setRemoteDescription(s.desc);if(s.desc.type==='offer')await description(p,s.from,await p.createAnswer())}catch{drop();noticeRef.current('Voice connection interrupted. Rejoin voice to retry.')}
 }
 useEffect(()=>{
  if(!enabled)return;
  if(!opponentVoice){if(pc.current)drop();return}
  if(color==='w'&&!pc.current){try{const p=peer();void p.createOffer().then(d=>description(p,'b',d)).catch(()=>{drop();noticeRef.current('Voice could not connect. Rejoin voice to retry.')})}catch{noticeRef.current('Voice unavailable.')}}
 },[enabled,opponentVoice,color]);
 return {enabled,muted,connecting,connected,begin,end,signal,toggle:()=>{media.current?.getAudioTracks().forEach(t=>t.enabled=muted);setMuted(!muted)},resume:()=>{void audio.current?.play().catch(()=>noticeRef.current('Audio unavailable.'))}};
}
