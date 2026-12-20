import {
  Bell,
  Flag,
  Radio,
  Globe,
  Share2,
  Heart,
  ImagePlus,
  Lock,
  MapPin,
  MessageSquare,
  Pencil,
  Send,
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
  type FormEvent,
} from 'react';
import {
  canViewFeedPost,
  formatDividerTimestamp,
} from '../shared/chatLogic';
import type {
  Conversation,
  FeedPost,
  Message,
  PostAudience,
  UserProfile,
  LiveRoom,
  WsClientEvent,
  WsServerEvent,
} from '../shared/types';
import { uploadImageFile } from '../utils/imageResize';
import { Avatar } from './Avatar';
import { Stories } from './Stories';
import { RichMessageText } from './RichMessageText';

interface NewsFeedProps {
  posts: FeedPost[];
  liveRooms: LiveRoom[];
  liveEvents: WsServerEvent[];
  sendLiveEvent: (event: WsClientEvent) => boolean;
  onStartLive: () => void;
  conversations: Conversation[];
  usersById: Record<string, UserProfile>;
  onlineUserIds: Set<string>;
  currentUser: UserProfile;
  authToken: string;
  unreadNotifications: number;
  onOpenNotifications: () => void;
  onCreatePost: (input: {
    text: string;
    imageUrl?: string;
    locationTag?: string;
    audience?: PostAudience;
  }) => Promise<void>;
  onEditPost: (
    postId: string,
    updates: { text: string; locationTag?: string; audience?: PostAudience }
  ) => Promise<void>;
  onToggleLike: (postId: string) => Promise<void>;
  onAddComment: (postId: string, text: string) => Promise<void>;
  onDeletePost: (postId: string) => Promise<void>;
  onReportPost: (post: FeedPost) => void;
  onOpenUserProfile: (user: UserProfile) => void;
  onOpenImageLightbox: (pseudoMessage: Message) => void;
  onSendStoryReply: (recipientId: string, text: string) => Promise<void>;
}

export function NewsFeed({
  posts,
  liveRooms,
  liveEvents,
  sendLiveEvent,
  onStartLive,
  conversations,
  usersById,
  onlineUserIds,
  currentUser,
  authToken,
  unreadNotifications,
  onOpenNotifications,
  onCreatePost,
  onEditPost,
  onToggleLike,
  onAddComment,
  onDeletePost,
  onReportPost,
  onOpenUserProfile,
  onOpenImageLightbox,
  onSendStoryReply,
}: NewsFeedProps) {
  const [caption, setCaption] = useState('');
  const [locationTag, setLocationTag] = useState('');
  const [audience, setAudience] = useState<PostAudience>('public');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [liveRequestStatus, setLiveRequestStatus] = useState<Record<string, 'pending' | 'approved' | 'denied'>>({});
  const [liveCommentDrafts, setLiveCommentDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    for (const event of liveEvents) {
      if (event.type === 'live:request-status') setLiveRequestStatus((prev) => ({ ...prev, [event.payload.roomId]: event.payload.status }));
    }
  }, [liveEvents]);

  // Inline post editing state
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editCaption, setEditCaption] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editAudience, setEditAudience] = useState<PostAudience>('public');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const blockedSet = useMemo(
    () => new Set(currentUser.blockedUserIds ?? []),
    [currentUser.blockedUserIds]
  );

  const visiblePosts = useMemo(() => {
    const filtered = posts.filter((post) =>
      canViewFeedPost(
        post,
        currentUser.id,
        conversations,
        blockedSet,
        currentUser.appRole === 'admin'
      )
    );
    return filtered.sort((a, b) => b.createdAt - a.createdAt);
  }, [posts, currentUser.id, currentUser.appRole, conversations, blockedSet]);

  const handlePhotoFile = async (file: File) => {
    setComposerError(null);
    setIsUploading(true);
    try {
      const url = await uploadImageFile(file, 1600, authToken);
      setPhotoUrl(url);
    } catch (err) {
      setComposerError(
        err instanceof Error ? err.message : 'Unable to upload photo.'
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file && file.type.startsWith('image/')) {
      void handlePhotoFile(file);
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
          void handlePhotoFile(file);
          return;
        }
      }
    }
  };

  const handlePublish = async (e: FormEvent) => {
    e.preventDefault();
    setComposerError(null);
    if (!caption.trim() && !photoUrl) {
      setComposerError('Write a caption or upload a photo before posting.');
      return;
    }
    setIsSubmitting(true);
    try {
      await onCreatePost({
        text: caption.trim(),
        imageUrl: photoUrl ?? undefined,
        locationTag: locationTag.trim() || undefined,
        audience,
      });
      setCaption('');
      setLocationTag('');
      setPhotoUrl(null);
      setAudience('public');
    } catch (err) {
      setComposerError(
        err instanceof Error ? err.message : 'Unable to publish post.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const startEditing = (post: FeedPost) => {
    setEditingPostId(post.id);
    setEditCaption(post.text);
    setEditLocation(post.locationTag ?? '');
    setEditAudience(post.audience ?? 'public');
  };

  const handleSaveEdit = async (postId: string, e: FormEvent) => {
    e.preventDefault();
    setIsSavingEdit(true);
    try {
      await onEditPost(postId, {
        text: editCaption.trim(),
        locationTag: editLocation.trim() || undefined,
        audience: editAudience,
      });
      setEditingPostId(null);
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleCommentSubmit = async (postId: string, e: FormEvent) => {
    e.preventDefault();
    const draft = (commentDrafts[postId] ?? '').trim();
    if (!draft) return;
    setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
    await onAddComment(postId, draft);
  };

  return (
    <main
      aria-label="Chatter News Feed"
      className="chat-scroll flex-1 overflow-y-auto bg-[#F0F2F5] px-2 py-3 sm:px-5 sm:py-6 dark:bg-[#18191A]"
    >
      <div className="mx-auto w-full max-w-2xl space-y-4 sm:space-y-5">
        <Stories authToken={authToken} currentUser={currentUser} usersById={usersById} onSendReply={onSendStoryReply} />
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#050505] dark:text-[#E4E6EB]">
              News Feed
            </h1>
            <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
              Share photos, @mentions, and updates in real time with Chatter
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <span className="whitespace-nowrap text-xs font-medium text-[#65676B] tabular-nums dark:text-[#B0B3B8]">
              {visiblePosts.length}{' '}
              {visiblePosts.length === 1 ? 'post' : 'posts'}
            </span>
            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label="Open notifications from News Feed"
              className="md:hidden relative flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#050505] shadow-xs dark:bg-[#242526] dark:text-[#E4E6EB]"
            >
              <Bell className="h-4.5 w-4.5" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#E41E3F] px-1 text-[10px] font-semibold text-white tabular-nums">
                  {unreadNotifications}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Create Photo / Status Post Composer */}
        <form
          onSubmit={handlePublish}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget.contains(e.relatedTarget as Node)) return;
            setIsDragging(false);
          }}
          onDrop={handleDrop}
          className={`rounded-2xl border bg-white p-4 shadow-xs transition-colors dark:bg-[#242526] ${
            isDragging
              ? 'border-[#0084FF] bg-[#E7F3FF]/40 dark:border-[#4599FF]'
              : 'border-slate-200 dark:border-[#3A3B3C]'
          }`}
        >
          <div className="flex items-start gap-3">
            <Avatar
              name={currentUser.name}
              src={currentUser.avatarUrl}
              accentColor={currentUser.accentColor}
              size="md"
              isOnline={currentUser.showActiveStatus}
            />
            <div className="min-w-0 flex-1">
              <textarea
                rows={2}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                onPaste={handlePaste}
                placeholder={`What's on your mind, ${currentUser.name.split(' ')[0]}? Tag @username or paste a link`}
                aria-label="News feed post caption"
                className="w-full resize-none rounded-xl bg-[#F0F2F5] px-3.5 py-2.5 text-[15px] text-[#050505] placeholder-[#65676B] focus:bg-white focus:ring-2 focus:ring-[#0084FF] focus:outline-none dark:bg-[#3A3B3C] dark:text-[#E4E6EB] dark:placeholder-[#B0B3B8] dark:focus:bg-[#18191A]"
              />

              {/* Photo Preview */}
              {(photoUrl || isUploading) && (
                <div className="relative mt-3 overflow-hidden rounded-xl border border-slate-200 bg-[#F7F8FA] dark:border-[#3A3B3C] dark:bg-[#18191A]">
                  {isUploading ? (
                    <div className="flex h-36 items-center justify-center text-xs font-medium text-[#65676B] dark:text-[#B0B3B8]">
                      Uploading photo...
                    </div>
                  ) : (
                    photoUrl && (
                      <>
                        <img
                          src={photoUrl}
                          alt="Feed upload preview"
                          className="max-h-80 w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setPhotoUrl(null)}
                          aria-label="Remove uploaded photo"
                          className="absolute top-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </>
                    )
                  )}
                </div>
              )}

              {composerError && (
                <p
                  role="alert"
                  className="mt-2 text-xs font-medium text-red-600 dark:text-red-400"
                >
                  {composerError}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-[#3A3B3C]">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handlePhotoFile(file);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    aria-label="Upload photo to news feed"
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading}
                    className="flex items-center gap-1.5 rounded-xl bg-[#F0F2F5] px-3 py-2 text-xs font-semibold text-[#050505] transition-colors hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-[#0084FF] dark:bg-[#3A3B3C] dark:text-[#E4E6EB] dark:hover:bg-[#4E4F50]"
                  >
                    <ImagePlus className="h-4 w-4 text-[#31A24C]" />
                    <span>Upload photo</span>
                  </button>

                  <div className="relative flex items-center">
                    <MapPin
                      aria-hidden="true"
                      className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#65676B] dark:text-[#B0B3B8]"
                    />
                    <input
                      type="text"
                      value={locationTag}
                      onChange={(e) => setLocationTag(e.target.value)}
                      placeholder="Add location..."
                      aria-label="Post location"
                      className="w-32 sm:w-40 rounded-xl bg-[#F0F2F5] py-2 pr-3 pl-8 text-xs text-[#050505] placeholder-[#65676B] focus:bg-white focus:ring-2 focus:ring-[#0084FF] focus:outline-none dark:bg-[#3A3B3C] dark:text-[#E4E6EB] dark:placeholder-[#B0B3B8]"
                    />
                  </div>

                  {/* Audience Selector */}
                  <div
                    role="group"
                    aria-label="Post audience"
                    className="flex items-center rounded-xl bg-[#F0F2F5] p-0.5 dark:bg-[#3A3B3C]"
                  >
                    <button
                      type="button"
                      onClick={() => setAudience('public')}
                      className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                        audience === 'public'
                          ? 'bg-white text-[#050505] shadow-xs dark:bg-[#242526] dark:text-[#E4E6EB]'
                          : 'text-[#65676B] dark:text-[#B0B3B8]'
                      }`}
                    >
                      <Globe className="h-3 w-3" />
                      <span>Everyone</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAudience('contacts')}
                      className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                        audience === 'contacts'
                          ? 'bg-white text-[#050505] shadow-xs dark:bg-[#242526] dark:text-[#E4E6EB]'
                          : 'text-[#65676B] dark:text-[#B0B3B8]'
                      }`}
                    >
                      <Lock className="h-3 w-3" />
                      <span>Contacts</span>
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={
                    isSubmitting || isUploading || (!caption.trim() && !photoUrl)
                  }
                  className="rounded-xl bg-[#0084FF] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0073E6] disabled:opacity-45"
                >
                  {isSubmitting ? 'Posting...' : 'Post'}
                </button>
              </div>
            </div>
          </div>
        </form>

        <button type="button" onClick={onStartLive} className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300"><Radio className="h-4 w-4" /> Go Live</button>

        {/* Public live streams appear in the News Feed, not a separate destination. */}
        {liveRooms.map((room) => (
          <article key={`live-${room.id}`} className="overflow-hidden rounded-2xl border border-rose-200 bg-white shadow-xs dark:border-rose-900 dark:bg-[#242526]">
            <div className="flex items-center justify-between gap-3 p-4">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar name={room.hostName} src={usersById[room.hostId]?.avatarUrl} accentColor={usersById[room.hostId]?.accentColor} size="md" />
                <div className="min-w-0"><p className="truncate font-semibold text-[#050505] dark:text-[#E4E6EB]">{room.hostName}</p><p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">is live now · {room.viewerIds.length} watching</p></div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-600 px-2.5 py-1 text-xs font-bold text-white"><span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" /> LIVE</span>
            </div>
            <div className="px-4 pb-4"><h2 className="mb-3 text-base font-semibold text-[#050505] dark:text-[#E4E6EB]">{room.title}</h2><div className="flex flex-wrap items-center gap-2">{room.hostId === currentUser.id ? <span className="flex-1 rounded-xl bg-rose-50 px-4 py-2.5 text-center text-sm font-semibold text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">You are hosting</span> : room.viewerIds.includes(currentUser.id) ? <span className="flex-1 rounded-xl bg-emerald-50 px-4 py-2.5 text-center text-sm font-semibold text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300">You are watching</span> : <button type="button" onClick={() => sendLiveEvent({ type: 'live:join', payload: { roomId: room.id } })} disabled={room.viewerIds.length >= 3} className="flex-1 rounded-xl bg-[#0084FF] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0073E6] disabled:opacity-50">{room.viewerIds.length >= 3 ? 'Live is full' : 'Watch Live'}</button>}<button type="button" onClick={() => sendLiveEvent({ type: 'live:react', payload: { roomId: room.id, emoji: '❤️' } })} className="rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-[#3A3B3C]">❤️ {room.reactionUserIds?.['❤️']?.length ?? 0}</button><button type="button" onClick={() => { const text = liveCommentDrafts[room.id]?.trim(); if (text) { sendLiveEvent({ type: 'live:comment', payload: { roomId: room.id, text } }); setLiveCommentDrafts((prev) => ({ ...prev, [room.id]: '' })); } }} className="rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-[#3A3B3C]">Comment</button><button type="button" onClick={() => { const share = navigator.share?.({ title: room.title, text: `${room.hostName} is live on Chatter`, url: window.location.href }); if (share) void share.catch(() => undefined); else void navigator.clipboard?.writeText(window.location.href); }} className="rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-[#3A3B3C]"><Share2 className="inline h-4 w-4" /> Share</button></div><input value={liveCommentDrafts[room.id] ?? ''} maxLength={240} onChange={(e) => setLiveCommentDrafts((prev) => ({ ...prev, [room.id]: e.target.value }))} placeholder="Comment on this live…" className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-white" />{room.feedComments?.slice(-3).map((comment) => <p key={comment.id} className="mt-1 text-xs text-slate-600 dark:text-slate-300"><strong>{comment.userName}: </strong>{comment.text}</p>)}</div>
          </article>
        ))}

        {/* Feed Stream */}
        {visiblePosts.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-[#3A3B3C] dark:bg-[#242526]">
            <p className="font-display text-base font-bold text-[#050505] dark:text-[#E4E6EB]">
              No posts in your News Feed yet
            </p>
            <p className="mt-1 text-xs text-[#65676B] dark:text-[#B0B3B8]">
              Upload a photo or share an update above to start the stream.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {visiblePosts.map((post) => {
              const author = usersById[post.authorId];
              const isOnline = author
                ? author.showActiveStatus && onlineUserIds.has(author.id)
                : false;
              const isLikedByMe = post.likes.includes(currentUser.id);
              const commentsOpen =
                expandedComments[post.id] ?? post.comments.length > 0;
              const isAuthor = post.authorId === currentUser.id;
              const canDelete = isAuthor || currentUser.appRole === 'admin';
              const isEditing = editingPostId === post.id;

              return (
                <article
                  key={post.id}
                  className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-[#3A3B3C] dark:bg-[#242526]"
                >
                  {/* Author Header */}
                  <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-2">
                    <button
                      type="button"
                      onClick={() => author && onOpenUserProfile(author)}
                      className="flex min-w-0 items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-[#0084FF]"
                    >
                      <Avatar
                        name={author?.name ?? 'Member'}
                        src={author?.avatarUrl}
                        accentColor={author?.accentColor}
                        size="md"
                        isOnline={isOnline}
                      />
                      <div className="min-w-0">
                        <p className="truncate font-display text-[15px] font-bold text-[#050505] hover:underline dark:text-[#E4E6EB]">
                          {author?.name ?? 'Chatter Member'}
                        </p>
                        <p className="truncate text-xs text-[#65676B] tabular-nums dark:text-[#B0B3B8]">
                          {formatDividerTimestamp(post.createdAt)}
                          {post.locationTag ? ` · ${post.locationTag}` : ''}
                          {post.audience === 'contacts' ? ' · Contacts only' : ''}
                          {post.editedAt ? ' · Edited' : ''}
                        </p>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      {isAuthor && !isEditing && (
                        <button
                          type="button"
                          onClick={() => startEditing(post)}
                          aria-label={`Edit post`}
                          className="flex h-8 w-8 items-center justify-center rounded-full text-[#65676B] hover:bg-[#F0F2F5] hover:text-[#050505] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      )}
                      {!isAuthor && (
                        <button
                          type="button"
                          onClick={() => onReportPost(post)}
                          aria-label={`Report post by ${author?.name ?? 'member'}`}
                          className="flex h-8 w-8 items-center justify-center rounded-full text-[#65676B] hover:bg-[#F0F2F5] hover:text-[#DC2626] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
                        >
                          <Flag className="h-4 w-4" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void onDeletePost(post.id)}
                          aria-label={`Delete post by ${author?.name ?? 'member'}`}
                          className="flex h-8 w-8 items-center justify-center rounded-full text-[#65676B] hover:bg-[#F0F2F5] hover:text-[#E11D48] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Caption or Inline Edit Form */}
                  {isEditing ? (
                    <form
                      onSubmit={(e) => void handleSaveEdit(post.id, e)}
                      className="space-y-2.5 px-4 py-2"
                    >
                      <textarea
                        rows={2}
                        value={editCaption}
                        onChange={(e) => setEditCaption(e.target.value)}
                        aria-label="Edit post caption"
                        className="w-full resize-none rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 text-sm text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={editLocation}
                            onChange={(e) => setEditLocation(e.target.value)}
                            placeholder="Location"
                            aria-label="Edit post location"
                            className="w-36 rounded-lg border border-slate-200 bg-[#F7F8FA] px-2.5 py-1.5 text-xs text-[#050505] dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                          />
                          <select
                            value={editAudience}
                            onChange={(e) =>
                              setEditAudience(e.target.value as PostAudience)
                            }
                            aria-label="Edit post audience"
                            className="rounded-lg border border-slate-200 bg-[#F7F8FA] px-2.5 py-1.5 text-xs text-[#050505] dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                          >
                            <option value="public">Everyone</option>
                            <option value="contacts">Contacts only</option>
                          </select>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingPostId(null)}
                            className="rounded-lg px-3 py-1.5 text-xs font-semibold text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={isSavingEdit}
                            className="rounded-lg bg-[#0084FF] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0073E6] disabled:opacity-50"
                          >
                            {isSavingEdit ? 'Saving...' : 'Save changes'}
                          </button>
                        </div>
                      </div>
                    </form>
                  ) : (
                    post.text && (
                      <div className="px-4 py-2 text-[15px] leading-relaxed whitespace-pre-wrap text-[#050505] dark:text-[#E4E6EB]">
                        <RichMessageText text={post.text} showLinkPreview />
                      </div>
                    )
                  )}

                  {/* Photo */}
                  {post.imageUrl && (
                    <div className="mt-1 bg-slate-100 dark:bg-[#18191A]">
                      {failedImages[post.id] ? (
                        <div className="flex h-48 items-center justify-center text-xs text-[#65676B] dark:text-[#B0B3B8]">
                          Photo unavailable
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenImageLightbox({
                              id: post.id,
                              conversationId: 'feed',
                              senderId: post.authorId,
                              text: post.text,
                              imageUrl: post.imageUrl,
                              imageCaption: post.text || post.locationTag,
                              createdAt: post.createdAt,
                              reactions: [],
                              readBy: [],
                            })
                          }
                          aria-label={`View photo posted by ${author?.name ?? 'member'}`}
                          className="block w-full overflow-hidden focus-visible:outline-2 focus-visible:outline-[#0084FF]"
                        >
                          <img
                            src={post.imageUrl}
                            alt={post.text || `Photo by ${author?.name ?? 'member'}`}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedImages((prev) => ({
                                ...prev,
                                [post.id]: true,
                              }))
                            }
                            loading="lazy"
                            decoding="async"
                            className="max-h-[560px] w-full object-cover"
                          />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Stats & Actions */}
                  <div className="px-4 pt-2.5 pb-3">
                    <div className="flex items-center justify-between text-xs text-[#65676B] tabular-nums dark:text-[#B0B3B8]">
                      <span>
                        {post.likes.length}{' '}
                        {post.likes.length === 1 ? 'like' : 'likes'}
                      </span>
                      <span>
                        {post.comments.length}{' '}
                        {post.comments.length === 1 ? 'comment' : 'comments'}
                      </span>
                    </div>

                    <div className="mt-2 flex items-center gap-2 border-t border-slate-200 pt-2 dark:border-[#3A3B3C]">
                      <button
                        type="button"
                        onClick={() => void onToggleLike(post.id)}
                        aria-pressed={isLikedByMe}
                        className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2 text-xs font-semibold transition-colors ${
                          isLikedByMe
                            ? 'bg-[#E7F3FF] text-[#0084FF] dark:bg-[#0084FF]/20 dark:text-[#4599FF]'
                            : 'text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]'
                        }`}
                      >
                        <Heart
                          className={`h-4 w-4 ${isLikedByMe ? 'fill-current' : ''}`}
                        />
                        <span>{isLikedByMe ? 'Liked' : 'Like'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedComments((prev) => ({
                            ...prev,
                            [post.id]: !commentsOpen,
                          }))
                        }
                        className="flex flex-1 items-center justify-center gap-2 rounded-xl py-2 text-xs font-semibold text-[#65676B] transition-colors hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
                      >
                        <MessageSquare className="h-4 w-4" />
                        <span>Comment</span>
                      </button>
                    </div>

                    {/* Comments Thread */}
                    {commentsOpen && (
                      <div className="mt-3 space-y-2.5 border-t border-slate-200 pt-3 dark:border-[#3A3B3C]">
                        {post.comments.map((comment) => {
                          const cAuthor = usersById[comment.authorId];
                          return (
                            <div key={comment.id} className="flex items-start gap-2">
                              <Avatar
                                name={cAuthor?.name ?? 'Member'}
                                src={cAuthor?.avatarUrl}
                                accentColor={cAuthor?.accentColor}
                                size="sm"
                              />
                              <div className="rounded-2xl bg-[#F0F2F5] px-3 py-2 text-xs dark:bg-[#3A3B3C]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    cAuthor && onOpenUserProfile(cAuthor)
                                  }
                                  className="font-semibold text-[#050505] hover:underline dark:text-[#E4E6EB]"
                                >
                                  {cAuthor?.name ?? 'Member'}
                                </button>
                                <p className="mt-0.5 text-[#050505] dark:text-[#E4E6EB]">
                                  <RichMessageText
                                    text={comment.text}
                                    showLinkPreview={false}
                                  />
                                </p>
                              </div>
                            </div>
                          );
                        })}

                        <form
                          onSubmit={(e) => void handleCommentSubmit(post.id, e)}
                          className="flex items-center gap-2 pt-1"
                        >
                          <Avatar
                            name={currentUser.name}
                            src={currentUser.avatarUrl}
                            accentColor={currentUser.accentColor}
                            size="sm"
                          />
                          <input
                            type="text"
                            value={commentDrafts[post.id] ?? ''}
                            onChange={(e) =>
                              setCommentDrafts((prev) => ({
                                ...prev,
                                [post.id]: e.target.value,
                              }))
                            }
                            placeholder="Write a comment..."
                            aria-label={`Comment on ${author?.name ?? 'post'}`}
                            className="flex-1 rounded-full bg-[#F0F2F5] px-3.5 py-1.5 text-xs text-[#050505] placeholder-[#65676B] focus:bg-white focus:ring-2 focus:ring-[#0084FF] focus:outline-none dark:bg-[#3A3B3C] dark:text-[#E4E6EB] dark:placeholder-[#B0B3B8]"
                          />
                          <button
                            type="submit"
                            aria-label="Send comment"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#0084FF] hover:bg-[#F0F2F5] dark:text-[#4599FF] dark:hover:bg-[#3A3B3C]"
                          >
                            <Send className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
