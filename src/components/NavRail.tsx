import {
  Bell,
  Camera,
  Dices,
  Image as ImageIcon,
  MessageCircle,
  Moon,
  Newspaper,
  ShieldCheck,
  Settings,
  Sun,
  Users,
} from 'lucide-react';
import type { UserProfile } from '../shared/types';
import { Avatar } from './Avatar';
import { PWAInstallButton } from './PWAInstallButton';

export type NavTab = 'chats' | 'feed' | 'stories' | 'people' | 'media' | 'games' | 'admin';

interface NavRailProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  totalUnread: number;
  unreadNotifications: number;
  currentUser: UserProfile;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenMyProfile: () => void;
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
    { id: 'people', label: 'People', icon: Users },
    { id: 'media', label: 'Media', icon: ImageIcon },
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
          <img
            src="/chatter-logo.svg"
            alt="Chatter"
            className="h-11 w-11 rounded-xl object-cover shadow-[0_0_18px_rgba(125,83,255,0.22)]"
          />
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
                className={`relative flex h-11 w-11 items-center justify-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-[#8B5CF6] ${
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
          <button
            type="button"
            onClick={onOpenMyProfile}
            aria-label="Settings"
            title="Settings"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-[#65676B] transition-colors hover:bg-slate-100 hover:text-[#050505] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C] dark:hover:text-[#E4E6EB]"
          >
            <Settings className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('admin')}
            aria-label="Admin"
            aria-current={activeTab === 'admin' ? 'page' : undefined}
            title="Admin (under Settings)"
            className={`ml-2 flex h-9 w-9 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-[#8B5CF6] ${activeTab === 'admin' ? 'bg-[#E7F3FF] text-[#0084FF] dark:bg-[#0084FF]/20 dark:text-[#4599FF]' : 'text-[#65676B] hover:bg-slate-100 hover:text-[#050505] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]'}`}
          >
            <ShieldCheck className="h-4 w-4" />
          </button>
          <div className="my-1 h-px w-8 bg-slate-200 dark:bg-[#3A3B3C]" />
          <button
            type="button"
            onClick={() => onSelectTab('games')}
            aria-label="Games"
            aria-current={activeTab === 'games' ? 'page' : undefined}
            title="Games"
            className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-[#8B5CF6] ${activeTab === 'games' ? 'bg-[#E7F3FF] text-[#0084FF] dark:bg-[#0084FF]/20 dark:text-[#4599FF]' : 'text-[#65676B] hover:bg-slate-100 hover:text-[#050505] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]'}`}
          >
            <Dices className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('games')}
            aria-label="Ludo"
            aria-current={activeTab === 'games' ? 'page' : undefined}
            title="Ludo"
            className="ml-2 flex h-9 w-9 items-center justify-center rounded-lg text-[#65676B] transition-colors hover:bg-slate-100 hover:text-[#050505] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
          >
            <span className="text-[10px] font-bold">L</span>
          </button>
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
