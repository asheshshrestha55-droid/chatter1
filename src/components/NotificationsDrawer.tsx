import {
  Bell,
  BellPlus,
  BellRing,
  CheckCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatShortTimestamp } from '../shared/chatLogic';
import type { NotificationItem, UserProfile } from '../shared/types';
import { Avatar } from './Avatar';

interface NotificationsDrawerProps {
  authToken:string|null;
  notifications: NotificationItem[];
  usersById: Record<string, UserProfile>;
  soundEnabled: boolean;
  desktopEnabled: boolean;
  pushSupported: boolean;
  pushSubscribed: boolean;
  pushBusy: boolean;
  pushError: string | null;
  onToggleSound: () => void;
  onToggleDesktop: () => void;
  onTogglePush: () => void;
  onMarkAllRead: () => void;
  onClearHistory: () => void;
  onSelectNotification: (notification: NotificationItem) => void;
  onClose: () => void;
}

export function NotificationsDrawer({
  authToken,
  notifications,
  usersById,
  soundEnabled,
  desktopEnabled,
  pushSupported,
  pushSubscribed,
  pushBusy,
  pushError,
  onToggleSound,
  onToggleDesktop,
  onTogglePush,
  onMarkAllRead,
  onClearHistory,
  onSelectNotification,
  onClose,
}: NotificationsDrawerProps) {
  const [testing,setTesting]=useState(false);
  const [result,setResult]=useState('');
  async function testPush(){
    setTesting(true);
    setResult('');
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),15000);
    try{
      const response=await fetch('/api/push/test',{method:'POST',headers:{Authorization:'Bearer '+authToken},signal:controller.signal});
      if(response.status===429){setResult('Wait a minute before testing again.');return;}
      if(!response.ok)throw Error();
      const {accepted,failed}=await response.json();
      setResult(accepted+failed===0?'No devices registered. Turn on notifications first.':
        'Accepted by providers '+accepted+' · Failed '+failed+'. Check your devices to confirm delivery.');
    }catch{setResult('Could not confirm the test. Try again later.');}
    finally{clearTimeout(timer);setTesting(false);}
  }
  const [filter, setFilter] = useState<'all' | 'messages' | 'social' | 'reports'>('all');
  const unreadCount = notifications.filter((n) => !n.read).length;
  const visibleNotifications = useMemo(() => notifications.filter((item) => {
    if (filter === 'all') return true;
    if (filter === 'messages') return item.type === 'message' || item.type === 'message_reaction';
    if (filter === 'social') return item.type === 'mention' || item.type === 'like' || item.type === 'comment' || item.type === 'story_reaction';
    return item.type === 'report';
  }), [notifications, filter]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Notifications"
      className="fixed inset-0 z-50 flex items-start justify-start bg-black/30 p-3 sm:p-5 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="mt-10 md:mt-0 md:ml-16 flex max-h-[82vh] w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-[#3A3B3C] dark:bg-[#242526]"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 dark:border-[#3A3B3C]">
          <div className="flex items-center gap-2">
            <Bell className="h-4.5 w-4.5 text-[#0084FF]" />
            <h2 className="font-display text-base font-bold text-[#050505] dark:text-[#E4E6EB]">
              Notifications
            </h2>
            {unreadCount > 0 && (
              <span className="text-xs font-semibold text-[#0084FF] tabular-nums dark:text-[#4599FF]">
                {unreadCount} new
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            {notifications.length > 0 && (
              <button type="button" onClick={onClearHistory} aria-label="Clear notification history" className="rounded-lg px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30">
                Clear
              </button>
            )}
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                aria-label="Mark all notifications read"
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[#0084FF] hover:bg-[#E7F3FF] dark:text-[#4599FF] dark:hover:bg-[#0084FF]/20"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Mark read</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="flex h-8 w-8 items-center justify-center rounded-full text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Alert Preferences */}
        <div className="border-b border-slate-200 bg-[#F7F8FA] px-4 py-2 text-xs dark:border-[#3A3B3C] dark:bg-[#18191A]">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={onToggleSound}
              aria-pressed={soundEnabled}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition-colors ${
                soundEnabled
                  ? 'bg-white text-[#050505] shadow-xs dark:bg-[#242526] dark:text-[#E4E6EB]'
                  : 'text-[#65676B] hover:text-[#050505] dark:text-[#B0B3B8]'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5 text-[#0084FF]" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span>Sound {soundEnabled ? 'On' : 'Muted'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleDesktop}
              aria-pressed={desktopEnabled}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition-colors ${
                desktopEnabled
                  ? 'bg-white text-[#050505] shadow-xs dark:bg-[#242526] dark:text-[#E4E6EB]'
                  : 'text-[#65676B] hover:text-[#050505] dark:text-[#B0B3B8]'
              }`}
            >
              <BellRing
                className={`h-3.5 w-3.5 ${desktopEnabled ? 'text-[#0084FF]' : ''}`}
              />
              <span>Desktop {desktopEnabled ? 'On' : 'Off'}</span>
            </button>

            {pushSupported && (
              <button
                type="button"
                onClick={onTogglePush}
                disabled={pushBusy}
                aria-pressed={pushSubscribed}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition-colors disabled:opacity-50 ${
                  pushSubscribed
                    ? 'bg-white text-[#050505] shadow-xs dark:bg-[#242526] dark:text-[#E4E6EB]'
                    : 'text-[#65676B] hover:text-[#050505] dark:text-[#B0B3B8]'
                }`}
              >
                <BellPlus
                  className={`h-3.5 w-3.5 ${pushSubscribed ? 'text-[#0084FF]' : ''}`}
                />
                <span>
                  {pushBusy ? 'Updating...' : pushSubscribed ? 'Push on' : 'Enable push'}
                </span>
              </button>
            )}
          </div>
          {!pushSupported && /iPhone|iPad/i.test(navigator.userAgent) && (
            <p className="mt-2 text-xs">For push alerts, add Chatter to your Home Screen in Safari, open it there and tap Enable push.</p>
          )}
          {!pushSupported && /Android/i.test(navigator.userAgent) && (
            <p className="mt-2 text-xs">For web notifications, open Chatter in Chrome, sign in and tap Enable push in Notifications.</p>
          )}
          <button type="button" className="py-2 text-sm font-semibold text-blue-600 dark:text-blue-300" disabled={testing||!authToken} onClick={testPush}>{testing?'Sending…':'Test notifications on my devices'}</button>
          <p role="status" className="text-sm">{result}</p>
          {pushError && (
            <p className="mt-1.5 text-[11px] font-medium text-red-600 dark:text-red-400">
              {pushError}
            </p>
          )}
        </div>

        {/* Notification categories */}
        <div className="flex gap-1 overflow-x-auto border-b border-slate-200 px-3 py-2 dark:border-[#3A3B3C]">
          {(['all', 'messages', 'social', 'reports'] as const).map((category) => (
            <button key={category} type="button" onClick={() => setFilter(category)} aria-pressed={filter === category}
              className={'shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold capitalize ' + (filter === category ? 'bg-[#E7F3FF] text-[#0084FF] dark:bg-[#0084FF]/20 dark:text-[#4599FF]' : 'text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]')}>
              {category}
            </button>
          ))}
        </div>

        {/* Notification List */}
        <div className="chat-scroll flex-1 overflow-y-auto p-2">
          {notifications.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-sm font-semibold text-[#050505] dark:text-[#E4E6EB]">
                All caught up
              </p>
              <p className="mt-1 text-xs text-[#65676B] dark:text-[#B0B3B8]">
                New messages, message and Story reactions, Story replies, post likes, comments, and mentions appear here in real time.
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              {visibleNotifications.length === 0 ? (
                <p className="px-4 py-8 text-center text-xs text-[#65676B] dark:text-[#B0B3B8]">No notifications in this category.</p>
              ) : visibleNotifications.map((notif) => {
                const actor = usersById[notif.actorId];
                return (
                  <button
                    key={notif.id}
                    type="button"
                    onClick={() => onSelectNotification(notif)}
                    className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                      notif.read
                        ? 'hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]'
                        : 'bg-[#E7F3FF]/70 hover:bg-[#E7F3FF] dark:bg-[#0084FF]/15 dark:hover:bg-[#0084FF]/25'
                    }`}
                  >
                    <Avatar
                      name={actor?.name ?? 'Member'}
                      src={actor?.avatarUrl}
                      accentColor={actor?.accentColor}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-xs leading-snug text-[#050505] dark:text-[#E4E6EB]">
                        {notif.previewText}
                      </p>
                      <p className="mt-1 text-[11px] text-[#65676B] tabular-nums dark:text-[#B0B3B8]">
                        {notif.type} · {formatShortTimestamp(notif.createdAt)}
                      </p>
                    </div>
                    {!notif.read && (
                      <span
                        aria-label="Unread"
                        className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#0084FF]"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
