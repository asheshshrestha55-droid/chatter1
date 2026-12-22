import { Maximize2, Minimize2, Mic, MicOff, Video, VideoOff, SwitchCamera, Sparkles, PhoneOff, X } from 'lucide-react';
import { useLayoutEffect, type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';

const reactions = ['❤️','😂','👏','😮','👍','🎉'];
const looks = [
  ['Natural', 'none', '#75d3ba'],
  ['Glow', 'brightness(1.12) contrast(.94) saturate(1.12)', '#facaa1'],
  ['Golden', 'sepia(.34) saturate(1.32) contrast(1.07)', '#ffb23e'],
  ['Frost', 'hue-rotate(18deg) saturate(.86) brightness(1.08)', '#79d4fa'],
  ['Vivid', 'contrast(1.15) saturate(1.55)', '#ed68af'],
  ['Film', 'sepia(.65) contrast(.94) brightness(1.06)', '#bf9065'],
  ['Mono', 'grayscale(1) contrast(1.14)', '#a9a9b0'],
] as const;

function useFloatingTile(active:boolean, expand:()=>void) {
  const tile = useRef<HTMLDivElement>(null);
  const drag = useRef<{id:number;x:number;y:number;left:number;top:number;moved:boolean}|null>(null);
  const saved = useRef<{x:number;y:number}|null>(null);
  function place(x:number,y:number) {
    const node=tile.current;
    if(!node) return;
    const view=window.visualViewport;
    const left=view?.offsetLeft??0, top=view?.offsetTop??0;
    const w=view?.width??window.innerWidth, h=view?.height??window.innerHeight;
    const ceiling=top+(h>500?48:8);
    const floor=Math.max(ceiling,top+h-node.offsetHeight-12);
    const edge=Math.max(left+8,left+w-node.offsetWidth-8);
    const pos={x:Math.min(edge,Math.max(left+8,x)),y:Math.min(floor,Math.max(ceiling,y))};
    saved.current=pos;
    node.style.left=pos.x+'px';
    node.style.top=pos.y+'px';
  }
  useLayoutEffect(()=>{
    if(!active) return;
    const fit=()=>place(saved.current?.x??Infinity,saved.current?.y??(window.innerHeight-(tile.current?.offsetHeight??0)-86));
    fit();
    const view=window.visualViewport;
    view?.addEventListener('resize',fit);
    view?.addEventListener('scroll',fit);
    window.addEventListener('resize',fit);
    return ()=>{
      view?.removeEventListener('resize',fit);
      view?.removeEventListener('scroll',fit);
      window.removeEventListener('resize',fit);
      drag.current=null;
      if(tile.current){tile.current.style.left='';tile.current.style.top='';}
    };
  },[active]);
  const handlers = active ? {
    onPointerDown(e:ReactPointerEvent<HTMLDivElement>){
      if(!e.isPrimary || e.button!==0 || (e.target as Element).closest('button')) return;
      const node=e.currentTarget;
      const r=node.getBoundingClientRect();
      drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,left:r.left,top:r.top,moved:false};
      node.setPointerCapture(e.pointerId);
    },
    onPointerMove(e:ReactPointerEvent<HTMLDivElement>){
      const d=drag.current;
      if(!d||d.id!==e.pointerId)return;
      const dx=e.clientX-d.x,dy=e.clientY-d.y;
      if(!d.moved && Math.hypot(dx,dy)<6) return;
      d.moved=true;
      place(d.left+dx,d.top+dy);
    },
    onPointerUp(e:ReactPointerEvent<HTMLDivElement>){
      const d=drag.current;
      if(!d||d.id!==e.pointerId)return;
      drag.current=null;
      if(!d.moved)expand();
    },
    onLostPointerCapture(){drag.current=null;},
    onPointerCancel(){drag.current=null;},
  } : {};
  return {tile,handlers};
}

type CameraSide = 'user' | 'environment';
function cameraSide(track: MediaStreamTrack | undefined, fallback: CameraSide): CameraSide {
  const side = track?.getSettings?.().facingMode;
  if (side === 'user' || side === 'environment') return side;
  if (/\b(back|rear|environment)\b/i.test(track?.label ?? '')) return 'environment';
  if (/\b(front|selfie)\b/i.test(track?.label ?? '')) return 'user';
  return fallback;
}

type ActiveCall = {
  callId: string;
  conversationId: string;
  peerId: string;
  media: 'audio' | 'video';
  status: 'calling' | 'incoming' | 'accepted' | 'declined' | 'ended';
};

export type CallSignal = {
  callId: string;
  fromUserId: string;
  kind: 'description' | 'candidate';
  description?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  sequence: number;
};

interface CallOverlayProps {
  call: ActiveCall;
  peerName: string;
  authToken: string;
  callError?: string;
  signals: CallSignal[];
  isCaller: boolean;
  onSignal: (signal: { callId: string; conversationId: string; targetUserId: string; kind: 'description' | 'candidate'; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }) => void;
  onAccept: () => void;
  onDecline: () => void;
  onEnd: () => void;
  onClose: () => void;
}

export function CallOverlay({
  call,
  peerName,
  authToken,
  callError = '',
  signals,
  isCaller,
  onSignal,
  onAccept,
  onDecline,
  onEnd,
  onClose,
}: CallOverlayProps) {
  const [side, setSide] = useState<CameraSide>('user');
  const [mirror, setMirror] = useState({user:true, environment:false});
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const [peerReady, setPeerReady] = useState(false);
  const signalQueue = useRef(Promise.resolve());
  const authRef=useRef(authToken);
  const reportHealth=(metric:string)=>{
    if(!authRef.current || typeof fetch!=='function')return;
    void fetch('/api/diagnostics',{method:'POST',headers:{Authorization:'Bearer '+authRef.current,'Content-Type':'application/json'},body:JSON.stringify({metric})}).catch(()=>{});
  };
  useLayoutEffect(()=>{authRef.current=authToken;},[authToken]);
  const sendRef = useRef(onSignal);
  useEffect(() => { sendRef.current = onSignal; }, [onSignal]);
  const handledSignalRef = useRef<number>(0);
  const [attempt, setAttempt] = useState(0);
  const [captureFailed, setCaptureFailed] = useState(false);
  const [blockedPlayback, setBlockedPlayback] = useState(false);
  const [mediaError, setMediaError] = useState('');
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [networkError, setNetworkError] = useState('');
  const [connectionState, setConnectionState] = useState('Connecting…');
  const [isSwitchingCamera, setIsSwitchingCamera] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);

  const [reaction,reactWith]=useState<{emoji:string;id:number}|null>(null);
  const flash=(emoji:string)=>reactWith({emoji,id:Date.now()});
  useEffect(()=>{
    if(!reaction)return;
    const stop=window.setTimeout(()=>reactWith(null),1700);
    return ()=>window.clearTimeout(stop);
  },[reaction]);
  const [look,setLook]=useState(0);
  const [theirs,setTheirs]=useState(0);
  const [filters,setFilters]=useState(false);
  const [shared,setShared]=useState(false);
  const choice=useRef(0);
  const channel=useRef<RTCDataChannel|null>(null);
  const expand=()=>{setIsMinimized(false);setIsFullScreen(true);};
  const {tile,handlers}=useFloatingTile(isMinimized,expand);
  const selectLook=(index:number)=>{
    choice.current=index;
    setLook(index);
    if(channel.current?.readyState==='open'){
      try {channel.current.send('look:'+index);} catch {setShared(false);}
    }
  };
  useEffect(()=>{
    choice.current=0;
    setLook(0);setTheirs(0);setFilters(false);setShared(false);
  },[call.callId]);

  // Play a short repeating ringtone while a call is ringing. Stop it as soon
  // as the call is answered, declined, or ended.
  useEffect(() => {
    if (call.status !== 'calling' && call.status !== 'incoming') return;

    const AudioContextClass = window.AudioContext;
    if (!AudioContextClass) return;

    let audioContext: AudioContext;
    let intervalId: number | undefined;
    let stopped = false;

    const playTone = (frequency: number, startAt: number, duration: number) => {
      if (!audioContext || audioContext.state === 'closed') return;
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, startAt);
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.12, startAt + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(startAt);
      oscillator.stop(startAt + duration + 0.03);
    };

    const ring = () => {
      if (stopped || !audioContext || audioContext.state === 'closed') return;
      const startAt = audioContext.currentTime + 0.03;
      if (call.status === 'incoming') {
        playTone(880, startAt, 0.32);
        playTone(660, startAt + 0.38, 0.32);
      } else {
        playTone(480, startAt, 0.75);
      }
    };

    try {
      audioContext = new AudioContextClass();
      void audioContext.resume().then(() => {
        if (!stopped) ring();
      }).catch(() => {
        // Some browsers require a user gesture before allowing call audio.
      });
      intervalId = window.setInterval(ring, call.status === 'incoming' ? 1800 : 2200);
    } catch {
      // Audio is optional; the visual call status remains available.
    }

    return () => {
      stopped = true;
      if (intervalId !== undefined) window.clearInterval(intervalId);
      if (audioContext && audioContext.state !== 'closed') {
        void audioContext.close().catch(() => undefined);
      }
    };
  }, [call.callId, call.status]);

  useEffect(() => {
    if (call.status !== 'accepted') return;
    let cancelled = false;
    let timer: number | undefined;
    let captureTimer: number | undefined;
    let expired = false;
    setNetworkError('');
    setCaptureFailed(false);
    setBlockedPlayback(false);
    setMediaError('');
    setConnectionState(call.media === 'video' ? 'Starting camera…' : 'Starting microphone…');

    const connect = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('This browser cannot access your camera or microphone. Open Chatter over HTTPS in a supported browser.');
        }
        captureTimer = window.setTimeout(() => {
          expired = true;
          setConnectionState('Media unavailable');
          setMediaError('Check microphone' + (call.media === 'video' ? ' and camera' : '') +
            ' access in Settings → Apps → Chatter → Permissions. Close other calls and try again.');
          {setCaptureFailed(true); reportHealth('media');}
        }, 20000);
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: call.media === 'video' ? { facingMode: { ideal: 'user' } } : false,
        });
        window.clearTimeout(captureTimer);
        if (cancelled || expired) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        localStreamRef.current = stream;
        setConnectionState('Connecting…');
        if (call.media === 'video') setSide(cameraSide(stream.getVideoTracks()[0], 'user'));
        const preview = localVideoRef.current;
        if (preview) {
          preview.muted = true;
          preview.srcObject = stream;
          void preview.play().catch(() => { if (!cancelled) setBlockedPlayback(true); });
        }

        const loadRelays = async ():Promise<RTCIceServer[]> => {
          const controller = new AbortController();
          const timeout = window.setTimeout(() => controller.abort(), 5500);
          try {
            const response = await fetch('/api/turn/ice-servers', {
              headers: {Authorization: 'Bearer '+authRef.current},
              credentials:'same-origin', cache:'no-store', signal:controller.signal,
            });
            if (!response.ok) return [];
            const data = await response.json();
            return Array.isArray(data.iceServers) ? data.iceServers : [];
          } catch { return []; }
          finally { window.clearTimeout(timeout); }
        };
        const iceServers = await loadRelays();
        let hasRelay = iceServers.some(s => [s.urls].flat().some(u => /^turns?:/i.test(u)));
        if (!iceServers.length) iceServers.push({urls:'stun:stun.l.google.com:19302'});
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const peer = new RTCPeerConnection({ iceServers });
        peerRef.current = peer;
        if(call.media==='video'){
          // Send a preset index only. Effects never change the source media.
          const bind=(link:RTCDataChannel)=>{
            if(cancelled || link.label!=='chatter-looks')return;
            channel.current=link;
            const opened=()=>{
              if(cancelled)return;
              try {link.send('look:'+choice.current);setShared(true);} catch {setShared(false);}
            };
            link.onopen=opened;
            if(link.readyState==='open')opened();
            link.onmessage=({data})=>{
              if(cancelled || typeof data!=='string')return;
              if(reactions.includes(data)){flash(data);return;}
              if(!/^look:[0-6]$/.test(data))return;
              setTheirs(Number(data.slice(5)));
            };
            link.onclose=()=>{if(!cancelled){setShared(false);setTheirs(0);}};
          };
          peer.ondatachannel=e=>bind(e.channel);
          if(isCaller){
            try{bind(peer.createDataChannel('chatter-looks'));}catch{ /* Preview only. */ }
          }
        }

        setPeerReady(true);
        const remote = new MediaStream();
        remoteStreamRef.current = remote;
        if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remote;
        if (remoteAudioRef.current) remoteAudioRef.current.srcObject = remote;

        stream.getTracks().forEach((track) => peer.addTrack(track, stream));
        peer.ontrack = (event) => {
          // Some browsers (notably mobile WebViews) omit event.streams.
          // Add the received track directly so remote media still renders.
          const incomingTracks = event.streams[0]?.getTracks() ?? [event.track];
          incomingTracks.forEach((track) => {
            if (!remote.getTracks().some((existing) => existing.id === track.id)) {
              remote.addTrack(track);
            }
          });
          if (remoteVideoRef.current) {
            remoteVideoRef.current.srcObject = remote;
            void remoteVideoRef.current.play().catch(() => {
              if (!cancelled) setBlockedPlayback(true);
            });
          }
          if (remoteAudioRef.current) {
            remoteAudioRef.current.srcObject = remote;
            void remoteAudioRef.current.play().catch(() => {
              if (!cancelled) setBlockedPlayback(true);
            });
          }
        };
        peer.onicecandidate = (event) => {
          if (event.candidate) {
            sendRef.current({
              callId: call.callId,
              conversationId: call.conversationId,
              targetUserId: call.peerId,
              kind: 'candidate',
              candidate: event.candidate.toJSON(),
            });
          }
        };
        let retries=0;
        let established=false,reportedFailure=false;
        const failed = () => {
          if (cancelled || connected()) return;
          if(!reportedFailure) reportHealth('failed');
          reportedFailure=true;
          setConnectionState('Connection failed');
          setNetworkError(!peer.remoteDescription
            ? 'No call response. Keep Chatter open on both phones and call again.'
            : !hasRelay
              ? 'The call relay is unavailable and the direct connection failed. Try the same Wi-Fi or call again later.'
              : 'Could not connect these networks. Try switching one phone to mobile data and call again.');
        };
        const offerCall = async (restart = false) => {
          const offer = await peer.createOffer({ iceRestart: restart });
          if (cancelled) return;
          await peer.setLocalDescription(offer);
          sendRef.current({
            callId: call.callId,
            conversationId: call.conversationId,
            targetUserId: call.peerId,
            kind: 'description',
            description: peer.localDescription?.toJSON(),
          });
        };
        const connected = () =>
          !['failed','disconnected','closed'].includes(peer.connectionState) &&
          !['failed','disconnected','closed'].includes(peer.iceConnectionState) &&
          (peer.connectionState==='connected'||['connected','completed'].includes(peer.iceConnectionState));
        const check = () => {
          if (cancelled) return;
          if (connected()) {
            window.clearTimeout(timer);
            timer = undefined;
            if(!established) reportHealth('connected');
            else if(retries || reportedFailure) reportHealth('recovered');
            reportedFailure=false;
            retries=0;
            established=true;
            setNetworkError('');
            setConnectionState('Connected');
            return;
          }
          if (timer !== undefined) return;
          const interrupted = ['failed','disconnected'].includes(peer.iceConnectionState) ||
            ['failed','disconnected'].includes(peer.connectionState);
          setConnectionState(interrupted||established ? 'Reconnecting…' : hasRelay ? 'Connecting…' : 'Trying direct call…');
          const recover=async()=>{
            if(cancelled||connected())return;
            if(!isCaller||retries>=3){failed();timer=undefined;return;}
            retries++;
            setConnectionState('Reconnecting…');
            try{
              if(peer.signalingState==='have-local-offer'&&peer.localDescription){
                // The other device may have missed our offer during a socket reconnect.
                sendRef.current({callId:call.callId,conversationId:call.conversationId,
                  targetUserId:call.peerId,kind:'description',description:peer.localDescription.toJSON()});
              }else if(peer.signalingState==='stable'){
                if(!hasRelay||retries===2){
                  const fresh=await loadRelays();
                  if(cancelled||connected())return;
                  if(fresh.some(s=>[s.urls].flat().some(u=>/^turns?:/i.test(u)))){
                    peer.setConfiguration({...peer.getConfiguration(),iceServers:fresh});
                    hasRelay=true;
                  }
                }
                if(!cancelled&&!connected())await offerCall(true);
              }
            }catch{
              if(!cancelled&&!connected())setConnectionState('Reconnecting…');
            }
            if(!cancelled&&!connected())timer=window.setTimeout(recover,12000);
          };
          timer=window.setTimeout(recover,isCaller?(interrupted||established?3000:15000):57000);
        };
        peer.onconnectionstatechange = check;
        peer.oniceconnectionstatechange = check;
        check();
        if (isCaller) await offerCall();
      } catch (error) {
        window.clearTimeout(captureTimer);
        if (cancelled || expired) return;
        setConnectionState('Call setup failed');
        if (!localStreamRef.current) {setCaptureFailed(true); reportHealth('media');}
        setMediaError(error instanceof Error ? error.message : 'Could not start the call.');
      }
    };

    void connect();
    return () => {
      cancelled = true;
      window.clearTimeout(captureTimer);
      window.clearTimeout(timer);
      channel.current?.close();
      channel.current=null;
      peerRef.current?.close();
      peerRef.current = null;
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
      remoteStreamRef.current = null;
    };
  }, [attempt, call.callId, call.media, call.peerId, call.status, isCaller]);

  useEffect(() => {
    if (!peerRef.current) return;
    const incomingSignals = signals.filter((item) =>
      item.callId === call.callId &&
      item.fromUserId === call.peerId &&
      item.sequence > handledSignalRef.current
    );
    if (incomingSignals.length === 0) return;
    handledSignalRef.current = incomingSignals[incomingSignals.length - 1].sequence;

    const peer = peerRef.current;
    const applySignals = async () => {
      if (peer !== peerRef.current) return;
      try {
        for (const incoming of incomingSignals) {
          if(peer!==peerRef.current||peer.signalingState==='closed')return;
          if (incoming.kind === 'description' && incoming.description) {
            const type=incoming.description.type;
            if(type==='answer'&&(!isCaller||peer.signalingState!=='have-local-offer'))continue;
            if(type==='offer'&&isCaller)continue;
            if(type==='offer'&&peer.signalingState==='stable'&&peer.localDescription?.type==='answer'&&
               peer.remoteDescription?.sdp===incoming.description.sdp){
              sendRef.current({callId:call.callId,conversationId:call.conversationId,
                targetUserId:call.peerId,kind:'description',description:peer.localDescription.toJSON()});
              continue;
            }
            await peer.setRemoteDescription(incoming.description);
            if(peer!==peerRef.current)return;
            if (incoming.description.type === 'offer') {
              const answer = await peer.createAnswer();
              await peer.setLocalDescription(answer);
              sendRef.current({
                callId: call.callId,
                conversationId: call.conversationId,
                targetUserId: call.peerId,
                kind: 'description',
                description: peer.localDescription?.toJSON(),
              });
            }
            for (const candidate of pendingCandidatesRef.current.splice(0)) {
              await peer.addIceCandidate(candidate).catch(() => undefined);
            }
          } else if (incoming.kind === 'candidate' && incoming.candidate) {
            if (peer.remoteDescription) {
              await peer.addIceCandidate(incoming.candidate).catch(() => undefined);
            } else {
              pendingCandidatesRef.current.push(incoming.candidate);
            }
          }
        }
      } catch (error) {
        if(peer===peerRef.current&&peer.connectionState!=='connected')
          setNetworkError('Call connection interrupted. Waiting for both phones to reconnect.');
      }
    };
    signalQueue.current = signalQueue.current.then(applySignals);
  }, [signals, peerReady, call.callId, call.conversationId, call.peerId,isCaller]);

  useEffect(() => {
    handledSignalRef.current = 0;
    pendingCandidatesRef.current = [];
    setPeerReady(false);
    setMediaError('');
    setIsMuted(false);
    setIsCameraOff(false);
  }, [call.callId]);

  useEffect(() => {
    // Acceptance changes the call presentation immediately. Media negotiation
    // continues independently and the connecting state remains visible.
    if (call.media === 'video' && call.status === 'accepted') {
      setIsFullScreen(true);
      setIsMinimized(false);
    }
  }, [call.callId, call.media, call.status]);

  useEffect(() => {
    setIsFullScreen(false);
    setIsMinimized(false);
  }, [call.callId]);

  const toggleMute = () => {
    const next = !isMuted;
    localStreamRef.current?.getAudioTracks().forEach((track) => { track.enabled = !next; });
    setIsMuted(next);
  };

  const toggleCamera = () => {
    const next = !isCameraOff;
    localStreamRef.current?.getVideoTracks().forEach((track) => { track.enabled = !next; });
    setIsCameraOff(next);
  };

  const switchCamera = async () => {
    const currentTrack = localStreamRef.current?.getVideoTracks()[0];
    if (!currentTrack || isSwitchingCamera) return;
    const nextFacingMode = side === 'environment' ? 'user' : 'environment';
    setIsSwitchingCamera(true);
    try {
      const replacement = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: nextFacingMode } },
      });
      const nextTrack = replacement.getVideoTracks()[0];
      const sender = peerRef.current?.getSenders().find((item) => item.track?.kind === 'video');
      if (!nextTrack || !sender) {
        replacement.getTracks().forEach((track) => track.stop());
        return;
      }
      await sender.replaceTrack(nextTrack);
      const stream = localStreamRef.current;
      if (stream) {
        stream.removeTrack(currentTrack);
        stream.addTrack(nextTrack);
      }
      setSide(cameraSide(nextTrack, nextFacingMode));
      currentTrack.stop();
      replacement.getAudioTracks().forEach((track) => track.stop());
      if (localVideoRef.current && stream) localVideoRef.current.srcObject = stream;
    } catch (error) {
      setMediaError(error instanceof Error ? error.message : 'Could not switch cameras on this device.');
    } finally {
      setIsSwitchingCamera(false);
    }
  };

  return (
    <div ref={tile} {...handlers} className={isMinimized
      ? 'fixed z-[150] w-[min(43vw,200px,58dvh)] cursor-grab touch-none select-none overflow-hidden rounded-3xl border border-white/20 bg-zinc-950 text-white shadow-2xl active:cursor-grabbing'
      : isFullScreen
        ? 'fixed inset-0 z-[100] flex flex-col bg-black text-white'
        : 'fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-3 sm:p-6'
    }>
      <section className={isMinimized
        ? 'flex w-full flex-col'
        : isFullScreen
          ? 'flex h-full w-full flex-col overflow-hidden bg-black'
          : 'w-full max-w-3xl overflow-hidden rounded-3xl border border-white/10 bg-[#17191f] text-white shadow-2xl'
      }>
        <header
          className={isMinimized ? 'hidden' : `flex w-full min-w-0 items-center justify-between gap-2 border-b border-white/10 bg-[#17191f]/95 px-3 py-2 text-white backdrop-blur-md sm:px-5 ${isFullScreen ? '' : ''}`}
          style={isFullScreen ? {
            paddingTop: 'calc(env(safe-area-inset-top, 0px) + 0.75rem)',
            paddingLeft: 'max(0.75rem, env(safe-area-inset-left, 0px))',
            paddingRight: 'max(0.75rem, env(safe-area-inset-right, 0px))',
          } : undefined}
        >
          <div className="min-w-0 flex-1 pr-1">
            <h2 className="truncate text-sm font-semibold leading-5 sm:text-base">{call.media === 'video' ? 'Video call' : 'Voice call'} · {peerName}</h2>
            <p className="truncate text-xs leading-4 text-white/65" aria-live="polite">{call.status === 'incoming' ? 'Incoming call' : call.status === 'calling' ? 'Calling…' : connectionState}</p>
          </div>
          <div className="flex shrink-0 items-center justify-end gap-1.5 sm:gap-2">
            {call.media === 'video' && call.status === 'accepted' && (
              <>
                <button type="button" aria-label="Minimize video call" title="Minimize"
                  onClick={()=>{setFilters(false);setIsMinimized(true);setIsFullScreen(false);}}
                  className="grid size-11 place-items-center rounded-full bg-white/10"><Minimize2 size={19}/></button>
              </>
            )}
            <button type="button" onClick={() => call.status === 'incoming' ? onDecline() : call.status === 'calling' || call.status === 'accepted' ? onEnd() : onClose()} aria-label="Close call window" className="inline-flex size-11 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-red-500/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"><X size={18}/></button>
          </div>
        </header>

        {call.media === 'video' && (
          <div className={isMinimized
            ? 'relative aspect-[3/4] w-full bg-zinc-900'
            : isFullScreen
              ? 'relative min-h-0 flex-1 bg-black'
              : 'relative aspect-video bg-black'
          }>
            <video ref={remoteVideoRef} autoPlay playsInline style={{filter:looks[theirs][1]}}
              className={isMinimized?'pointer-events-none size-full object-cover':'size-full object-contain'} />
            {reaction && <span key={reaction.id} role="status" aria-label={'Reaction '+reaction.emoji}
              ref={node=>{if(node&&!matchMedia('(prefers-reduced-motion: reduce)').matches)node.animate?.([
                {transform:'translate(0, 45%) scale(.4)',opacity:0},
                {transform:'translate(0, -10%) scale(1.15)',opacity:1,offset:.24},
                {transform:'translate(0, -70%) scale(1)',opacity:1,offset:.75},
                {transform:'translate(0, -130%) scale(.8)',opacity:0}
              ],{duration:1650,fill:'forwards'});}}
              className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 text-5xl drop-shadow-lg">{reaction.emoji}</span>}
            {isMinimized && <>
              <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/75 to-transparent px-3 pt-2 pb-5">
                <div className="mx-auto mb-2 h-1 w-8 rounded-full bg-white/70"/>
                <p className="truncate text-xs font-bold">{peerName}</p>
                {connectionState!=='Connected'&&<p className="truncate text-[10px]">{connectionState}</p>}
              </div>
              <div className="absolute inset-x-0 bottom-0 flex items-center justify-evenly bg-gradient-to-t from-black/90 to-transparent pb-1 pt-4">
                <button type="button" aria-label="Expand call" onClick={expand} className="grid size-10 place-items-center rounded-full bg-black/50"><Maximize2 size={17}/></button>
                <button type="button" aria-label={isMuted?'Unmute':'Mute'} onClick={toggleMute} className="grid size-10 place-items-center rounded-full bg-black/50">{isMuted?<MicOff size={17}/>:<Mic size={17}/>}</button>
                <button type="button" aria-label="End call" onClick={onEnd} className="grid size-10 place-items-center rounded-full bg-red-600"><PhoneOff size={17}/></button>
              </div>
            </>}
            <div className={isMinimized?'hidden':'absolute bottom-3 right-3 w-1/4 max-w-40'}>
              <video ref={localVideoRef} autoPlay muted playsInline
                style={{filter:looks[look][1],transform: mirror[side] ? 'scaleX(-1)' : 'none'}}
                className="block w-full rounded-xl border border-white/30 bg-black object-cover shadow-lg" />
              {call.status === 'accepted' && !isMinimized && !isCameraOff && (
                <button type="button" aria-label="Mirror my preview" aria-pressed={mirror[side]}
                  disabled={isSwitchingCamera}
                  onClick={() => setMirror(prev => ({...prev, [side]: !prev[side]}))}
                  className="absolute inset-x-0 bottom-0 flex min-h-11 items-end justify-center pb-1.5 text-white">
                  <span className="whitespace-nowrap rounded-full bg-black/70 px-2 py-1 text-[10px] font-semibold">
                    Mirror {mirror[side] ? 'on' : 'off'}
                  </span>
                </button>
              )}
            </div>
            {call.status !== 'accepted' && <div className="absolute inset-0 flex items-center justify-center text-sm text-white/75">{call.status === 'incoming' ? 'Incoming video call' : 'Waiting for answer…'}</div>}
          </div>
        )}
        {call.media === 'audio' && (
          <div className="flex min-h-44 flex-col items-center justify-center bg-gradient-to-b from-[#26354b] to-[#17191f]">
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#0084FF] text-2xl font-bold">{peerName.slice(0, 1).toUpperCase()}</div>
            <p className="mt-3 text-sm text-white/75">{call.status === 'incoming' ? 'Incoming voice call' : call.status === 'calling' ? 'Ringing…' : connectionState}</p>
          </div>
        )}
        {call.media === 'audio' && <audio ref={remoteAudioRef} autoPlay />}

        {!isMinimized && callError && <p role="alert" className="mx-4 mt-3 rounded-xl bg-red-500/15 p-3 text-sm text-red-200 sm:mx-6">{callError}</p>}
        {!isMinimized && call.status === 'accepted' && captureFailed && (
          <button type="button" className="mx-auto rounded-xl bg-white px-5 py-3 font-semibold text-black"
            onClick={() => setAttempt(n => n + 1)}>Retry {call.media === 'video' ? 'camera and microphone' : 'microphone'}</button>
        )}
        {!isMinimized && blockedPlayback && call.status === 'accepted' && (
          <button type="button" className="mx-auto rounded-xl bg-white px-5 py-3 font-semibold text-black"
            onClick={() => {
              setBlockedPlayback(false);
              for (const el of [localVideoRef.current, remoteVideoRef.current, remoteAudioRef.current]) {
                if (el?.srcObject) void el.play().catch(() => setBlockedPlayback(true));
              }
            }}>Resume media</button>
        )}
        {!isMinimized && networkError && <p role="alert" className="mx-4 mt-3 rounded-xl bg-amber-500/15 p-3 text-sm text-amber-100">{networkError}</p>}
        {!isMinimized && mediaError && <p role="alert" className="mx-4 mt-3 rounded-xl bg-red-500/15 p-3 text-sm text-red-200 sm:mx-6">{mediaError}</p>}

        {!isMinimized && call.status==='accepted' && call.media==='video' && filters && (
          <div className="max-h-[33dvh] shrink-0 overflow-y-auto bg-zinc-950 px-3 pt-2">
            <div className="flex items-center justify-between gap-2 text-xs text-white/75">
              <span>{shared?'Both of you see your filter':'Filter preview · waiting for the other app'}</span>
              <button type="button" onClick={()=>setFilters(false)} className="px-2 py-1 font-bold text-teal-300">Done</button>
            </div>
            {shared && <div className="mx-auto flex max-w-lg justify-around">
              {reactions.map(emoji=><button key={emoji} type="button" className="size-10 text-2xl" aria-label={'Send '+emoji}
                onClick={()=>{
                  if(channel.current?.readyState!=='open')return;
                  try{channel.current.send(emoji);flash(emoji);}catch{setShared(false);}
                }}>{emoji}</button>)}
            </div>}
            <div className="mx-auto flex max-w-lg gap-1 overflow-x-auto py-1">
              {looks.map(([name,,color],index)=><button key={name} type="button" aria-pressed={index===look} onClick={()=>selectLook(index)}
                className="flex min-w-14 flex-1 flex-col items-center gap-1 py-1 text-[11px] font-medium">
                <span style={{background:'linear-gradient(140deg,#fff5d7,'+color+' 48%,#483477)',filter:looks[index][1]}}
                  className={'size-9 rounded-full '+(look===index?'ring-2 ring-white ring-offset-2 ring-offset-black':'')}/>
                {name}
              </button>)}
            </div>
          </div>
        )}
        <footer className={isMinimized?'hidden':'flex shrink-0 flex-wrap items-center justify-center gap-2 px-2 py-3 sm:gap-4'}
          style={isFullScreen?{paddingBottom:'max(12px,env(safe-area-inset-bottom,0px))'}:undefined}>
          {call.status === 'incoming' ? (
            <>
              <button type="button" onClick={onAccept} className="rounded-full bg-green-600 px-6 py-3 text-sm font-semibold hover:bg-green-500">Accept</button>
              <button type="button" onClick={onDecline} className="rounded-full bg-red-600 px-6 py-3 text-sm font-semibold hover:bg-red-500">Decline</button>
            </>
          ) : call.status === 'calling' ? (
            <button type="button" onClick={onEnd} className="rounded-full bg-red-600 px-6 py-3 text-sm font-semibold hover:bg-red-500">Cancel call</button>
          ) : call.status === 'accepted' ? (
            <>
              <button type="button" aria-label={isMuted?'Unmute':'Mute'} onClick={toggleMute} className="grid size-12 place-items-center rounded-full bg-white/15 aria-pressed:bg-teal-700" aria-pressed={isMuted}>{isMuted?<MicOff size={21}/>:<Mic size={21}/>}</button>
              {call.media==='video' && <>
                <button type="button" aria-label={isCameraOff?'Camera on':'Camera off'} onClick={toggleCamera} disabled={isSwitchingCamera} className="grid size-12 place-items-center rounded-full bg-white/15">{isCameraOff?<VideoOff size={21}/>:<Video size={21}/>}</button>
                <button type="button" aria-label="Switch camera" onClick={()=>void switchCamera()} disabled={isCameraOff||isSwitchingCamera} className="grid size-12 place-items-center rounded-full bg-white/15 disabled:opacity-40"><SwitchCamera size={21}/></button>
                <button type="button" aria-label="Video filters" title="Filters" aria-expanded={filters} onClick={()=>setFilters(v=>!v)}
                  className={'grid size-12 place-items-center rounded-full '+(filters||look?'bg-teal-600':'bg-white/15')}><Sparkles size={21}/></button>
              </>}
              <button type="button" aria-label="End call" onClick={onEnd} className="grid size-12 place-items-center rounded-full bg-red-600"><PhoneOff size={21}/></button>
            </>
          ) : (
            <button type="button" onClick={onClose} className="rounded-full bg-white/10 px-6 py-3 text-sm font-semibold hover:bg-white/20">Close</button>
          )}
        </footer>
      </section>
    </div>
  );
}
