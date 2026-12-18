import {
  Bell,
  Camera,
  Image as ImageIcon,
  KeyRound,
  MessageCircle,
  Moon,
  Newspaper,
  Radio,
  ShieldCheck,
  Sun,
  Users,
} from 'lucide-react';
import type { UserProfile } from '../shared/types';
import { Avatar } from './Avatar';
import { PWAInstallButton } from './PWAInstallButton';

export type NavTab = 'chats' | 'feed' | 'stories' | 'live' | 'people' | 'media' | 'admin';

interface NavRailProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  totalUnread: number;
  unreadNotifications: number;
  currentUser: UserProfile;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenMyProfile: () => void;
  onOpenAuthModal: () => void;
  onOpenNotifications: () => void;
}

export function NavRail({
  activeTab,
  onSelectTab,
  totalUnread,
  unreadNotifications,
  currentUser,
  isDark,
  onToggleTheme,
  onOpenMyProfile,
  onOpenAuthModal,
  onOpenNotifications,
}: NavRailProps) {
  const navItems: {
    id: NavTab;
    label: string;
    icon: typeof MessageCircle;
    badge?: number;
  }[] = [
    { id: 'chats', label: 'Chats', icon: MessageCircle, badge: totalUnread },
    { id: 'feed', label: 'News Feed', icon: Newspaper },
    { id: 'stories', label: 'Stories', icon: Camera },
    { id: 'live', label: 'Live', icon: Radio },
    { id: 'people', label: 'People', icon: Users },
    { id: 'media', label: 'Media', icon: ImageIcon },
    { id: 'admin', label: 'Admin', icon: ShieldCheck },
  ];

  return (
    <nav
      aria-label="Primary navigation"
      className="hidden md:flex w-[72px] shrink-0 flex-col items-center justify-between border-r border-slate-200 bg-white py-4 dark:border-[#3A3B3C] dark:bg-[#242526]"
    >
      <div className="flex flex-col items-center gap-3">
        {/* Chatter Brand Mark */}
        <div
          title="Chatter"
          className="flex flex-col items-center gap-1"
        >
          <div
            aria-hidden="true"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0084FF] text-white shadow-sm"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current">
              <path d="M12 2C6.477 2 2 6.145 2 11.259c0 2.912 1.454 5.512 3.727 7.213V22l3.405-1.869c.91.252 1.874.388 2.868.388 5.523 0 10-4.145 10-9.26C22 6.145 17.523 2 12 2zm1.003 12.466l-2.548-2.718-4.97 2.718 5.467-5.802 2.61 2.718 4.908-2.718-5.467 5.802z" />
            </svg>
          </div>
          <span className="font-display text-[11px] font-bold tracking-tight text-[#050505] dark:text-[#E4E6EB]">
            Chatter
          </span>
        </div>

        <div className="mt-1 flex flex-col items-center gap-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                title={item.label}
                className={`relative flex h-11 w-11 items-center justify-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-[#0084FF] ${
                  isActive
                    ? 'bg-[#E7F3FF] text-[#0084FF] dark:bg-[#0084FF]/20 dark:text-[#4599FF]'
                    : 'text-[#65676B] hover:bg-slate-100 hover:text-[#050505] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C] dark:hover:text-[#E4E6EB]'
                }`}
              >
                <Icon className="h-5 w-5" />
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="absolute top-1.5 right-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#E41E3F] px-1 text-[10px] font-semibold text-white tabular-nums">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col items-center gap-2.5">
        <PWAInstallButton variant="rail" />

        <button
          type="button"
          onClick={onOpenNotifications}
          aria-label={`Notifications${unreadNotifications > 0 ? ` (${unreadNotifications} unread)` : ''}`}
          title="Notifications"
          className="relative flex h-10 w-10 items-center justify-center rounded-xl text-[#65676B] transition-colors hover:bg-slate-100 hover:text-[#050505] focus-visible:outline-2 focus-visible:outline-[#0084FF] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C] dark:hover:text-[#E4E6EB]"
        >
          <Bell className="h-5 w-5" />
          {unreadNotifications > 0 && (
            <span className="absolute top-1 right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#E41E3F] px-1 text-[10px] font-semibold text-white tabular-nums">
              {unreadNotifications > 99 ? '99+' : unreadNotifications}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenAuthModal}
          aria-label="Sign in, create account, or reset password"
          title="Account & Password"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-[#65676B] transition-colors hover:bg-slate-100 hover:text-[#050505] focus-visible:outline-2 focus-visible:outline-[#0084FF] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C] dark:hover:text-[#E4E6EB]"
        >
          <KeyRound className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          title={isDark ? 'Light mode' : 'Dark mode'}
          className="flex h-10 w-10 items-center justify-center rounded-xl text-[#65676B] transition-colors hover:bg-slate-100 hover:text-[#050505] focus-visible:outline-2 focus-visible:outline-[#0084FF] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C] dark:hover:text-[#E4E6EB]"
        >
          {isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </button>

        <button
          type="button"
          onClick={onOpenMyProfile}
          aria-label={`Open profile for ${currentUser.name}`}
          title={`${currentUser.name} (@${currentUser.username})`}
          className="rounded-full p-0.5 transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-[#0084FF]"
        >
          <Avatar
            name={currentUser.name}
            src={currentUser.avatarUrl}
            accentColor={currentUser.accentColor}
            size="sm"
            isOnline={currentUser.showActiveStatus}
          />
        </button>
      </div>
    </nav>
  );
}
