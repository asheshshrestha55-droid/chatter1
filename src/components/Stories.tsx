import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, Eye, ImagePlus, Plus, Send, X } from 'lucide-react';
import type { StoryPost, UserProfile } from '../shared/types';
import { uploadImageFile } from '../utils/imageResize';
import { Avatar } from './Avatar';

interface StoriesProps {
  authToken: string;
  currentUser: UserProfile;
  usersById: Record<string, UserProfile>;
  onSendReply: (recipientId: string, text: string) => Promise<void>;
}

export function Stories({ authToken, currentUser, usersById, onSendReply }: StoriesProps) {
  const [stories, setStories] = useState<StoryPost[]>([]);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [replyDraft, setReplyDraft] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadStories = useCallback(async () => {
    try {
      const response = await fetch('/api/stories', { headers: { Authorization: `Bearer ${authToken}` } });
      const payload = await response.json() as { stories?: StoryPost[]; error?: string };
      if (!response.ok) throw new Error(payload.error ?? 'Could not load stories.');
      setStories(payload.stories ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load stories.');
    }
  }, [authToken]);

  useEffect(() => { void loadStories(); }, [loadStories]);

  const createStory = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const imageUrl = await uploadImageFile(file, 1600, authToken);
      const response = await fetch('/api/stories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ imageUrl }),
      });
      const payload = await response.json() as { story?: StoryPost; error?: string };
      if (!response.ok || !payload.story) throw new Error(payload.error ?? 'Could not publish story.');
      await loadStories();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish story.');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const openStory = async (index: number) => {
    setActiveIndex(index);
    const story = stories[index];
    if (!story || story.authorId === currentUser.id || story.viewerIds.includes(currentUser.id)) return;
    try {
      await fetch(`/api/stories/${encodeURIComponent(story.id)}/view`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      setStories(prev => prev.map(item => item.id === story.id
        ? { ...item, viewerIds: [...item.viewerIds, currentUser.id] } : item));
    } catch { /* Viewing the story remains available if the view receipt fails. */ }
  };


  const reactToStory = async (story: StoryPost, emoji: string) => {
    try {
      const response = await fetch('/api/stories/' + encodeURIComponent(story.id) + '/react', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + authToken },
        body: JSON.stringify({ emoji }),
      });
      const payload = await response.json() as { story?: StoryPost; error?: string };
      if (!response.ok || !payload.story) throw new Error(payload.error ?? 'Could not react to story.');
      setStories(prev => prev.map(item => item.id === story.id ? payload.story! : item));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not react to story.');
    }
  };

  const sendStoryReply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeStory || activeStory.authorId === currentUser.id || !replyDraft.trim() || sendingReply) return;
    setSendingReply(true);
    try {
      await onSendReply(activeStory.authorId, 'Replied to your My Day: ' + replyDraft.trim());
      setReplyDraft('');
      setActiveIndex(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send story reply.');
    } finally {
      setSendingReply(false);
    }
  };

  const activeStory = activeIndex === null ? null : stories[activeIndex];
  const activeAuthor = activeStory ? usersById[activeStory.authorId] : undefined;
  const ownStory = stories.find(story => story.authorId === currentUser.id);

  return (
    <section className="w-full bg-white px-4 py-5 dark:bg-[#242526]">
      <div className="mx-auto max-w-5xl">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-[#050505] dark:text-[#E4E6EB]">Stories</h2>
            <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">Photos disappear after 24 hours.</p>
          </div>
          <label className={`flex cursor-pointer items-center gap-2 rounded-full bg-[#0084FF] px-3 py-2 text-xs font-semibold text-white ${busy ? 'opacity-60' : ''}`}>
            <ImagePlus className="h-4 w-4" /> {busy ? 'Uploading…' : 'Add story'}
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" disabled={busy} onChange={event => void createStory(event.target.files?.[0])} />
          </label>
        </div>
        {error && <p role="alert" className="mb-2 text-xs text-red-600">{error}</p>}
        <div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:none]">
          <button type="button" onClick={() => ownStory ? void openStory(stories.findIndex(item => item.id === ownStory.id)) : fileRef.current?.click()} className="relative h-40 w-28 shrink-0 overflow-hidden rounded-2xl bg-gradient-to-br from-[#dbeafe] via-[#f5d0fe] to-[#fce7f3] text-left shadow-sm ring-1 ring-black/5 dark:from-[#263b59] dark:via-[#49314f] dark:to-[#57344a]">
            {ownStory && <img src={ownStory.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />}
            <span className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-black/10" />
            <span className="absolute left-2.5 top-2.5 rounded-full border-2 border-white p-0.5 shadow"><Avatar name={currentUser.name} src={currentUser.avatarUrl} size="sm" /></span>
            <span className="absolute bottom-2.5 left-2.5 right-2.5 text-xs font-bold text-white">{ownStory ? 'Your story' : 'Add to story'}</span>
            {!ownStory && <span className="absolute bottom-7 left-2.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#0084FF] text-white"><Plus className="h-4 w-4" /></span>}
          </button>
          {stories.map((story, index) => {
            if (story.authorId === currentUser.id) return null;
            const author = usersById[story.authorId];
            if (!author) return null;
            const viewed = story.viewerIds.includes(currentUser.id);
            return (
              <button key={story.id} type="button" onClick={() => void openStory(index)} className="relative h-40 w-28 shrink-0 overflow-hidden rounded-2xl bg-[#303030] text-left shadow-sm ring-1 ring-black/5">
                <img src={story.imageUrl} alt={`Story by ${author.name}`} className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 hover:scale-105" />
                <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-black/25" />
                <span className={`absolute left-2 top-2 rounded-full p-[2px] ${viewed ? 'bg-white/60' : 'bg-gradient-to-tr from-amber-400 via-pink-500 to-violet-600'}`}>
                  <span className="block rounded-full border-2 border-white"><Avatar name={author.name} src={author.avatarUrl} size="sm" /></span>
                </span>
                <span className="absolute bottom-2.5 left-2 right-2 line-clamp-2 text-xs font-bold text-white">{author.name}</span>
              </button>
            );
          })}
        </div>
      </div>
      {activeStory && (
        <div role="dialog" aria-modal="true" aria-label="Story viewer" className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-3">
          <button type="button" aria-label="Close story" onClick={() => setActiveIndex(null)} className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white"><X className="h-6 w-6" /></button>
          <button type="button" aria-label="Previous story" onClick={() => setActiveIndex(index => index === null ? null : Math.max(0, index - 1))} className="rounded-full p-2 text-white disabled:opacity-30" disabled={activeIndex === 0}><ChevronLeft className="h-8 w-8" /></button>
          <div className="relative flex h-[82vh] max-h-[760px] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-[#151515]">
            <img src={activeStory.imageUrl} alt="Story" className="h-full w-full object-contain" />
            <div className="absolute left-4 right-4 top-4 flex items-center gap-2 text-white drop-shadow">
              <Avatar name={activeAuthor?.name ?? 'Member'} src={activeAuthor?.avatarUrl} size="sm" />
              <span className="text-sm font-semibold">{activeAuthor?.name ?? 'Member'}</span>
              <span className="ml-auto text-xs">24h story</span>
            </div>
            {activeStory.authorId === currentUser.id ? (
              <div className="absolute inset-x-3 bottom-3 rounded-2xl bg-black/65 p-3 text-white">
                <div className="flex items-center gap-2 text-sm font-semibold"><Eye className="h-4 w-4" /> {activeStory.viewerIds.length} views · {(activeStory.reactions ?? []).length} reactions</div>
                <div className="mt-2 flex flex-wrap gap-2 text-xs">
                  {activeStory.viewerIds.map(id => <span key={id} className="rounded-full bg-white/15 px-2 py-1">{usersById[id]?.name ?? 'Viewer'}</span>)}
                  {(activeStory.reactions ?? []).map((reaction, index) => <span key={reaction.userId + '-' + index} className="rounded-full bg-white/15 px-2 py-1">{reaction.emoji} {usersById[reaction.userId]?.name ?? 'Member'}</span>)}
                </div>
              </div>
            ) : (
              <div className="absolute inset-x-3 bottom-3 rounded-2xl bg-black/70 p-3 text-white">
                <div className="mb-2 flex items-center justify-around">
                  {['❤️', '😂', '😮', '🔥', '👏'].map(emoji => (
                    <button key={emoji} type="button" onClick={() => void reactToStory(activeStory, emoji)} aria-label={'React ' + emoji} className={'rounded-full px-2 py-1 text-2xl hover:bg-white/15 ' + ((activeStory.reactions ?? []).some(item => item.userId === currentUser.id && item.emoji === emoji) ? 'bg-white/20' : '')}>{emoji}</button>
                  ))}
                </div>
                <form onSubmit={sendStoryReply} className="flex items-center gap-2">
                  <input value={replyDraft} onChange={event => setReplyDraft(event.target.value)} placeholder="Reply to their My Day…" maxLength={2000} aria-label="Reply to story" className="min-w-0 flex-1 rounded-full bg-white/15 px-4 py-2 text-sm text-white placeholder:text-white/65 outline-none focus:ring-2 focus:ring-white/70" />
                  <button type="submit" disabled={!replyDraft.trim() || sendingReply} aria-label="Send story reply" className="rounded-full bg-[#0084FF] p-2 text-white disabled:opacity-50"><Send className="h-4 w-4" /></button>
                </form>
                {(activeStory.reactions ?? []).length > 0 && <p className="mt-2 text-center text-xs text-white/75">{(activeStory.reactions ?? []).length} reactions</p>}
              </div>
            )}
          </div>
          <button type="button" aria-label="Next story" onClick={() => setActiveIndex(index => index === null ? null : Math.min(stories.length - 1, index + 1))} className="rounded-full p-2 text-white disabled:opacity-30" disabled={activeIndex === stories.length - 1}><ChevronRight className="h-8 w-8" /></button>
        </div>
      )}
    </section>
  );
}
