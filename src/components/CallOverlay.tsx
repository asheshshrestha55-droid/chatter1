import { useEffect, useRef, useState } from 'react';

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
          setCaptureFailed(true);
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
              headers: {Authorization: 'Bearer '+authToken},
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
        let retried = false;
        const failed = () => {
          if (cancelled || connected()) return;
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
        const connected = () => peer.connectionState === 'connected' ||
          (peer.connectionState !== 'failed' && ['connected','completed'].includes(peer.iceConnectionState));
        const check = () => {
          if (cancelled) return;
          if (connected()) {
            window.clearTimeout(timer);
            timer = undefined;
            retried = false;
            setNetworkError('');
            setConnectionState('Connected');
            return;
          }
          if (timer !== undefined) return;
          const interrupted = ['failed','disconnected'].includes(peer.iceConnectionState) ||
            ['failed','disconnected'].includes(peer.connectionState);
          setConnectionState(interrupted ? 'Reconnecting…' : hasRelay ? 'Connecting…' : 'Trying direct call…');
          timer = window.setTimeout(async () => {
            if (cancelled || connected()) return;
            if (isCaller && !retried && peer.signalingState === 'stable') {
              retried = true;
              setConnectionState('Reconnecting…');
              timer = window.setTimeout(failed, 16000);
              try {
                if (!hasRelay) {
                  const fresh = await loadRelays();
                  if (cancelled || connected()) return;
                  if (fresh.some(s => [s.urls].flat().some(u => /^turns?:/i.test(u)))) {
                    peer.setConfiguration({...peer.getConfiguration(),iceServers:fresh});
                    hasRelay = true;
                  }
                }
                await offerCall(true);
              } catch { failed(); }
            } else failed();
          }, isCaller ? (interrupted ? 3500 : 15000) : 32000);
        };
        peer.onconnectionstatechange = check;
        peer.oniceconnectionstatechange = check;
        check();
        if (isCaller) await offerCall();
      } catch (error) {
        window.clearTimeout(captureTimer);
        if (cancelled || expired) return;
        setConnectionState('Call setup failed');
        if (!localStreamRef.current) setCaptureFailed(true);
        setMediaError(error instanceof Error ? error.message : 'Could not start the call.');
      }
    };

    void connect();
    return () => {
      cancelled = true;
      window.clearTimeout(captureTimer);
      window.clearTimeout(timer);
      peerRef.current?.close();
      peerRef.current = null;
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
      remoteStreamRef.current = null;
    };
  }, [attempt, authToken, call.callId, call.media, call.peerId, call.status, isCaller]);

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
          if (incoming.kind === 'description' && incoming.description) {
            await peer.setRemoteDescription(incoming.description);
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
        setMediaError(error instanceof Error ? error.message : 'Could not negotiate the call connection.');
      }
    };
    signalQueue.current = signalQueue.current.then(applySignals);
  }, [signals, peerReady, call.callId, call.conversationId, call.peerId]);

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
    <div className={isMinimized
      ? 'fixed bottom-4 right-4 z-[100] w-[min(88vw,320px)] overflow-hidden rounded-2xl border border-white/20 bg-[#17191f] text-white shadow-2xl'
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
          className={`flex w-full min-w-0 items-center justify-between gap-3 border-b border-white/10 bg-[#17191f]/95 px-3 py-3 text-white backdrop-blur-md sm:px-5 ${isFullScreen ? '' : ''}`}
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
                {isMinimized ? (
                  <button type="button" onClick={() => { setIsMinimized(false); setIsFullScreen(true); }} className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">Open</button>
                ) : (
                  <>
                    {isFullScreen && <button type="button" onClick={() => setIsFullScreen(false)} className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">Back</button>}
                    <button type="button" onClick={() => { setIsMinimized(true); setIsFullScreen(false); }} aria-label="Minimize video call" className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">Minimize</button>
                  </>
                )}
              </>
            )}
            <button type="button" onClick={() => call.status === 'incoming' ? onDecline() : call.status === 'calling' || call.status === 'accepted' ? onEnd() : onClose()} aria-label="Close call window" className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl bg-white/10 px-3 text-xs font-semibold text-white/80 hover:bg-red-500/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">{isMinimized ? 'End' : 'Close'}</button>
          </div>
        </header>

        {call.media === 'video' && (
          <div className={isMinimized
            ? 'relative aspect-video w-full bg-black'
            : isFullScreen
              ? 'relative min-h-0 flex-1 bg-black'
              : 'relative aspect-video bg-black'
          }>
            <video ref={remoteVideoRef} autoPlay playsInline className="h-full w-full object-contain" />
            <div className={`absolute bottom-3 right-3 w-1/4 ${isMinimized ? 'max-w-20' : 'max-w-40'}`}>
              <video ref={localVideoRef} autoPlay muted playsInline
                style={{transform: mirror[side] ? 'scaleX(-1)' : 'none'}}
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

        <footer className={`flex flex-wrap items-center justify-center gap-3 px-4 ${isMinimized ? 'py-2' : 'py-5'} ${isFullScreen ? 'pb-safe' : ''}`}>
          {call.status === 'incoming' ? (
            <>
              <button type="button" onClick={onAccept} className="rounded-full bg-green-600 px-6 py-3 text-sm font-semibold hover:bg-green-500">Accept</button>
              <button type="button" onClick={onDecline} className="rounded-full bg-red-600 px-6 py-3 text-sm font-semibold hover:bg-red-500">Decline</button>
            </>
          ) : call.status === 'calling' ? (
            <button type="button" onClick={onEnd} className="rounded-full bg-red-600 px-6 py-3 text-sm font-semibold hover:bg-red-500">Cancel call</button>
          ) : call.status === 'accepted' ? (
            <>
              <button type="button" onClick={toggleMute} className="rounded-full bg-white/10 px-4 py-2 text-xs font-semibold hover:bg-white/20">{isMuted ? 'Unmute' : 'Mute'}</button>
              {call.media === 'video' && (
                <>
                  <button type="button" onClick={toggleCamera} className="rounded-full bg-white/10 px-4 py-2 text-xs font-semibold hover:bg-white/20">{isCameraOff ? 'Camera on' : 'Camera off'}</button>
                  <button type="button" onClick={() => void switchCamera()} disabled={isCameraOff || isSwitchingCamera} className="rounded-full bg-white/10 px-4 py-2 text-xs font-semibold hover:bg-white/20 disabled:opacity-40">{isSwitchingCamera ? 'Switching…' : 'Switch camera'}</button>
                </>
              )}
              <button type="button" onClick={onEnd} className="rounded-full bg-red-600 px-5 py-2 text-xs font-semibold hover:bg-red-500">End call</button>
            </>
          ) : (
            <button type="button" onClick={onClose} className="rounded-full bg-white/10 px-6 py-3 text-sm font-semibold hover:bg-white/20">Close</button>
          )}
        </footer>
      </section>
    </div>
  );
}
