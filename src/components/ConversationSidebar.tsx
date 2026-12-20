import {
  Bell,
  BellOff,
  Image as ImageIcon,
  LogOut,
  MessageCircle,
  Menu,
  Pin,
  Moon,
  Newspaper,
  Search,
  Dices,
  SquarePen,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
  filterConversations,
  formatShortTimestamp,
  getConversationDisplay,
  getLatestMessageForConversation,
  getUnreadCount,
} from '../shared/chatLogic';
import type { Conversation, FriendRequest, Message, UserProfile } from '../shared/types';
import { Avatar, GroupAvatar } from './Avatar';
import type { NavTab } from './NavRail';
import { PWAInstallButton } from './PWAInstallButton';

interface ConversationSidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  users: UserProfile[];
  friendRequests: FriendRequest[];
  onSendFriendRequest: (userId: string) => Promise<void>;
  onSearchByEmail: (email: string) => Promise<UserProfile>;
  onRespondFriendRequest: (requestId: string, action: 'accept' | 'reject') => Promise<void>;
  usersById: Record<string, UserProfile>;
  conversations: Conversation[];
  messages: Message[];
  onlineUserIds: Set<string>;
  typingByConv: Record<string, string[]>;
  currentUser: UserProfile;
  selectedConversationId: string | null;
  onSelectConversation: (conversationId: string) => void;
  onStartDirectChat: (userId: string) => void;
  onOpenNewConversation: () => void;
  onOpenUserProfile: (user: UserProfile) => void;
  onOpenMyProfile: () => void;
  onSignOut: () => void;
  onOpenImageLightbox: (msg: Message) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  totalUnread: number;
  unreadNotifications: number;
  onOpenNotifications: () => void;
}

export function ConversationSidebar({
  activeTab,
  onSelectTab,
  users,
  friendRequests,
  onSendFriendRequest,
  onSearchByEmail,
  onRespondFriendRequest,
  usersById,
  conversations,
  messages,
  onlineUserIds,
  typingByConv,
  currentUser,
  selectedConversationId,
  onSelectConversation,
  onStartDirectChat,
  onOpenNewConversation,
  onOpenUserProfile,
  onOpenMyProfile,
  onSignOut,
  onOpenImageLightbox,
  isDark,
  onToggleTheme,
  totalUnread,
  unreadNotifications,
  onOpenNotifications,
}: ConversationSidebarProps) {
  const [pinnedVersion, setPinnedVersion] = useState(0);
  const pinnedConversationIds = useMemo(() => {
    try {
      const saved = localStorage.getItem('chatter:pinned:' + currentUser.id);
      return saved ? JSON.parse(saved) as string[] : [];
    } catch {
      return [];
    }
  }, [currentUser.id, pinnedVersion]);
  const togglePinnedConversation = (conversationId: string) => {
    const next = pinnedConversationIds.includes(conversationId)
      ? pinnedConversationIds.filter((id) => id !== conversationId)
      : [...pinnedConversationIds, conversationId];
    localStorage.setItem('chatter:pinned:' + currentUser.id, JSON.stringify(next));
    setPinnedVersion((version) => version + 1);
  };
  const [searchQuery, setSearchQuery] = useState('');
  const [emailSearchQuery, setEmailSearchQuery] = useState('');
  const [emailSearchResult, setEmailSearchResult] = useState<UserProfile | null>(null);
  const [emailSearchError, setEmailSearchError] = useState('');
  const [emailSearchLoading, setEmailSearchLoading] = useState(false);

  const handleEmailSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setEmailSearchError('');
    setEmailSearchResult(null);
    setEmailSearchLoading(true);
    try {
      const user = await onSearchByEmail(emailSearchQuery);
      setEmailSearchResult(user);
    } catch (error) {
      setEmailSearchError(error instanceof Error ? error.message : 'Email search failed.');
    } finally {
      setEmailSearchLoading(false);
    }
  };
  const [filterMode, setFilterMode] = useState<'all' | 'unread'>('all');
  const signOutDialog = useRef<HTMLDialogElement>(null);
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);

  const filteredConversations = useMemo(
    () =>
      filterConversations(
        conversations,
        messages,
        usersById,
        onlineUserIds,
        currentUser.id,
        searchQuery,
        filterMode
      ),
    [
      conversations,
      messages,
      usersById,
      onlineUserIds,
      currentUser.id,
      searchQuery,
      filterMode,
    ]
  );

  const acceptedContactIds = useMemo(() => new Set(friendRequests.filter((item) => item.status === 'accepted' && (item.senderId === currentUser.id || item.recipientId === currentUser.id)).map((item) => item.senderId === currentUser.id ? item.recipientId : item.senderId)), [friendRequests, currentUser.id]);
  const incomingRequests = useMemo(() => friendRequests.filter((item) => item.status === 'pending' && item.recipientId === currentUser.id), [friendRequests, currentUser.id]);
  const outgoingRequestIds = useMemo(() => new Set(friendRequests.filter((item) => item.status === 'pending' && item.senderId === currentUser.id).map((item) => item.recipientId)), [friendRequests, currentUser.id]);
  const otherUsers = useMemo(() => users.filter((u) => u.id !== currentUser.id), [users, currentUser.id]);
  const contactUsers = useMemo(() => otherUsers.filter((u) => acceptedContactIds.has(u.id)), [otherUsers, acceptedContactIds]);
  const filteredPeople = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = otherUsers.filter((u) => !acceptedContactIds.has(u.id) && (!q || u.name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q) || u.role.toLowerCase().includes(q) || u.location.toLowerCase().includes(q)));
    return [...list].sort((a, b) => {
      const aOnline = a.showActiveStatus && onlineUserIds.has(a.id) ? 1 : 0;
      const bOnline = b.showActiveStatus && onlineUserIds.has(b.id) ? 1 : 0;
      if (aOnline !== bOnline) return bOnline - aOnline;
      return b.lastSeenAt - a.lastSeenAt;
    });
  }, [otherUsers, acceptedContactIds, searchQuery, onlineUserIds]);

  const sharedMediaMessages = useMemo(() => {
    const allowedConvIds = new Set(
      conversations
        .filter((c) => c.participantIds.includes(currentUser.id))
        .map((c) => c.id)
    );
    return messages
      .filter((m) => m.imageUrl && allowedConvIds.has(m.conversationId))
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [conversations, messages, currentUser.id]);

  const headerTitle =
    activeTab === 'chats'
      ? 'Chatter'
      : activeTab === 'people'
        ? 'People'
        : activeTab === 'media'
          ? 'Shared media'
          : activeTab === 'feed'
            ? 'News Feed'
            : 'Admin';

  return (
    <aside
      aria-label="Conversations and directory"
      className="flex h-full w-full md:w-[348px] lg:w-[360px] shrink-0 flex-col border-r border-slate-200 bg-white dark:border-[#3A3B3C] dark:bg-[#242526]"
    >
      {/* Top Header */}
      <div className="mobile-header-safe relative flex items-center justify-between pb-2">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMyProfile}
            aria-label={`Edit profile for ${currentUser.name}`}
            className="md:hidden rounded-full focus-visible:outline-2 focus-visible:outline-[#0084FF]"
          >
            <Avatar
              name={currentUser.name}
              src={currentUser.avatarUrl}
              accentColor={currentUser.accentColor}
              size="sm"
              isOnline={currentUser.showActiveStatus}
            />
          </button>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#050505] dark:text-[#E4E6EB] truncate">
            {headerTitle}
          </h1>
        </div>

        <div className="relative shrink-0 md:hidden">
          <button
            type="button"
            onClick={() => setMobileActionsOpen((open) => !open)}
            aria-label="Open quick actions menu"
            aria-expanded={mobileActionsOpen}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F0F2F5] text-[#050505] transition-colors hover:bg-slate-200 dark:bg-[#3A3B3C] dark:text-[#E4E6EB]"
          >
            {mobileActionsOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          {mobileActionsOpen && (
            <>
              <button
                type="button"
                aria-label="Close quick actions menu"
                className="fixed inset-0 z-40 cursor-default"
                onClick={() => setMobileActionsOpen(false)}
              />
              <div className="absolute right-0 top-12 z-50 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl dark:border-[#3A3B3C] dark:bg-[#242526]">
                <div className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-[#65676B] dark:text-[#B0B3B8]">Quick actions</div>
                <div className="px-2 py-1"><PWAInstallButton variant="compact" /></div>
                <button
                  type="button"
                  onClick={() => { setMobileActionsOpen(false); onOpenNotifications(); }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-[#050505] hover:bg-slate-100 dark:text-[#E4E6EB] dark:hover:bg-[#3A3B3C]"
                >
                  <span className="relative"><Bell className="h-5 w-5" />{unreadNotifications > 0 && <span className="absolute -right-2 -top-2 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#DC2626] px-1 text-[10px] font-bold text-white">{unreadNotifications > 9 ? '9+' : unreadNotifications}</span>}</span>
                  Notifications
                </button>
                <button
                  type="button"
                  onClick={() => { setMobileActionsOpen(false); signOutDialog.current?.showModal(); }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-[#050505] hover:bg-slate-100 dark:text-[#E4E6EB] dark:hover:bg-[#3A3B3C]"
                >
                  <LogOut className="h-5 w-5" />Sign out of this device
                </button>
                <button
                  type="button"
                  onClick={() => { setMobileActionsOpen(false); onToggleTheme(); }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-[#050505] hover:bg-slate-100 dark:text-[#E4E6EB] dark:hover:bg-[#3A3B3C]"
                >
                  {isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}{isDark ? 'Light appearance' : 'Dark appearance'}
                </button>
                <button
                  type="button"
                  onClick={() => { setMobileActionsOpen(false); onOpenNewConversation(); }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-[#050505] hover:bg-slate-100 dark:text-[#E4E6EB] dark:hover:bg-[#3A3B3C]"
                >
                  <SquarePen className="h-5 w-5" />New message
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Search Bar */}
      {(activeTab === 'chats' || activeTab === 'people') && (
        <div className="px-4 py-2">
          <div className="relative flex items-center">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#65676B] dark:text-[#B0B3B8]"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                activeTab === 'chats' ? 'Search Chatter' : 'Search people'
              }
              aria-label={
                activeTab === 'chats' ? 'Search conversations' : 'Search people'
              }
              className="w-full rounded-full bg-[#F0F2F5] py-2 pr-9 pl-10 text-base sm:text-sm text-[#050505] placeholder-[#65676B] transition-colors focus:bg-white focus:ring-2 focus:ring-[#0084FF] focus:outline-none dark:bg-[#3A3B3C] dark:text-[#E4E6EB] dark:placeholder-[#B0B3B8] dark:focus:bg-[#242526]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 flex h-6 w-6 items-center justify-center rounded-full text-[#65676B] hover:bg-slate-200 dark:text-[#B0B3B8] dark:hover:bg-[#4E4F50]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Segmented Filter Tabs (Chats) */}
      {activeTab === 'chats' && (
        <div className="flex items-center gap-1.5 px-4 pt-1 pb-2">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            aria-pressed={filterMode === 'all'}
            className={`whitespace-nowrap shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#0084FF] ${
              filterMode === 'all'
                ? 'bg-[#E7F3FF] text-[#0084FF] dark:bg-[#0084FF]/20 dark:text-[#4599FF]'
                : 'text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]'
            }`}
          >
            Inbox
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('unread')}
            aria-pressed={filterMode === 'unread'}
            className={`whitespace-nowrap shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors tabular-nums focus-visible:outline-2 focus-visible:outline-[#0084FF] ${
              filterMode === 'unread'
                ? 'bg-[#E7F3FF] text-[#0084FF] dark:bg-[#0084FF]/20 dark:text-[#4599FF]'
                : 'text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]'
            }`}
          >
            Unread{totalUnread > 0 ? ` (${totalUnread})` : ''}
          </button>
        </div>
      )}

      {/* Main Scrollable Content */}
      <div className="chat-scroll flex-1 overflow-y-auto px-2 pb-2">
        {activeTab === 'chats' && (
          <>
            {!searchQuery && filterMode === 'all' && contactUsers.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto px-2 pt-1 pb-3">
                {contactUsers.slice(0, 6).map((person) => {
                  const isOnline =
                    person.showActiveStatus && onlineUserIds.has(person.id);
                  return (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => onStartDirectChat(person.id)}
                      aria-label={`Chat with ${person.name}`}
                      className="flex w-14 shrink-0 flex-col items-center gap-1 rounded-xl p-1 transition-colors hover:bg-[#F0F2F5] focus-visible:outline-2 focus-visible:outline-[#0084FF] dark:hover:bg-[#3A3B3C]"
                    >
                      <Avatar
                        name={person.name}
                        src={person.avatarUrl}
                        accentColor={person.accentColor}
                        size="md"
                        isOnline={isOnline}
                      />
                      <span className="w-full truncate text-center text-[11px] font-medium text-[#050505] dark:text-[#E4E6EB]">
                        {person.name.split(' ')[0]}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {filteredConversations.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                <p className="text-sm font-semibold text-[#050505] dark:text-[#E4E6EB]">
                  {filterMode === 'unread'
                    ? 'All caught up'
                    : searchQuery
                      ? 'No matching conversations'
                      : 'No conversations yet'}
                </p>
                <p className="mt-1 text-xs text-[#65676B] dark:text-[#B0B3B8]">
                  {filterMode === 'unread'
                    ? 'You have read all incoming messages.'
                    : 'Start a new conversation to message someone in real time.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    if (filterMode === 'unread') {
                      setFilterMode('all');
                    } else if (searchQuery) {
                      setSearchQuery('');
                    } else {
                      onOpenNewConversation();
                    }
                  }}
                  className="mt-4 rounded-lg bg-[#0084FF] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0073E6] focus-visible:outline-2 focus-visible:outline-[#0084FF]"
                >
                  {filterMode === 'unread'
                    ? 'Show all chats'
                    : searchQuery
                      ? 'Clear search'
                      : 'New message'}
                </button>
              </div>
            ) : (
              <ul className="space-y-0.5" role="list">
                {[...filteredConversations].sort((a, b) => Number(pinnedConversationIds.includes(b.id)) - Number(pinnedConversationIds.includes(a.id))).map((conv) => {
                  const display = getConversationDisplay(
                    conv,
                    currentUser.id,
                    usersById,
                    onlineUserIds
                  );
                  const latest = getLatestMessageForConversation(conv.id, messages);
                  const unreadCount = getUnreadCount(
                    conv.id,
                    messages,
                    currentUser.id
                  );
                  const isSelected = conv.id === selectedConversationId;
                  const isPinned = pinnedConversationIds.includes(conv.id);
                  const isMuted = conv.mutedBy.includes(currentUser.id);
                  const typingUsers = (typingByConv[conv.id] ?? []).filter(
                    (id) => id !== currentUser.id
                  );

                  let snippet = 'No messages yet';
                  if (typingUsers.length > 0) {
                    const typerName =
                      usersById[typingUsers[0]]?.name.split(' ')[0] ?? 'Someone';
                    snippet = `${typerName} is typing...`;
                  } else if (latest) {
                    const prefix =
                      latest.senderId === currentUser.id
                        ? 'You: '
                        : conv.type === 'group'
                          ? `${usersById[latest.senderId]?.name.split(' ')[0] ?? 'Member'}: `
                          : '';
                    if (latest.isDeleted) {
                      snippet = `${prefix}Message unsent`;
                    } else if (latest.imageUrl && !latest.text) {
                      snippet = `${prefix}Sent a photo`;
                    } else if (latest.imageUrl && latest.text) {
                      snippet = `${prefix}📷 ${latest.text}`;
                    } else {
                      snippet = `${prefix}${latest.text}`;
                    }
                  }

                  const groupParticipants = conv.participantIds
                    .filter((id) => id !== currentUser.id)
                    .map((id) => usersById[id])
                    .filter((u): u is UserProfile => Boolean(u));

                  return (
                    <li key={conv.id}>
                      <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onSelectConversation(conv.id)}
                        aria-label={`Open conversation with ${display.title}${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
                        aria-current={isSelected ? 'true' : undefined}
                        className={`flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#0084FF] ${
                          isSelected
                            ? 'bg-[#E7F3FF] dark:bg-[#0084FF]/15'
                            : 'hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]/70'
                        }`}
                      >
                        {conv.type === 'group' ? (
                          <GroupAvatar
                            participants={groupParticipants}
                            size="md"
                            isOnline={display.isOnline}
                          />
                        ) : (
                          <Avatar
                            name={display.title}
                            src={display.primaryUser?.avatarUrl}
                            accentColor={display.primaryUser?.accentColor}
                            size="md"
                            isOnline={display.isOnline}
                          />
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`truncate text-[15px] leading-snug ${
                                unreadCount > 0
                                  ? 'font-bold text-[#050505] dark:text-white'
                                  : 'font-medium text-[#050505] dark:text-[#E4E6EB]'
                              }`}
                            >
                              {display.title}
                            </span>
                            <span className="shrink-0 text-xs text-[#65676B] tabular-nums dark:text-[#B0B3B8]">
                              {latest
                                ? formatShortTimestamp(latest.createdAt)
                                : formatShortTimestamp(conv.updatedAt)}
                            </span>
                          </div>

                          <div className="mt-0.5 flex items-center justify-between gap-2">
                            <span
                              className={`truncate text-[13px] ${
                                typingUsers.length > 0
                                  ? 'font-medium text-[#0084FF] dark:text-[#4599FF]'
                                  : unreadCount > 0
                                    ? 'font-semibold text-[#050505] dark:text-[#E4E6EB]'
                                    : 'text-[#65676B] dark:text-[#B0B3B8]'
                              }`}
                            >
                              {snippet}
                            </span>

                            <span className="flex shrink-0 items-center gap-1.5">
                              {isMuted && (
                                <BellOff
                                  aria-label="Muted"
                                  className="h-3.5 w-3.5 text-[#65676B] dark:text-[#B0B3B8]"
                                />
                              )}
                              {unreadCount > 0 && (
                                <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#0084FF] px-1.5 text-[11px] font-semibold text-white tabular-nums">
                                  {unreadCount}
                                </span>
                              )}
                            </span>
                          </div>
                        </div>
                      </button>
                      <button type="button" onClick={() => togglePinnedConversation(conv.id)} aria-label={isPinned ? 'Unpin ' + display.title : 'Pin ' + display.title} aria-pressed={isPinned} title={isPinned ? 'Unpin chat' : 'Pin chat'} className={'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ' + (isPinned ? 'text-[#0084FF] bg-[#E7F3FF] dark:bg-[#0084FF]/20' : 'text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]')}>
                        <Pin className="h-4 w-4" />
                      </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}

        {/* People Directory Tab */}
        {activeTab === 'people' && (
          <div className="space-y-4 px-1 pt-2">
            {incomingRequests.length > 0 && <section className="space-y-2">
              <h2 className="px-2 text-sm font-bold text-[#050505] dark:text-[#E4E6EB]">Contact requests ({incomingRequests.length})</h2>
              {incomingRequests.map((request) => {
                const person = usersById[request.senderId];
                if (!person) return null;
                return <div key={request.id} className="flex items-center gap-2 rounded-xl bg-[#F0F2F5] p-2 dark:bg-[#3A3B3C]">
                  <Avatar name={person.name} src={person.avatarUrl} accentColor={person.accentColor} size="md" />
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-[#050505] dark:text-[#E4E6EB]">{person.name}</p><p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">@{person.username}</p></div>
                  <button type="button" onClick={() => void onRespondFriendRequest(request.id, 'accept')} className="rounded-lg bg-[#0084FF] px-3 py-1.5 text-xs font-semibold text-white">Accept</button>
                  <button type="button" onClick={() => void onRespondFriendRequest(request.id, 'reject')} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-[#65676B] dark:text-[#B0B3B8]">Reject</button>
                </div>;
              })}
            </section>}
            <section className="space-y-2">
              <h2 className="px-2 text-sm font-bold text-[#050505] dark:text-[#E4E6EB]">My contacts ({contactUsers.length})</h2>
              {contactUsers.length === 0 ? <p className="px-3 py-3 text-xs text-[#65676B] dark:text-[#B0B3B8]">No contacts yet. Send a request to someone below.</p> : contactUsers.map((person) => <div key={person.id} className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2.5 hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]/70">
                <button type="button" onClick={() => onOpenUserProfile(person)} className="flex min-w-0 flex-1 items-center gap-3 text-left"><Avatar name={person.name} src={person.avatarUrl} accentColor={person.accentColor} size="md" isOnline={person.showActiveStatus && onlineUserIds.has(person.id)} /><span className="min-w-0"><span className="block truncate text-sm font-semibold text-[#050505] dark:text-[#E4E6EB]">{person.name}</span><span className="block truncate text-xs text-[#65676B] dark:text-[#B0B3B8]">@{person.username}</span></span></button>
                <button type="button" onClick={() => onStartDirectChat(person.id)} className="rounded-lg bg-[#E7F3FF] px-3 py-1.5 text-xs font-semibold text-[#0084FF] dark:bg-[#0084FF]/20 dark:text-[#4599FF]">Message</button>
              </div>)}
            </section>
            <section className="space-y-2">
              <h2 className="px-2 text-sm font-bold text-[#050505] dark:text-[#E4E6EB]">Discover people</h2>
              <p className="px-2 text-xs text-[#65676B] dark:text-[#B0B3B8]">Send a request. People become contacts only after they accept.</p>
              <form onSubmit={(event) => void handleEmailSearch(event)} className="mx-2 space-y-2 rounded-xl border border-slate-200 p-3 dark:border-[#3A3B3C]">
                <label htmlFor="people-email-search" className="block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]">Find someone by email</label>
                <div className="flex gap-2">
                  <input
                    id="people-email-search"
                    type="email"
                    required
                    value={emailSearchQuery}
                    onChange={(event) => { setEmailSearchQuery(event.target.value); setEmailSearchResult(null); setEmailSearchError(''); }}
                    placeholder="Enter their email address"
                    className="min-w-0 flex-1 rounded-lg bg-[#F0F2F5] px-3 py-2 text-sm text-[#050505] outline-none focus:ring-2 focus:ring-[#0084FF] dark:bg-[#3A3B3C] dark:text-[#E4E6EB]"
                  />
                  <button type="submit" disabled={emailSearchLoading} className="rounded-lg bg-[#0084FF] px-3 py-2 text-xs font-semibold text-white disabled:opacity-60">
                    {emailSearchLoading ? 'Searching…' : 'Search'}
                  </button>
                </div>
                {emailSearchError && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{emailSearchError}</p>}
                {emailSearchResult && (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-[#F0F2F5] p-2 dark:bg-[#3A3B3C]">
                    <button type="button" onClick={() => onOpenUserProfile(emailSearchResult)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                      <Avatar name={emailSearchResult.name} src={emailSearchResult.avatarUrl} accentColor={emailSearchResult.accentColor} size="md" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-[#050505] dark:text-[#E4E6EB]">{emailSearchResult.name}</span>
                        <span className="block truncate text-xs text-[#65676B] dark:text-[#B0B3B8]">@{emailSearchResult.username}</span>
                      </span>
                    </button>
                    {acceptedContactIds.has(emailSearchResult.id) ? (
                      <span className="text-xs font-semibold text-[#65676B] dark:text-[#B0B3B8]">Already contacts</span>
                    ) : incomingRequests.some((request) => request.senderId === emailSearchResult.id) ? (
                      <span className="text-xs font-semibold text-[#65676B] dark:text-[#B0B3B8]">Accept request above</span>
                    ) : outgoingRequestIds.has(emailSearchResult.id) ? (
                      <span className="text-xs font-semibold text-[#65676B] dark:text-[#B0B3B8]">Pending</span>
                    ) : (
                      <button type="button" onClick={() => void onSendFriendRequest(emailSearchResult.id).catch((error: unknown) => window.alert(error instanceof Error ? error.message : 'Request failed'))} className="rounded-lg bg-[#0084FF] px-3 py-1.5 text-xs font-semibold text-white">Add Friend</button>
                    )}
                  </div>
                )}
              </form>
              {filteredPeople.length === 0 ? <p className="px-3 py-4 text-center text-sm text-[#65676B] dark:text-[#B0B3B8]">No people found.</p> : filteredPeople.map((person) => <div key={person.id} className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2.5 hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]/70">
                <button type="button" onClick={() => onOpenUserProfile(person)} className="flex min-w-0 flex-1 items-center gap-3 text-left"><Avatar name={person.name} src={person.avatarUrl} accentColor={person.accentColor} size="md" isOnline={person.showActiveStatus && onlineUserIds.has(person.id)} /><span className="min-w-0"><span className="block truncate text-sm font-semibold text-[#050505] dark:text-[#E4E6EB]">{person.name}</span><span className="block truncate text-xs text-[#65676B] dark:text-[#B0B3B8]">@{person.username}</span></span></button>
                {outgoingRequestIds.has(person.id) ? <span className="px-2 text-xs font-semibold text-[#65676B] dark:text-[#B0B3B8]">Pending</span> : <button type="button" onClick={() => void onSendFriendRequest(person.id).catch((error: unknown) => window.alert(error instanceof Error ? error.message : 'Request failed'))} className="rounded-lg bg-[#0084FF] px-3 py-1.5 text-xs font-semibold text-white">Add</button>}
              </div>)}
            </section>
          </div>
        )}

        {/* Shared Media Tab */}
        {activeTab === 'media' && (
          <div className="px-2 pt-2">
            <p className="pb-3 text-xs font-medium text-[#65676B] tabular-nums dark:text-[#B0B3B8]">
              {sharedMediaMessages.length} shared{' '}
              {sharedMediaMessages.length === 1 ? 'photo' : 'photos'} across your
              chats
            </p>
            {sharedMediaMessages.length === 0 ? (
              <div className="px-4 py-12 text-center">
                <p className="text-sm font-medium text-[#050505] dark:text-[#E4E6EB]">
                  No shared photos yet
                </p>
                <p className="mt-1 text-xs text-[#65676B] dark:text-[#B0B3B8]">
                  Photos shared in any conversation will appear here.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {sharedMediaMessages.map((msg) => {
                  const sender = usersById[msg.senderId];
                  return (
                    <button
                      key={msg.id}
                      type="button"
                      onClick={() => onOpenImageLightbox(msg)}
                      aria-label={`View photo from ${sender?.name ?? 'member'}${msg.imageCaption ? `: ${msg.imageCaption}` : ''}`}
                      className="group relative aspect-square overflow-hidden rounded-xl bg-slate-100 focus-visible:outline-2 focus-visible:outline-[#0084FF] dark:bg-[#3A3B3C]"
                    >
                      <img
                        src={msg.imageUrl}
                        alt={msg.imageCaption || `Shared by ${sender?.name ?? 'user'}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-2 text-left text-[11px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                        {sender?.name ?? 'Member'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Mobile Bottom Tab Bar (<= 768px) */}
      <nav
        aria-label="Mobile navigation"
        className="mobile-bottom-safe flex md:hidden items-center justify-around border-t border-slate-200 bg-white pt-1.5 dark:border-[#3A3B3C] dark:bg-[#242526]"
      >
        <button
          type="button"
          onClick={() => onSelectTab('chats')}
          aria-current={activeTab === 'chats' ? 'page' : undefined}
          className={`flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-semibold ${
            activeTab === 'chats'
              ? 'text-[#0084FF]'
              : 'text-[#65676B] dark:text-[#B0B3B8]'
          }`}
        >
          <MessageCircle className="h-4.5 w-4.5" />
          <span>Chats</span>
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('feed')}
          aria-current={activeTab === 'feed' ? 'page' : undefined}
          className={`flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-semibold ${
            activeTab === 'feed'
              ? 'text-[#0084FF]'
              : 'text-[#65676B] dark:text-[#B0B3B8]'
          }`}
        >
          <Newspaper className="h-4.5 w-4.5" />
          <span>Feed</span>
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('people')}
          aria-current={activeTab === 'people' ? 'page' : undefined}
          className={`flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-semibold ${
            activeTab === 'people'
              ? 'text-[#0084FF]'
              : 'text-[#65676B] dark:text-[#B0B3B8]'
          }`}
        >
          <Users className="h-4.5 w-4.5" />
          <span>People</span>
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('media')}
          aria-current={activeTab === 'media' ? 'page' : undefined}
          className={`flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-semibold ${
            activeTab === 'media'
              ? 'text-[#0084FF]'
              : 'text-[#65676B] dark:text-[#B0B3B8]'
          }`}
        >
          <ImageIcon className="h-4.5 w-4.5" />
          <span>Media</span>
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('games')}
          aria-current={activeTab === 'games' ? 'page' : undefined}
          className={`flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-semibold ${activeTab === 'games' ? 'text-[#0084FF]' : 'text-[#65676B] dark:text-[#B0B3B8]'}`}
        >
          <Dices className="h-4.5 w-4.5" />
          <span>Games</span>
        </button>

      </nav>
      <dialog
        ref={signOutDialog}
        aria-labelledby="sign-out-title"
        className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl bg-white p-6 text-slate-950 shadow-xl backdrop:bg-black/50 dark:bg-[#242526] dark:text-white"
      >
        <h2 id="sign-out-title" className="text-xl font-bold">Are you sure you want to sign out?</h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">This only signs you out on this device.</p>
        <div className="mt-6 flex gap-3">
          <button type="button" className="min-h-12 flex-1 rounded-xl bg-slate-100 font-semibold dark:bg-[#3A3B3C]"
            onClick={() => signOutDialog.current?.close()}>Cancel</button>
          <button type="button" className="min-h-12 flex-1 rounded-xl bg-red-600 font-semibold text-white"
            onClick={() => {
              if (!signOutDialog.current?.open) return;
              signOutDialog.current.close();
              onSignOut();
            }}>Sign out</button>
        </div>
      </dialog>
    </aside>
  );
}
