import {
  ChevronLeft,
  Flag,
  ImagePlus,
  Info,
  Palette,
  Phone,
  Video,
  Mic,
  Square,
  Pencil,
  Reply,
  Search,
  SendHorizontal,
  ShieldBan,
  Smile,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import {
  formatDividerTimestamp,
  getConversationDisplay,
  groupMessagesByCluster,
} from '../shared/chatLogic';
import type { Conversation, Message, UserProfile } from '../shared/types';
import { resolveMediaUrl, uploadImageFile } from '../utils/imageResize';
import { Avatar, GroupAvatar } from './Avatar';
import { RichMessageText } from './RichMessageText';

const QUICK_REACTIONS = ['❤️', '😂', '😮', '😢', '👍', '🔥'];
const COMPOSER_EMOJIS = ['😊', '😂', '❤️', '🙌', '🔥', '👍', '🎉', '☕', '✨', '👀'];

interface ChatThreadProps {
  conversation: Conversation | null;
  messages: Message[];
  usersById: Record<string, UserProfile>;
  onlineUserIds: Set<string>;
  typingUserIds: string[];
  currentUser: UserProfile;
  authToken: string;
  showInfoDrawer: boolean;
  onToggleInfoDrawer: () => void;
  onBackMobile: () => void;
  onOpenUserProfile: (user: UserProfile) => void;
  onSendMessage: (payload: {
    text: string;
    imageUrl?: string;
    imageCaption?: string;
    audioUrl?: string;
    replyToId?: string;
  }) => void;
  onEditMessage: (messageId: string, text: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onReportMessage: (message: Message) => void;
  onReactMessage: (messageId: string, emoji: string) => void;
  onTypingChange: (isTyping: boolean) => void;
  onOpenImageLightbox: (message: Message) => void;
  onStartCall: (media: 'audio' | 'video') => void;
}

export function ChatThread({
  conversation,
  messages,
  usersById,
  onlineUserIds,
  typingUserIds,
  currentUser,
  authToken,
  showInfoDrawer,
  onToggleInfoDrawer,
  onBackMobile,
  onOpenUserProfile,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onReportMessage,
  onReactMessage,
  onTypingChange,
  onOpenImageLightbox,
  onStartCall,
}: ChatThreadProps) {
  const [draft, setDraft] = useState('');
  const [wallpaperColor, setWallpaperColor] = useState('#ffffff');
  const [showWallpaperPicker, setShowWallpaperPicker] = useState(false);
  useEffect(() => {
    if (!conversation) return;
    const saved = localStorage.getItem('chatter:wallpaper:' + conversation.id);
    setWallpaperColor(saved || '#ffffff');
  }, [conversation?.id]);
  const changeWallpaper = (color: string) => {
    if (!conversation) return;
    setWallpaperColor(color);
    localStorage.setItem('chatter:wallpaper:' + conversation.id, color);
  };
  const [pendingImageUrl, setPendingImageUrl] = useState<string | null>(null);
  const [imageCaption, setImageCaption] = useState('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [isUploadingVoice, setIsUploadingVoice] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [replyToMessage, setReplyToMessage] = useState<Message | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [openReactionForId, setOpenReactionForId] = useState<string | null>(null);
  const [showChatSearch, setShowChatSearch] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState('');
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const voiceRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceStreamRef = useRef<MediaStream | null>(null);
  const messagesViewportRef = useRef<HTMLDivElement | null>(null);
  const wasAtBottomRef = useRef(true);
  const lastConversationIdRef = useRef<string | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const isTypingActiveRef = useRef(false);

  const groupedMessages = useMemo(() => {
    const q = chatSearchQuery.trim().toLowerCase();
    const filtered = q
      ? messages.filter(
          (m) =>
            m.text.toLowerCase().includes(q) ||
            (m.imageCaption ?? '').toLowerCase().includes(q)
        )
      : messages;
    return groupMessagesByCluster(filtered);
  }, [messages, chatSearchQuery]);

  const messageById = useMemo(() => {
    const map: Record<string, Message> = {};
    for (const m of messages) {
      map[m.id] = m;
    }
    return map;
  }, [messages]);

  // Release microphone if the chat changes or the component unmounts.
  useEffect(() => {
    return () => {
      const recorder = voiceRecorderRef.current;
      if (recorder?.state === 'recording') {
        recorder.onstop = null;
        recorder.stop();
      }
      voiceStreamRef.current?.getTracks().forEach((track) => track.stop());
      voiceRecorderRef.current = null;
    };
  }, [conversation?.id]);

  // Reset transient composer state when switching conversations
  useEffect(() => {
    setReplyToMessage(null);
    setShowEmojiPicker(false);
    setOpenReactionForId(null);
    setShowChatSearch(false);
    setChatSearchQuery('');
    setUploadError(null);
    setEditingMessageId(null);
    setEditDraft('');
  }, [conversation?.id]);

  // Follow new messages only while the reader is already at the bottom.
  // A conversation switch starts at the latest message; prepending older history
  // while the reader is scrolled up does not pull the viewport away.
  useEffect(() => {
    const viewport = messagesViewportRef.current;
    if (!viewport) return;

    const conversationChanged = lastConversationIdRef.current !== conversation?.id;
    if (conversationChanged) {
      lastConversationIdRef.current = conversation?.id ?? null;
      wasAtBottomRef.current = true;
    }
    if (!wasAtBottomRef.current) return;

    const scrollToLatest = () => {
      const current = messagesViewportRef.current;
      if (current && wasAtBottomRef.current) {
        current.scrollTop = current.scrollHeight;
      }
    };
    const frame = window.requestAnimationFrame(scrollToLatest);
    const visualViewport = window.visualViewport;
    visualViewport?.addEventListener('resize', scrollToLatest);
    window.addEventListener('resize', scrollToLatest);
    return () => {
      window.cancelAnimationFrame(frame);
      visualViewport?.removeEventListener('resize', scrollToLatest);
      window.removeEventListener('resize', scrollToLatest);
    };
  }, [conversation?.id, messages]);

  const stopTypingSignal = () => {
    if (typingTimeoutRef.current !== null) {
      window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    if (isTypingActiveRef.current) {
      isTypingActiveRef.current = false;
      onTypingChange(false);
    }
  };

  useEffect(() => {
    return () => {
      stopTypingSignal();
    };
  }, [conversation?.id]);

  const startVoiceRecording = async () => {
    setVoiceError(null);
    // If the browser has already blocked this site's microphone, it will not
    // show a new permission prompt until the user changes the site permission.
    try {
      const permission = await navigator.permissions.query({ name: 'microphone' as PermissionName });
      if (permission.state === 'denied') {
        setVoiceError(
          'Chatter cannot access your microphone yet. In Chrome, tap the site icon beside the address, open Permissions, set Microphone to Allow, then reload Chatter and try again.'
        );
        return;
      }
    } catch {
      // Continue to getUserMedia on browsers that do not expose microphone permission status.
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      const reason = !window.isSecureContext
        ? 'This page is not in a secure HTTPS context.'
        : !navigator.mediaDevices?.getUserMedia
          ? 'The browser does not expose the microphone API.'
          : 'MediaRecorder is not available.';
      const details = `Secure context: ${window.isSecureContext}; protocol: ${window.location.protocol}; microphone API: ${Boolean(navigator.mediaDevices?.getUserMedia)}; MediaRecorder: ${typeof MediaRecorder}.`;
      console.error('[Chatter voice diagnostic]', reason, details);
      setVoiceError(`Voice recording unavailable. ${reason} ${details}`);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceStreamRef.current = stream;
      const preferredType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, preferredType ? { mimeType: preferredType } : undefined);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (event) => { if (event.data.size > 0) chunks.push(event.data); };
      recorder.onerror = () => setVoiceError('Recording failed. Please try again.');
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: (recorder.mimeType || 'audio/webm').split(';')[0] });
        stream.getTracks().forEach((track) => track.stop());
        voiceStreamRef.current = null;
        if (blob.size === 0) return;
        if (blob.size > 8 * 1024 * 1024) {
          setVoiceError('Recording is too large. Please record a shorter message.');
          return;
        }
        setIsUploadingVoice(true);
        const reader = new FileReader();
        reader.onerror = () => { setVoiceError('Could not read the voice recording.'); setIsUploadingVoice(false); };
        reader.onload = async () => {
          try {
            const response = await fetch('/api/uploads/audio', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
              body: JSON.stringify({ dataUrl: reader.result }),
            });
            const payload = (await response.json()) as { url?: string; error?: string };
            if (!response.ok || !payload.url) throw new Error(payload.error ?? 'Voice upload failed.');
            onSendMessage({ text: '', audioUrl: payload.url, replyToId: replyToMessage?.id });
            setReplyToMessage(null);
          } catch (error) {
            setVoiceError(error instanceof Error ? error.message : 'Voice upload failed.');
          } finally {
            setIsUploadingVoice(false);
          }
        };
        reader.readAsDataURL(blob);
      };
      voiceRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingVoice(true);
    } catch (error) {
      const name = error instanceof DOMException ? error.name : error instanceof Error ? error.name : 'UnknownError';
      const detail = error instanceof Error ? error.message : String(error);
      let permissionState = 'unavailable';
      try {
        const permission = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        permissionState = permission.state;
      } catch {
        // Some browsers do not expose microphone permission status.
      }
      const environment = `secureContext=${window.isSecureContext}; protocol=${window.location.protocol}; mediaDevices=${Boolean(navigator.mediaDevices)}; getUserMedia=${Boolean(navigator.mediaDevices?.getUserMedia)}; permission=${permissionState}`;
      console.error('[Chatter voice diagnostic]', { name, detail, environment, error });
      const message =
        name === 'NotAllowedError' || name === 'PermissionDeniedError'
          ? 'Microphone access was blocked by the browser or site permission.'
          : name === 'NotFoundError' || name === 'DevicesNotFoundError'
            ? 'No microphone was found.'
            : name === 'NotReadableError' || name === 'TrackStartError'
              ? 'The microphone is busy or unavailable.'
              : name === 'SecurityError'
                ? 'The browser blocked microphone access for security reasons.'
                : name === 'OverconstrainedError'
                  ? 'The microphone does not support the requested audio settings.'
                  : `Microphone request failed: ${name}: ${detail}`;
      setVoiceError(
        name === 'NotAllowedError' || name === 'PermissionDeniedError'
          ? 'Chrome did not allow microphone access. Tap the site icon beside the address, open Permissions, set Microphone to Allow, reload Chatter, and try again.'
          : `Microphone problem: ${message} (${name}: ${detail})`
      );
      voiceStreamRef.current?.getTracks().forEach((track) => track.stop());
      voiceStreamRef.current = null;
    }
  };

  const stopVoiceRecording = () => {
    if (voiceRecorderRef.current?.state === 'recording') voiceRecorderRef.current.stop();
    voiceRecorderRef.current = null;
    setIsRecordingVoice(false);
  };

  const handleDraftChange = (value: string) => {
    setDraft(value);
    if (value.trim().length > 0) {
      if (!isTypingActiveRef.current) {
        isTypingActiveRef.current = true;
        onTypingChange(true);
      }
      if (typingTimeoutRef.current !== null) {
        window.clearTimeout(typingTimeoutRef.current);
      }
      typingTimeoutRef.current = window.setTimeout(() => {
        isTypingActiveRef.current = false;
        onTypingChange(false);
      }, 2200);
    } else {
      stopTypingSignal();
    }
  };

  const handleImageFile = async (file: File) => {
    setUploadError(null);
    setIsUploadingImage(true);
    try {
      const uploadedUrl = await uploadImageFile(file, 1600, authToken);
      setPendingImageUrl(uploadedUrl);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Unable to upload image.'
      );
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleFileInputChange = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    void handleImageFile(files[0]);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void handleImageFile(file);
          return;
        }
      }
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer?.files?.[0];
    if (file && file.type.startsWith('image/')) {
      void handleImageFile(file);
    }
  };

  // A short, soft confirmation tone for text messages. It is created only
  // after a user gesture, so browsers' audio autoplay protections are respected.
  const playSendSound = () => {
    try {
      const AudioContextConstructor = window.AudioContext;
      if (!AudioContextConstructor) return;
      const audioContext = new AudioContextConstructor();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const startAt = audioContext.currentTime;

      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(660, startAt);
      oscillator.frequency.exponentialRampToValueAtTime(880, startAt + 0.07);
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.035, startAt + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.13);

      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(startAt);
      oscillator.stop(startAt + 0.14);
      oscillator.onended = () => {
        void audioContext.close();
      };
      if (audioContext.state === 'suspended') {
        void audioContext.resume();
      }
    } catch {
      // Sending messages must continue normally if audio is unavailable.
    }
  };

  const submitMessage = () => {
    const trimmed = draft.trim();
    if (!trimmed && !pendingImageUrl) return;
    if (trimmed) playSendSound();
    onSendMessage({
      text: trimmed,
      imageUrl: pendingImageUrl ?? undefined,
      imageCaption: pendingImageUrl && imageCaption.trim() ? imageCaption.trim() : undefined,
      replyToId: replyToMessage?.id,
    });
    setDraft('');
    setPendingImageUrl(null);
    setImageCaption('');
    setReplyToMessage(null);
    setShowEmojiPicker(false);
    stopTypingSignal();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitMessage();
    }
  };

  if (!conversation) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center bg-[#F0F2F5]/50 p-8 text-center dark:bg-[#18191A]">
        <div className="max-w-sm">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#E7F3FF] text-[#0084FF] dark:bg-[#0084FF]/20 dark:text-[#4599FF]">
            <SendHorizontal className="h-7 w-7" />
          </div>
          <h2 className="font-display text-xl font-bold text-[#050505] dark:text-[#E4E6EB]">
            Select a conversation
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#65676B] dark:text-[#B0B3B8]">
            Choose a thread from the sidebar or start a new chat to exchange real-time messages and photos.
          </p>
        </div>
      </main>
    );
  }

  const display = getConversationDisplay(
    conversation,
    currentUser.id,
    usersById,
    onlineUserIds
  );

  const activeTypers = typingUserIds
    .filter((id) => id !== currentUser.id)
    .map((id) => usersById[id])
    .filter((u): u is UserProfile => Boolean(u));

  const groupParticipants = conversation.participantIds
    .filter((id) => id !== currentUser.id)
    .map((id) => usersById[id])
    .filter((u): u is UserProfile => Boolean(u));

  // Find latest message sent by current user that has been read by at least one other participant
  const lastReadOwnMessageId = (() => {
    for (let i = groupedMessages.length - 1; i >= 0; i -= 1) {
      const m = groupedMessages[i].message;
      if (
        m.senderId === currentUser.id &&
        m.readBy.some((id) => id !== currentUser.id)
      ) {
        return m.id;
      }
    }
    return null;
  })();

  const themeColor = conversation.themeColor || '#0084FF';

  const dmBlocked =
    conversation.type === 'direct' &&
    display.primaryUser &&
    ((currentUser.blockedUserIds ?? []).includes(display.primaryUser.id) ||
      (display.primaryUser.blockedUserIds ?? []).includes(currentUser.id));

  return (
    <main
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setIsDraggingFile(false);
      }}
      onDrop={handleDrop}
      className="chatter-chat relative flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-white dark:bg-[#18191A]"
    >
      {/* Drag-and-drop overlay */}
      {isDraggingFile && (
        <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-2xl border-2 border-dashed border-[#0084FF] bg-[#E7F3FF]/90 backdrop-blur-xs dark:bg-[#242526]/90">
          <div className="text-center">
            <ImagePlus className="mx-auto h-10 w-10 text-[#0084FF]" />
            <p className="mt-2 font-display text-base font-semibold text-[#050505] dark:text-[#E4E6EB]">
              Drop image to share in chat
            </p>
          </div>
        </div>
      )}

      {/* Conversation Header */}
      <header className="chatter-chat-header flex min-h-[64px] pt-safe shrink-0 items-center justify-between gap-4 border-b border-slate-200 px-3 sm:px-5 dark:border-[#3A3B3C] dark:bg-[#242526]">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBackMobile}
            aria-label="Back to conversations"
            className="md:hidden flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#0084FF] hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (display.primaryUser) {
                onOpenUserProfile(display.primaryUser);
              } else {
                onToggleInfoDrawer();
              }
            }}
            aria-label={
              display.primaryUser
                ? `View profile for ${display.title}`
                : `View details for ${display.title}`
            }
            className="flex min-w-0 items-center gap-3 rounded-xl px-1.5 py-1 text-left transition-colors hover:bg-[#F0F2F5] focus-visible:outline-2 focus-visible:outline-[#0084FF] dark:hover:bg-[#3A3B3C]"
          >
            {conversation.type === 'group' ? (
              <GroupAvatar
                participants={groupParticipants}
                size="sm"
                isOnline={display.isOnline}
              />
            ) : (
              <Avatar
                name={display.title}
                src={display.primaryUser?.avatarUrl}
                accentColor={display.primaryUser?.accentColor}
                size="sm"
                isOnline={display.isOnline}
              />
            )}

            <div className="min-w-0">
              <h2 className="truncate font-display text-[15px] font-bold leading-tight text-[#050505] dark:text-[#E4E6EB]">
                {display.title}
              </h2>
              <p className="truncate text-xs text-[#65676B] dark:text-[#B0B3B8]">
                {display.subtitle}
              </p>
            </div>
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {conversation.type === 'direct' && !dmBlocked && (
            <>
              <button type="button" onClick={() => onStartCall('audio')} aria-label="Start voice call" title="Voice call" className="flex h-9 w-9 items-center justify-center rounded-full text-[#0084FF] hover:bg-[#F0F2F5] dark:text-[#4599FF] dark:hover:bg-[#3A3B3C]">
                <Phone className="h-4.5 w-4.5" />
              </button>
              <button type="button" onClick={() => onStartCall('video')} aria-label="Start video call" title="Video call" className="flex h-9 w-9 items-center justify-center rounded-full text-[#0084FF] hover:bg-[#F0F2F5] dark:text-[#4599FF] dark:hover:bg-[#3A3B3C]">
                <Video className="h-4.5 w-4.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              setShowChatSearch((prev) => !prev);
              setChatSearchQuery('');
            }}
            aria-label="Search in conversation"
            aria-pressed={showChatSearch}
            className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[#0084FF] ${
              showChatSearch
                ? 'bg-[#E7F3FF] text-[#0084FF] dark:bg-[#0084FF]/20 dark:text-[#4599FF]'
                : 'text-[#0084FF] hover:bg-[#F0F2F5] dark:text-[#4599FF] dark:hover:bg-[#3A3B3C]'
            }`}
          >
            <Search className="h-4.5 w-4.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowWallpaperPicker((open) => !open)}
            aria-label="Choose chat wallpaper"
            aria-pressed={showWallpaperPicker}
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#0084FF] hover:bg-[#F0F2F5] dark:text-[#4599FF] dark:hover:bg-[#3A3B3C]"
          >
            <Palette className="h-4.5 w-4.5" />
          </button>
          <button
            type="button"
            onClick={onToggleInfoDrawer}
            aria-label="Toggle conversation details"
            aria-pressed={showInfoDrawer}
            className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[#0084FF] ${
              showInfoDrawer
                ? 'bg-[#E7F3FF] text-[#0084FF] dark:bg-[#0084FF]/20 dark:text-[#4599FF]'
                : 'text-[#0084FF] hover:bg-[#F0F2F5] dark:text-[#4599FF] dark:hover:bg-[#3A3B3C]'
            }`}
          >
            <Info className="h-4.5 w-4.5" />
          </button>
        </div>
      </header>

      {showWallpaperPicker && (
        <div className="flex items-center gap-2 border-b border-slate-200 bg-[#F7F8FA] px-4 py-2 dark:border-[#3A3B3C] dark:bg-[#242526]">
          <span className="text-xs font-semibold text-[#65676B] dark:text-[#B0B3B8]">Chat wallpaper</span>
          {['#ffffff', '#f1f5f9', '#dbeafe', '#fce7f3', '#dcfce7', '#fef3c7', '#27272a'].map((color) => (
            <button key={color} type="button" onClick={() => changeWallpaper(color)} aria-label={'Set wallpaper ' + color} aria-pressed={wallpaperColor === color} className="h-7 w-7 rounded-full border border-slate-300 shadow-sm" style={{ backgroundColor: color, outline: wallpaperColor === color ? '2px solid #0084FF' : 'none', outlineOffset: '2px' }} />
          ))}
          <button type="button" onClick={() => changeWallpaper('#ffffff')} className="ml-auto text-xs font-semibold text-[#0084FF]">Reset</button>
        </div>
      )}

      {/* Search within conversation bar */}
      {showChatSearch && (
        <div className="flex items-center gap-2 border-b border-slate-200 bg-[#F7F8FA] px-4 py-2 dark:border-[#3A3B3C] dark:bg-[#242526]">
          <Search className="h-4 w-4 shrink-0 text-[#65676B] dark:text-[#B0B3B8]" />
          <input
            type="search"
            autoFocus
            value={chatSearchQuery}
            onChange={(e) => setChatSearchQuery(e.target.value)}
            placeholder="Search messages in this chat..."
            aria-label="Search messages in this chat"
            className="flex-1 bg-transparent text-sm text-[#050505] placeholder-[#65676B] focus:outline-none dark:text-[#E4E6EB] dark:placeholder-[#B0B3B8]"
          />
          {chatSearchQuery && (
            <span className="text-xs text-[#65676B] tabular-nums dark:text-[#B0B3B8]">
              {groupedMessages.length} found
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setShowChatSearch(false);
              setChatSearchQuery('');
            }}
            aria-label="Close chat search"
            className="rounded-full p-1 text-[#65676B] hover:bg-slate-200 dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Scrollable Messages Viewport */}
      <div
        ref={messagesViewportRef}
        style={{ backgroundColor: wallpaperColor }}
        className="chatter-chat-scroll chat-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-5"
        onScroll={(event) => {
          const element = event.currentTarget;
          wasAtBottomRef.current =
            element.scrollHeight - element.clientHeight - element.scrollTop <= 120;
        }}
        onClick={() => setOpenReactionForId(null)}
      >
        {/* This full-height content column is the alignment surface. The auto
            margin on the message list now consumes space above short threads. */}
        <div className="flex min-h-full flex-col">
        {/* Conversation Intro Banner */}
        {!chatSearchQuery && (
          <div className="chatter-chat-intro mx-auto mb-6 flex max-w-md flex-col items-center pt-4 pb-2 text-center">
            {conversation.type === 'group' ? (
              <GroupAvatar participants={groupParticipants} size="lg" />
            ) : (
              <Avatar
                name={display.title}
                src={display.primaryUser?.avatarUrl}
                accentColor={display.primaryUser?.accentColor}
                size="xl"
                isOnline={display.isOnline}
              />
            )}
            <h3 className="mt-3 font-display text-lg font-bold text-[#050505] dark:text-[#E4E6EB]">
              {display.title}
            </h3>
            <p className="mt-0.5 text-xs text-[#65676B] dark:text-[#B0B3B8]">
              {display.primaryUser
                ? `${display.primaryUser.role} · ${display.primaryUser.location}`
                : `${conversation.participantIds.length} participants in this group`}
            </p>
            {display.primaryUser?.bio && (
              <p className="mt-1.5 text-xs text-[#65676B] dark:text-[#B0B3B8]">
                {display.primaryUser.bio}
              </p>
            )}
          </div>
        )}

        {groupedMessages.length === 0 ? (
          <div className="mt-auto py-12 text-center">
            <p className="text-sm font-medium text-[#65676B] dark:text-[#B0B3B8]">
              {chatSearchQuery
                ? 'No messages matched your search.'
                : 'Say hello to start the conversation.'}
            </p>
          </div>
        ) : (
          <div className="mt-auto space-y-0.5">
            {groupedMessages.map(
              ({
                message,
                isFirstInCluster,
                isLastInCluster,
                showTimestampDivider,
              }) => {
                const isOwn = message.senderId === currentUser.id;
                const sender = usersById[message.senderId];
                const repliedMsg = message.replyToId
                  ? messageById[message.replyToId]
                  : undefined;

                // Aggregate reactions by emoji
                const reactionSummary = new Map<
                  string,
                  { count: number; reactedByMe: boolean }
                >();
                for (const r of message.reactions) {
                  const current = reactionSummary.get(r.emoji) ?? {
                    count: 0,
                    reactedByMe: false,
                  };
                  reactionSummary.set(r.emoji, {
                    count: current.count + 1,
                    reactedByMe:
                      current.reactedByMe || r.userId === currentUser.id,
                  });
                }

                // Bubble corner rounding matching Messenger clustering
                const bubbleRadiusClass = isOwn
                  ? `${isFirstInCluster ? 'rounded-tr-[20px]' : 'rounded-tr-[6px]'} ${
                      isLastInCluster ? 'rounded-br-[20px]' : 'rounded-br-[6px]'
                    } rounded-l-[20px]`
                  : `${isFirstInCluster ? 'rounded-tl-[20px]' : 'rounded-tl-[6px]'} ${
                      isLastInCluster ? 'rounded-bl-[20px]' : 'rounded-bl-[6px]'
                    } rounded-r-[20px]`;

                const readersExcludingMe = message.readBy.filter(
                  (id) => id !== currentUser.id
                );

                return (
                  <div key={message.id}>
                    {showTimestampDivider && (
                      <div className="my-4 flex justify-center">
                        <span className="text-[11px] font-medium text-[#65676B] tabular-nums dark:text-[#B0B3B8]">
                          {formatDividerTimestamp(message.createdAt)}
                        </span>
                      </div>
                    )}

                    <div
                      className={`group flex items-end gap-2 ${
                        isOwn ? 'justify-end' : 'justify-start'
                      } ${isFirstInCluster ? 'mt-2.5' : 'mt-0.5'}`}
                    >
                      {/* Incoming sender avatar aligned to bottom of cluster */}
                      {!isOwn && (
                        <div className="w-7 shrink-0">
                          {isLastInCluster && sender && (
                            <button
                              type="button"
                              onClick={() => onOpenUserProfile(sender)}
                              aria-label={`View profile for ${sender.name}`}
                              className="rounded-full focus-visible:outline-2 focus-visible:outline-[#0084FF]"
                            >
                              <Avatar
                                name={sender.name}
                                src={sender.avatarUrl}
                                accentColor={sender.accentColor}
                                size="sm"
                              />
                            </button>
                          )}
                        </div>
                      )}

                      {/* Hover actions (left of own bubble) */}
                      {isOwn && !message.isDeleted && editingMessageId !== message.id && (
                        <div className="relative flex items-center gap-0.5 opacity-70 md:opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenReactionForId((prev) =>
                                prev === message.id ? null : message.id
                              );
                            }}
                            aria-label="React to message"
                            className="flex h-7 w-7 items-center justify-center rounded-full text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
                          >
                            <Smile className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setReplyToMessage(message)}
                            aria-label="Reply to message"
                            className="flex h-7 w-7 items-center justify-center rounded-full text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
                          >
                            <Reply className="h-3.5 w-3.5" />
                          </button>
                          {message.text && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMessageId(message.id);
                                setEditDraft(message.text);
                              }}
                              aria-label="Edit message"
                              className="flex h-7 w-7 items-center justify-center rounded-full text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void onDeleteMessage(message.id)}
                            aria-label="Unsend message"
                            className="flex h-7 w-7 items-center justify-center rounded-full text-[#65676B] hover:bg-[#F0F2F5] hover:text-[#DC2626] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}

                      {/* Message Bubble + Media + Reactions */}
                      <div
                        className={`relative flex max-w-[78%] sm:max-w-[66%] flex-col ${
                          isOwn ? 'items-end' : 'items-start'
                        }`}
                      >
                        {!isOwn &&
                          conversation.type === 'group' &&
                          isFirstInCluster && (
                            <span className="mb-1 ml-3 text-[11px] font-medium text-[#65676B] dark:text-[#B0B3B8]">
                              {sender?.name ?? 'Member'}
                            </span>
                          )}

                        {/* Reply quote */}
                        {repliedMsg && (
                          <div
                            className={`mb-1 max-w-full rounded-xl bg-[#F0F2F5] px-3 py-1.5 text-xs text-[#65676B] dark:bg-[#3A3B3C]/70 dark:text-[#B0B3B8]`}
                          >
                            <span className="font-semibold">
                              {usersById[repliedMsg.senderId]?.name.split(' ')[0] ??
                                'Member'}
                              :{' '}
                            </span>
                            <span className="line-clamp-1">
                              {repliedMsg.text || (repliedMsg.audioUrl ? 'Voice message' : repliedMsg.imageUrl ? 'Photo' : '')}
                            </span>
                          </div>
                        )}

                        {!message.isDeleted && message.audioUrl && (
                          <div className="mb-1 min-w-[220px] max-w-full rounded-2xl bg-[#F0F2F5] p-2 dark:bg-[#3A3B3C]">
                            <audio controls preload="metadata" src={message.audioUrl} className="max-w-full" aria-label={`Voice message from ${sender?.name ?? 'member'}`} />
                          </div>
                        )}

                        {/* Shared Image */}
                        {message.imageUrl && (
                          <div
                            className={`overflow-hidden rounded-2xl border border-black/5 dark:border-white/10 ${
                              message.text ? 'mb-1' : ''
                            }`}
                          >
                            {failedImages[message.id] ? (
                              <div className="flex h-44 w-64 items-center justify-center bg-[#F0F2F5] px-4 text-center text-xs text-[#65676B] dark:bg-[#242526] dark:text-[#B0B3B8]">
                                Photo unavailable
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onOpenImageLightbox(message)}
                                aria-label={`Open photo${message.imageCaption ? `: ${message.imageCaption}` : ''}`}
                                className="block overflow-hidden focus-visible:outline-2 focus-visible:outline-[#0084FF]"
                              >
                                <img
                                  src={resolveMediaUrl(message.imageUrl)}
                                  alt={
                                    message.imageCaption ||
                                    `Photo from ${sender?.name ?? 'member'}`
                                  }
                                  referrerPolicy="no-referrer"
                                  onError={() =>
                                    setFailedImages((prev) => ({
                                      ...prev,
                                      [message.id]: true,
                                    }))
                                  }
                                  className="max-h-72 w-auto max-w-full object-cover transition-transform duration-200 hover:scale-[1.01]"
                                />
                              </button>
                            )}
                            {message.imageCaption && (
                              <p className="bg-[#F7F8FA] px-3 py-1.5 text-xs text-[#050505] dark:bg-[#242526] dark:text-[#E4E6EB]">
                                {message.imageCaption}
                              </p>
                            )}
                          </div>
                        )}

                        {/* Unsent / Deleted Message */}
                        {message.isDeleted ? (
                          <div className="rounded-2xl border border-slate-200 px-3.5 py-2 text-xs italic text-[#65676B] dark:border-[#3A3B3C] dark:text-[#B0B3B8]">
                            Message unsent
                          </div>
                        ) : editingMessageId === message.id ? (
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              if (!editDraft.trim()) return;
                              setIsSavingEdit(true);
                              try {
                                await onEditMessage(message.id, editDraft.trim());
                                setEditingMessageId(null);
                              } finally {
                                setIsSavingEdit(false);
                              }
                            }}
                            className="flex min-w-[220px] flex-col gap-1.5 rounded-2xl border border-[#0084FF]/40 bg-white p-2 dark:bg-[#242526]"
                          >
                            <input
                              type="text"
                              autoFocus
                              value={editDraft}
                              onChange={(e) => setEditDraft(e.target.value)}
                              aria-label="Edit message text"
                              className="w-full rounded-lg bg-[#F0F2F5] px-2.5 py-1.5 text-sm text-[#050505] focus:outline-none dark:bg-[#3A3B3C] dark:text-[#E4E6EB]"
                            />
                            <div className="flex justify-end gap-1.5 text-xs">
                              <button
                                type="button"
                                onClick={() => setEditingMessageId(null)}
                                className="rounded-md px-2 py-1 font-medium text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8]"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={isSavingEdit || !editDraft.trim()}
                                className="rounded-md bg-[#0084FF] px-2.5 py-1 font-semibold text-white disabled:opacity-50"
                              >
                                {isSavingEdit ? 'Saving...' : 'Save'}
                              </button>
                            </div>
                          </form>
                        ) : (
                          message.text && (
                            <div
                              style={
                                isOwn
                                  ? { backgroundColor: themeColor }
                                  : undefined
                              }
                              className={`chatter-chat-bubble px-3.5 py-2 text-[15px] leading-snug whitespace-pre-wrap break-words ${bubbleRadiusClass} ${
                                isOwn
                                  ? 'chatter-chat-bubble-own text-white'
                                  : 'bg-[#F0F2F5] text-[#050505] dark:bg-[#3A3B3C] dark:text-[#E4E6EB]'
                              }`}
                            >
                              <RichMessageText
                                text={message.text}
                                isOwnBubble={isOwn}
                                showLinkPreview
                              />
                              {message.editedAt && (
                                <span
                                  className={`mt-0.5 block text-[10px] ${
                                    isOwn
                                      ? 'text-white/75'
                                      : 'text-[#65676B] dark:text-[#B0B3B8]'
                                  }`}
                                >
                                  Edited
                                </span>
                              )}
                            </div>
                          )
                        )}

                        {/* Quick Reaction Popover */}
                        {openReactionForId === message.id && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className={`absolute -top-11 z-20 flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-1 shadow-lg dark:border-[#3A3B3C] dark:bg-[#242526] ${
                              isOwn ? 'right-0' : 'left-0'
                            }`}
                          >
                            {QUICK_REACTIONS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => {
                                  onReactMessage(message.id, emoji);
                                  setOpenReactionForId(null);
                                }}
                                aria-label={`React with ${emoji}`}
                                className="flex h-7 w-7 items-center justify-center rounded-full text-base transition-transform hover:scale-125 hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]"
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Reaction Chips */}
                        {reactionSummary.size > 0 && (
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            {Array.from(reactionSummary.entries()).map(
                              ([emoji, info]) => (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => onReactMessage(message.id, emoji)}
                                  aria-label={`Toggle ${emoji} reaction (${info.count})`}
                                  className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs tabular-nums transition-colors ${
                                    info.reactedByMe
                                      ? 'border-[#0084FF]/40 bg-[#E7F3FF] text-[#0084FF] dark:bg-[#0084FF]/20 dark:text-[#4599FF]'
                                      : 'border-slate-200 bg-white text-[#050505] dark:border-[#3A3B3C] dark:bg-[#242526] dark:text-[#E4E6EB]'
                                  }`}
                                >
                                  <span>{emoji}</span>
                                  {info.count > 1 && <span>{info.count}</span>}
                                </button>
                              )
                            )}
                          </div>
                        )}

                        {/* Read Receipt */}
                        {isOwn && message.id === lastReadOwnMessageId && (
                          <div className="mt-1 flex items-center gap-1 text-[11px] text-[#65676B] dark:text-[#B0B3B8]">
                            {readersExcludingMe.slice(0, 3).map((uid) => {
                              const reader = usersById[uid];
                              if (!reader) return null;
                              return (
                                <Avatar
                                  key={uid}
                                  name={reader.name}
                                  src={reader.avatarUrl}
                                  accentColor={reader.accentColor}
                                  size="xs"
                                />
                              );
                            })}
                            <span>
                              Seen
                              {conversation.type === 'group' &&
                              readersExcludingMe.length > 0
                                ? ` by ${readersExcludingMe
                                    .map((id) => usersById[id]?.name.split(' ')[0])
                                    .filter(Boolean)
                                    .join(', ')}`
                                : ''}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Hover actions (right of incoming bubble) */}
                      {!isOwn && !message.isDeleted && (
                        <div className="relative flex items-center gap-0.5 opacity-70 md:opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenReactionForId((prev) =>
                                prev === message.id ? null : message.id
                              );
                            }}
                            aria-label="React to message"
                            className="flex h-7 w-7 items-center justify-center rounded-full text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
                          >
                            <Smile className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setReplyToMessage(message)}
                            aria-label="Reply to message"
                            className="flex h-7 w-7 items-center justify-center rounded-full text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
                          >
                            <Reply className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onReportMessage(message)}
                            aria-label="Report message"
                            className="flex h-7 w-7 items-center justify-center rounded-full text-[#65676B] hover:bg-[#F0F2F5] hover:text-[#DC2626] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
                          >
                            <Flag className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              }
            )}
          </div>
        )}

        {/* Messenger-style typing bubble */}
        {activeTypers.length > 0 && (
          <div
            className="mt-3 flex items-end gap-2"
            role="status"
            aria-label={`${activeTypers.map((u) => u.name).join(', ')} typing`}
          >
            <Avatar
              name={activeTypers[0].name}
              src={activeTypers[0].avatarUrl}
              accentColor={activeTypers[0].accentColor}
              size="xs"
            />
            <div className="flex h-9 items-center gap-1 rounded-[18px] rounded-bl-[5px] bg-[#F0F2F5] px-3.5 dark:bg-[#3A3B3C]">
              <span className="sr-only">
                {activeTypers.map((u) => u.name.split(' ')[0]).join(', ')} typing
              </span>
              <span aria-hidden="true" className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#65676B] [animation-delay:-0.3s] dark:bg-[#B0B3B8]" />
              <span aria-hidden="true" className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#65676B] [animation-delay:-0.15s] dark:bg-[#B0B3B8]" />
              <span aria-hidden="true" className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#65676B] dark:bg-[#B0B3B8]" />
            </div>
          </div>
        )}
        </div>
      </div>

      {/* Composer Footer */}
      <footer className="chatter-chat-composer shrink-0 border-t border-slate-200 bg-white px-3 sm:px-4 pt-2.5 pb-safe dark:border-[#3A3B3C] dark:bg-[#242526]">
        {dmBlocked ? (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-[#F0F2F5] px-4 py-2.5 text-xs dark:bg-[#3A3B3C]">
            <div className="flex items-center gap-2 text-[#65676B] dark:text-[#B0B3B8]">
              <ShieldBan className="h-4 w-4 shrink-0 text-[#DC2626]" />
              <span>
                You cannot message {display.title} while a block is active.
              </span>
            </div>
            {display.primaryUser && (
              <button
                type="button"
                onClick={() => onOpenUserProfile(display.primaryUser!)}
                className="shrink-0 font-semibold text-[#0084FF] hover:underline"
              >
                Manage block
              </button>
            )}
          </div>
        ) : (
          <>
        {/* Reply Preview */}
        {replyToMessage && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-[#F0F2F5] px-3 py-2 text-xs dark:bg-[#3A3B3C]">
            <div className="min-w-0">
              <p className="font-semibold text-[#050505] dark:text-[#E4E6EB]">
                Replying to{' '}
                {replyToMessage.senderId === currentUser.id
                  ? 'yourself'
                  : usersById[replyToMessage.senderId]?.name ?? 'member'}
              </p>
              <p className="truncate text-[#65676B] dark:text-[#B0B3B8]">
                {replyToMessage.text || (replyToMessage.audioUrl ? 'Voice message' : replyToMessage.imageUrl ? 'Photo' : '')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setReplyToMessage(null)}
              aria-label="Cancel reply"
              className="rounded-full p-1 text-[#65676B] hover:bg-slate-200 dark:text-[#B0B3B8] dark:hover:bg-[#4E4F50]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Image Attachment Preview */}
        {(pendingImageUrl || isUploadingImage || uploadError) && (
          <div className="mb-2 rounded-xl border border-slate-200 bg-[#F7F8FA] p-2.5 dark:border-[#3A3B3C] dark:bg-[#18191A]">
            {uploadError ? (
              <div className="flex items-center justify-between gap-2 text-xs text-red-600 dark:text-red-400">
                <span>{uploadError}</span>
                <button
                  type="button"
                  onClick={() => setUploadError(null)}
                  aria-label="Dismiss upload error"
                  className="rounded p-1 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : isUploadingImage ? (
              <p className="text-xs font-medium text-[#65676B] dark:text-[#B0B3B8]">
                Uploading image...
              </p>
            ) : (
              pendingImageUrl && (
                <div className="flex items-center gap-3">
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-slate-200">
                    <img
                      src={resolveMediaUrl(pendingImageUrl)}
                      alt="Attachment preview"
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setPendingImageUrl(null);
                        setImageCaption('');
                      }}
                      aria-label="Remove attached image"
                      className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={imageCaption}
                    onChange={(e) => setImageCaption(e.target.value)}
                    placeholder="Add an optional caption..."
                    aria-label="Image caption"
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-base sm:text-xs text-[#050505] placeholder-[#65676B] focus:border-[#0084FF] focus:outline-none dark:border-[#3A3B3C] dark:bg-[#242526] dark:text-[#E4E6EB] dark:placeholder-[#B0B3B8]"
                  />
                </div>
              )
            )}
          </div>
        )}

        {voiceError && <p role="alert" className="mb-2 text-xs text-red-600 dark:text-red-400">{voiceError}</p>}
        <div className="relative flex items-end gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => handleFileInputChange(e.target.files)}
            aria-label="Upload image file"
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Attach image"
            title="Share an image"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#0084FF] transition-colors hover:bg-[#F0F2F5] focus-visible:outline-2 focus-visible:outline-[#0084FF] dark:text-[#4599FF] dark:hover:bg-[#3A3B3C]"
          >
            <ImagePlus className="h-5 w-5" />
          </button>

          <div className="chatter-chat-composer-field relative flex min-w-0 flex-1 items-end rounded-3xl bg-[#F0F2F5] px-3.5 py-1.5 dark:bg-[#3A3B3C]">
            <textarea
              rows={1}
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder="Aa"
              aria-label="Message input"
              className="max-h-28 min-w-0 w-full flex-1 resize-none bg-transparent py-1 text-base sm:text-[15px] text-[#050505] placeholder-[#65676B] focus:outline-none dark:text-[#E4E6EB] dark:placeholder-[#B0B3B8]"
            />

            <button
              type="button"
              onClick={() => setShowEmojiPicker((prev) => !prev)}
              aria-label="Insert emoji"
              aria-expanded={showEmojiPicker}
              className="ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#0084FF] hover:bg-black/5 dark:text-[#4599FF] dark:hover:bg-white/10"
            >
              <Smile className="h-5 w-5" />
            </button>

            {showEmojiPicker && (
              <div className="absolute right-0 bottom-12 z-20 grid grid-cols-5 gap-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg dark:border-[#3A3B3C] dark:bg-[#242526]">
                {COMPOSER_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      handleDraftChange(`${draft}${emoji}`);
                      setShowEmojiPicker(false);
                    }}
                    aria-label={`Insert ${emoji}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-lg hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>

          {draft.trim().length > 0 || pendingImageUrl ? (
            <button
              type="button"
              onClick={submitMessage}
              disabled={isUploadingImage}
              aria-label="Send message"
              style={{ color: themeColor }}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[#F0F2F5] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-[#0084FF] dark:hover:bg-[#3A3B3C]"
            >
              <SendHorizontal className="h-5 w-5" />
            </button>
          ) : isRecordingVoice ? (
            <button type="button" onClick={stopVoiceRecording} aria-label="Stop recording voice message" title="Stop recording" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-600 text-white hover:bg-red-700">
              <Square className="h-4 w-4 fill-current" />
            </button>
          ) : isUploadingVoice ? (
            <span className="flex h-10 items-center px-2 text-xs text-[#65676B] dark:text-[#B0B3B8]">Sending…</span>
          ) : (
            <button type="button" onClick={() => void startVoiceRecording()} aria-label="Record voice message" title="Record voice message" style={{ color: themeColor }} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[#F0F2F5] focus-visible:outline-2 focus-visible:outline-[#0084FF] dark:hover:bg-[#3A3B3C]">
              <Mic className="h-5 w-5" />
            </button>
          )}
        </div>
          </>
        )}
      </footer>
    </main>
  );
}
