import { Bell, BellOff, Palette, UserCheck, X } from 'lucide-react';
import { getConversationDisplay } from '../shared/chatLogic';
import {
  CHAT_THEME_COLORS,
  type ChatThemeColor,
  type Conversation,
  type Message,
  type UserProfile,
} from '../shared/types';
import { Avatar, GroupAvatar } from './Avatar';

interface InfoDrawerProps {
  conversation: Conversation;
  messages: Message[];
  usersById: Record<string, UserProfile>;
  onlineUserIds: Set<string>;
  currentUser: UserProfile;
  onClose: () => void;
  onOpenUserProfile: (user: UserProfile) => void;
  onUpdateThemeColor: (color: ChatThemeColor) => void;
  onToggleMute: () => void;
  onOpenImageLightbox: (message: Message) => void;
}

export function InfoDrawer({
  conversation,
  messages,
  usersById,
  onlineUserIds,
  currentUser,
  onClose,
  onOpenUserProfile,
  onUpdateThemeColor,
  onToggleMute,
  onOpenImageLightbox,
}: InfoDrawerProps) {
  const display = getConversationDisplay(
    conversation,
    currentUser.id,
    usersById,
    onlineUserIds
  );
  const isMuted = conversation.mutedBy.includes(currentUser.id);
  const mediaMessages = messages
    .filter((m) => Boolean(m.imageUrl))
    .sort((a, b) => b.createdAt - a.createdAt);

  const members = conversation.participantIds
    .map((id) => usersById[id])
    .filter((u): u is UserProfile => Boolean(u));

  const otherMembers = members.filter((m) => m.id !== currentUser.id);

  return (
    <aside
      aria-label="Conversation details"
      className="flex h-full w-full sm:w-[320px] shrink-0 flex-col border-l border-slate-200 bg-white dark:border-[#3A3B3C] dark:bg-[#242526]"
    >
      <div className="flex h-[64px] shrink-0 items-center justify-between border-b border-slate-200 px-4 dark:border-[#3A3B3C]">
        <h2 className="font-display text-sm font-bold text-[#050505] dark:text-[#E4E6EB]">
          Conversation info
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close conversation info"
          className="flex h-8 w-8 items-center justify-center rounded-full text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="chat-scroll flex-1 space-y-6 overflow-y-auto p-4">
        {/* Profile Summary */}
        <div className="flex flex-col items-center text-center">
          {conversation.type === 'group' ? (
            <GroupAvatar
              participants={otherMembers}
              size="lg"
              isOnline={display.isOnline}
            />
          ) : (
            <Avatar
              name={display.title}
              src={display.primaryUser?.avatarUrl}
              accentColor={display.primaryUser?.accentColor}
              size="xl"
              isOnline={display.isOnline}
            />
          )}

          <h3 className="mt-3 font-display text-base font-bold text-[#050505] dark:text-[#E4E6EB]">
            {display.title}
          </h3>
          <p className="mt-0.5 text-xs text-[#65676B] dark:text-[#B0B3B8]">
            {display.primaryUser
              ? `@${display.primaryUser.username} · ${display.subtitle}`
              : display.subtitle}
          </p>

          <div className="mt-4 flex items-center justify-center gap-4">
            {display.primaryUser && (
              <button
                type="button"
                onClick={() => onOpenUserProfile(display.primaryUser!)}
                className="flex flex-col items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-[#050505] hover:bg-[#F0F2F5] focus-visible:outline-2 focus-visible:outline-[#0084FF] dark:text-[#E4E6EB] dark:hover:bg-[#3A3B3C]"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F0F2F5] dark:bg-[#3A3B3C]">
                  <UserCheck className="h-4 w-4" />
                </span>
                <span>Profile</span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleMute}
              aria-pressed={isMuted}
              className="flex flex-col items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-[#050505] hover:bg-[#F0F2F5] focus-visible:outline-2 focus-visible:outline-[#0084FF] dark:text-[#E4E6EB] dark:hover:bg-[#3A3B3C]"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F0F2F5] dark:bg-[#3A3B3C]">
                {isMuted ? (
                  <BellOff className="h-4 w-4 text-[#E11D48]" />
                ) : (
                  <Bell className="h-4 w-4" />
                )}
              </span>
              <span>{isMuted ? 'Muted' : 'Mute'}</span>
            </button>
          </div>
        </div>

        {/* Chat Theme Colors */}
        <section className="border-t border-slate-200 pt-4 dark:border-[#3A3B3C]">
          <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]">
            <Palette className="h-4 w-4 text-[#65676B] dark:text-[#B0B3B8]" />
            <span>Chat theme</span>
          </div>
          <div className="flex items-center gap-2.5">
            {CHAT_THEME_COLORS.map((item) => {
              const selected = conversation.themeColor === item.color;
              return (
                <button
                  key={item.color}
                  type="button"
                  onClick={() => onUpdateThemeColor(item.color)}
                  aria-label={`Set chat theme to ${item.label}`}
                  aria-pressed={selected}
                  style={{ backgroundColor: item.color }}
                  className={`h-7 w-7 rounded-full transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0084FF] ${
                    selected
                      ? 'ring-2 ring-offset-2 ring-[#050505] dark:ring-white dark:ring-offset-[#242526]'
                      : ''
                  }`}
                />
              );
            })}
          </div>
        </section>

        {/* Group Members */}
        {conversation.type === 'group' && (
          <section className="border-t border-slate-200 pt-4 dark:border-[#3A3B3C]">
            <h4 className="mb-2.5 text-xs font-semibold text-[#050505] tabular-nums dark:text-[#E4E6EB]">
              Chat members ({members.length})
            </h4>
            <ul className="space-y-1">
              {members.map((member) => {
                const memberOnline =
                  member.showActiveStatus && onlineUserIds.has(member.id);
                return (
                  <li key={member.id}>
                    <button
                      type="button"
                      onClick={() => onOpenUserProfile(member)}
                      aria-label={`View profile for ${member.name}`}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]"
                    >
                      <Avatar
                        name={member.name}
                        src={member.avatarUrl}
                        accentColor={member.accentColor}
                        size="sm"
                        isOnline={memberOnline}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-[#050505] dark:text-[#E4E6EB]">
                          {member.name}
                          {member.id === currentUser.id ? ' (You)' : ''}
                        </p>
                        <p className="truncate text-xs text-[#65676B] dark:text-[#B0B3B8]">
                          {member.role}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* Shared Media Grid */}
        <section className="border-t border-slate-200 pt-4 dark:border-[#3A3B3C]">
          <h4 className="mb-2.5 text-xs font-semibold text-[#050505] tabular-nums dark:text-[#E4E6EB]">
            Shared media ({mediaMessages.length})
          </h4>
          {mediaMessages.length === 0 ? (
            <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
              Photos shared in this conversation will appear here.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-1.5">
              {mediaMessages.map((msg) => (
                <button
                  key={msg.id}
                  type="button"
                  onClick={() => onOpenImageLightbox(msg)}
                  aria-label={`Open shared photo${msg.imageCaption ? `: ${msg.imageCaption}` : ''}`}
                  className="aspect-square overflow-hidden rounded-lg bg-slate-100 focus-visible:outline-2 focus-visible:outline-[#0084FF] dark:bg-[#3A3B3C]"
                >
                  <img
                    src={msg.imageUrl}
                    alt={msg.imageCaption || 'Shared media thumbnail'}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-200 hover:scale-105"
                  />
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
