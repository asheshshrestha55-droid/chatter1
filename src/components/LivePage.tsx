import { useEffect, useRef, useState } from 'react';
import { Radio, Users, Video, X } from 'lucide-react';
import type { LiveComment, LiveRoom, UserProfile, WsClientEvent, WsServerEvent } from '../shared/types';

interface LivePageProps {
  currentUser: UserProfile;
  events: WsServerEvent[];
  sendEvent: (event: WsClientEvent) => boolean;
  onClose: () => void;
}

export function LivePage({ currentUser, events, sendEvent, onClose }: LivePageProps) {
  const [title, setTitle] = useState('');
  const [activeRoom, setActiveRoom] = useState<LiveRoom | null>(null);
  const [isHost, setIsHost] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [comments, setComments] = useState<LiveComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [error, setError] = useState('');
  const [joinRequests, setJoinRequests] = useState<Array<{ id: string; name: string; avatarUrl?: string }>>([]);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const lastEventIndex = useRef(events.length > 0 && events[events.length - 1].type === 'live:joined' ? events.length - 1 : events.length);
  const activeRoomRef = useRef<LiveRoom | null>(null);
  const isHostRef = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    sendEvent({ type: 'live:list' });
  }, [sendEvent]);

  useEffect(() => {
    activeRoomRef.current = activeRoom;
    isHostRef.current = isHost;
  }, [activeRoom, isHost]);

  useEffect(() => {
    if (localVideoRef.current && localStream) localVideoRef.current.srcObject = localStream;
  }, [localStream, activeRoom, isHost]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) remoteVideoRef.current.srcObject = remoteStream;
  }, [remoteStream, activeRoom]);

  const closePeers = () => {
    for (const peer of peersRef.current.values()) peer.close();
    peersRef.current.clear();
  };

  const leaveLive = () => {
    const room = activeRoomRef.current;
    if (room) sendEvent({ type: 'live:leave', payload: { roomId: room.id } });
    closePeers();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setLocalStream(null);
    setRemoteStream(null);
    setActiveRoom(null);
    activeRoomRef.current = null;
    setIsHost(false);
    isHostRef.current = false;
    setComments([]);
    setJoinRequests([]);
    onClose();
  };

  useEffect(() => () => {
    closePeers();
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const makePeer = (targetUserId: string, roomId: string, stream?: MediaStream) => {
    const existing = peersRef.current.get(targetUserId);
    if (existing) return existing;
    const peer = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    peersRef.current.set(targetUserId, peer);
    if (stream) stream.getTracks().forEach((track) => peer.addTrack(track, stream));
    else {
      peer.addTransceiver('video', { direction: 'recvonly' });
      peer.addTransceiver('audio', { direction: 'recvonly' });
    }
    peer.ontrack = (event) => {
      const incoming = event.streams[0];
      if (incoming) setRemoteStream(incoming);
    };
    peer.onicecandidate = (event) => {
      if (event.candidate) sendEvent({ type: 'live:signal', payload: { roomId, targetUserId, candidate: event.candidate.toJSON() } });
    };
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === 'failed' || peer.connectionState === 'closed') {
        peersRef.current.delete(targetUserId);
      }
    };
    return peer;
  };

  const startLive = async () => {
    setError('');
    if (!title.trim()) {
      setError('Please add a title for your live video.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera access is not available. Open Chatter using HTTPS in a supported browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      setLocalStream(stream);
      setIsHost(true);
      isHostRef.current = true;
      if (!sendEvent({ type: 'live:start', payload: { title: title.trim() } })) {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setLocalStream(null);
        setIsHost(false);
        setError('Chatter is reconnecting. Please try again in a moment.');
      }
    } catch {
      setError('Camera or microphone permission was denied, or no working device was found.');
    }
  };





  useEffect(() => {
    const fresh = events.slice(lastEventIndex.current);
    lastEventIndex.current = events.length;
    for (const event of fresh) {
      if (event.type === 'live:request-received' && activeRoomRef.current?.id === event.payload.roomId && isHostRef.current) {
        setJoinRequests((prev) => prev.some((item) => item.id === event.payload.user.id) ? prev : [...prev, event.payload.user]);
      } else if (event.type === 'live:error') {
        setError(event.payload.message);
      } else if (event.type === 'live:joined') {
        const room = event.payload.room;
        setActiveRoom(room);
        activeRoomRef.current = room;
        setIsHost(false);
        isHostRef.current = false;
        const peer = makePeer(room.hostId, room.id);
        void peer.createOffer().then((offer) => peer.setLocalDescription(offer)).then(() => {
          if (peer.localDescription) sendEvent({ type: 'live:signal', payload: { roomId: room.id, targetUserId: room.hostId, description: peer.localDescription.toJSON() } });
        }).catch(() => setError('Could not connect to the live video. Please try again.'));
      } else if (event.type === 'live:signal') {
        const room = activeRoomRef.current;
        if (!room || room.id !== event.payload.roomId) continue;
        const peer = peersRef.current.get(event.payload.fromUserId) ??
          makePeer(event.payload.fromUserId, room.id, isHostRef.current ? streamRef.current ?? undefined : undefined);
        if (event.payload.description) {
          void peer.setRemoteDescription(event.payload.description).then(async () => {
            if (event.payload.description?.type === 'offer' && isHostRef.current) {
              const answer = await peer.createAnswer();
              await peer.setLocalDescription(answer);
              if (peer.localDescription) sendEvent({ type: 'live:signal', payload: { roomId: room.id, targetUserId: event.payload.fromUserId, description: peer.localDescription.toJSON() } });
            }
          }).catch(() => setError('The live connection could not be established.'));
        }
        if (event.payload.candidate) {
          void peer.addIceCandidate(event.payload.candidate).catch(() => undefined);
        }
      } else if (event.type === 'live:comment' && activeRoomRef.current?.id === event.payload.roomId) {
        setComments((prev) => [...prev, event.payload.comment].slice(-60));
      } else if (event.type === 'live:peer-left' && activeRoomRef.current?.id === event.payload.roomId) {
        peersRef.current.get(event.payload.userId)?.close();
        peersRef.current.delete(event.payload.userId);
        setRemoteStream(null);
      } else if (event.type === 'live:ended' && activeRoomRef.current?.id === event.payload.roomId) {
        closePeers();
        streamRef.current?.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setLocalStream(null);
        setRemoteStream(null);
        setActiveRoom(null);
        activeRoomRef.current = null;
        setIsHost(false);
        isHostRef.current = false;
        setComments([]);
        setError('The host has ended this live video.');
        onClose();
      } else if (event.type === 'live:started' && event.payload.room.hostId === currentUser.id && isHostRef.current) {
        setActiveRoom(event.payload.room);
        activeRoomRef.current = event.payload.room;
      }
    }
  }, [events, currentUser.id, sendEvent, onClose]);

  const decideJoinRequest = (userId: string, approve: boolean) => {
    if (!activeRoom) return;
    sendEvent({ type: approve ? 'live:approve' : 'live:deny', payload: { roomId: activeRoom.id, targetUserId: userId } });
    setJoinRequests((prev) => prev.filter((item) => item.id !== userId));
  };

  const sendComment = () => {
    const text = commentText.trim();
    if (!text || !activeRoom) return;
    sendEvent({ type: 'live:comment', payload: { roomId: activeRoom.id, text } });
    setCommentText('');
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-3 sm:p-6">
      <main className="max-h-full w-full max-w-5xl overflow-y-auto rounded-2xl bg-slate-50 p-4 shadow-2xl dark:bg-[#18191A] sm:p-6">
        <div className="mx-auto w-full">
          <header className="mb-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-500/15"><Radio className="h-6 w-6" /></div>
              <div><h1 className="text-xl font-bold text-slate-900 dark:text-white">Chatter Live</h1><p className="text-sm text-slate-500 dark:text-slate-400">Public live video from your News Feed.</p></div>
            </div>
            <button type="button" onClick={() => activeRoom ? leaveLive() : onClose()} aria-label="Close live window" className="rounded-full p-2 text-slate-500 hover:bg-slate-200 dark:hover:bg-[#3A3B3C]"><X className="h-5 w-5" /></button>
          </header>

          {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">{error}</div>}

          {activeRoom ? (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-[#3A3B3C] dark:bg-[#242526]">
              <div className="flex items-center justify-between gap-3 border-b border-slate-200 p-4 dark:border-[#3A3B3C]">
                <div><div className="flex items-center gap-2 text-sm font-bold text-rose-600"><span className="h-2 w-2 animate-pulse rounded-full bg-rose-600" /> LIVE</div><h2 className="font-semibold text-slate-900 dark:text-white">{activeRoom.title}</h2></div>
                <div className="flex items-center gap-1 text-sm text-slate-500"><Users className="h-4 w-4" /> {activeRoom.viewerIds.length} watching</div>
              </div>
              {isHost && joinRequests.length > 0 && <div className="border-b border-slate-200 p-4 dark:border-[#3A3B3C]"><h3 className="mb-2 font-semibold text-slate-900 dark:text-white">Requests to join</h3><div className="space-y-2">{joinRequests.map((request) => <div key={request.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 dark:bg-[#18191A]"><span className="text-sm font-medium text-slate-800 dark:text-slate-100">{request.name}</span><div className="flex gap-2"><button onClick={() => decideJoinRequest(request.id, true)} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">Accept</button><button onClick={() => decideJoinRequest(request.id, false)} className="rounded-lg bg-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:bg-[#3A3B3C] dark:text-slate-100">Decline</button></div></div>)}</div></div>}
              <div className="grid gap-4 p-4 md:grid-cols-[minmax(0,1fr)_280px]">
                <div className="relative aspect-video overflow-hidden rounded-xl bg-black">
                  <video ref={isHost ? localVideoRef : remoteVideoRef} autoPlay playsInline muted={isHost} className="h-full w-full object-contain" />
                  {!isHost && !remoteStream && <div className="absolute inset-0 flex items-center justify-center text-sm text-white">Connecting to live video…</div>}
                  {isHost && <div className="absolute bottom-3 left-3 rounded-full bg-rose-600 px-3 py-1 text-xs font-bold text-white">YOU ARE LIVE</div>}
                </div>
                <div className="flex min-h-64 flex-col">
                  <h3 className="mb-2 font-semibold text-slate-900 dark:text-white">Live comments</h3>
                  <div className="flex-1 space-y-2 overflow-y-auto rounded-lg bg-slate-50 p-3 dark:bg-[#18191A]">
                    {comments.map((comment) => <p key={comment.id} className="text-sm text-slate-700 dark:text-slate-200"><strong>{comment.userName}: </strong>{comment.text}</p>)}
                    {!comments.length && <p className="text-sm text-slate-400">Be the first to say hello.</p>}
                  </div>
                  <div className="mt-2 flex gap-2">
                    <input value={commentText} maxLength={240} onChange={(e) => setCommentText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') sendComment(); }} placeholder="Write a comment…" className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-white" />
                    <button onClick={sendComment} className="rounded-lg bg-[#0084FF] px-3 text-sm font-semibold text-white">Send</button>
                  </div>
                </div>
              </div>
              <div className="flex justify-end border-t border-slate-200 p-4 dark:border-[#3A3B3C]"><button onClick={leaveLive} className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white"><X className="h-4 w-4" /> {isHost ? 'End live' : 'Leave live'}</button></div>
            </section>
          ) : (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-[#3A3B3C] dark:bg-[#242526]">
              <h2 className="mb-3 flex items-center gap-2 font-semibold text-slate-900 dark:text-white"><Video className="h-5 w-5 text-[#0084FF]" /> Start a public live video</h2>
              <div className="flex flex-col gap-3 sm:flex-row">
                <input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="What do you want to talk about?" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-white" />
                <button onClick={() => void startLive()} className="rounded-xl bg-rose-600 px-5 py-3 text-sm font-bold text-white hover:bg-rose-700">Go Live</button>
              </div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Your live stream will appear in the News Feed. Free test streams support up to 3 viewers.</p>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
