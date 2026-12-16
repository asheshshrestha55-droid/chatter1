import { Check, Search, Users, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import type { UserProfile } from '../shared/types';
import { Avatar } from './Avatar';

interface NewConversationModalProps {
  users: UserProfile[];
  onlineUserIds: Set<string>;
  currentUserId: string;
  onClose: () => void;
  onCreateConversation: (participantIds: string[], title?: string) => Promise<void>;
}

export function NewConversationModal({
  users,
  onlineUserIds,
  currentUserId,
  onClose,
  onCreateConversation,
}: NewConversationModalProps) {
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [groupTitle, setGroupTitle] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const otherUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users
      .filter((u) => u.id !== currentUserId)
      .filter(
        (u) =>
          !q ||
          u.name.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q)
      );
  }, [users, currentUserId, query]);

  const toggleUser = (userId: string) => {
    setSelectedIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0) {
      setErrorMsg('Select at least one person to message.');
      return;
    }
    setErrorMsg(null);
    setIsCreating(true);
    try {
      await onCreateConversation(
        [currentUserId, ...selectedIds],
        selectedIds.length > 1 ? groupTitle.trim() || undefined : undefined
      );
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to start conversation.'
      );
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-chat-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-[#3A3B3C] dark:bg-[#242526]"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-[#3A3B3C]">
          <h2
            id="new-chat-title"
            className="font-display text-lg font-bold text-[#050505] dark:text-[#E4E6EB]"
          >
            New message
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close new message dialog"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="space-y-3 border-b border-slate-200 px-5 py-3 dark:border-[#3A3B3C]">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#65676B] dark:text-[#B0B3B8]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search contacts by name or username..."
                aria-label="Search contacts"
                className="w-full rounded-xl bg-[#F0F2F5] py-2 pr-3 pl-9 text-sm text-[#050505] placeholder-[#65676B] focus:ring-2 focus:ring-[#0084FF] focus:outline-none dark:bg-[#3A3B3C] dark:text-[#E4E6EB] dark:placeholder-[#B0B3B8]"
              />
            </div>

            {selectedIds.length > 1 && (
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 shrink-0 text-[#0084FF]" />
                <input
                  type="text"
                  value={groupTitle}
                  onChange={(e) => setGroupTitle(e.target.value)}
                  placeholder="Group chat name (optional)..."
                  aria-label="Group chat name"
                  className="w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-1.5 text-sm text-[#050505] focus:border-[#0084FF] focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                />
              </div>
            )}

            {errorMsg && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {errorMsg}
              </p>
            )}
          </div>

          <div className="chat-scroll flex-1 overflow-y-auto p-3">
            {otherUsers.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#65676B] dark:text-[#B0B3B8]">
                No contacts found.
              </p>
            ) : (
              <ul className="space-y-1">
                {otherUsers.map((person) => {
                  const selected = selectedIds.includes(person.id);
                  const isOnline =
                    person.showActiveStatus && onlineUserIds.has(person.id);
                  return (
                    <li key={person.id}>
                      <button
                        type="button"
                        onClick={() => toggleUser(person.id)}
                        aria-pressed={selected}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                          selected
                            ? 'bg-[#E7F3FF] dark:bg-[#0084FF]/20'
                            : 'hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <Avatar
                            name={person.name}
                            src={person.avatarUrl}
                            accentColor={person.accentColor}
                            size="sm"
                            isOnline={isOnline}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[#050505] dark:text-[#E4E6EB]">
                              {person.name}
                            </p>
                            <p className="truncate text-xs text-[#65676B] dark:text-[#B0B3B8]">
                              @{person.username} · {person.role}
                            </p>
                          </div>
                        </div>

                        <span
                          aria-hidden="true"
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                            selected
                              ? 'border-[#0084FF] bg-[#0084FF] text-white'
                              : 'border-slate-300 dark:border-[#4E4F50]'
                          }`}
                        >
                          {selected && <Check className="h-3 w-3" />}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 dark:border-[#3A3B3C]">
            <span className="text-xs text-[#65676B] tabular-nums dark:text-[#B0B3B8]">
              {selectedIds.length === 0
                ? 'Select 1 for direct or 2+ for group'
                : `${selectedIds.length} selected`}
            </span>
            <button
              type="submit"
              disabled={selectedIds.length === 0 || isCreating}
              className="rounded-xl bg-[#0084FF] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0073E6] disabled:opacity-40"
            >
              {isCreating
                ? 'Starting...'
                : selectedIds.length > 1
                  ? 'Create group'
                  : 'Start chat'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
