import {ChatterGames} from './components/orbitSocial';
import {Arcade} from './components/Arcade';
import { SlotsLogin } from './components/SlotsAdmin';
import {callBusy,setCallBusy} from './callActivity';
import { useCallback, useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthModal, type AuthModalTab } from './components/AuthModal';
import { ChatThread } from './components/ChatThread';
import { CallOverlay, type CallSignal } from './components/CallOverlay';
import { ConversationSidebar } from './components/ConversationSidebar';
import { ImageLightbox } from './components/ImageLightbox';
import { InfoDrawer } from './components/InfoDrawer';
import { NavRail, type NavTab } from './components/NavRail';
import { NewConversationModal } from './components/NewConversationModal';
import { NewsFeed } from './components/NewsFeed';
import { LivePage } from './components/LivePage';
import { GamePicker } from './components/GamePicker';
import { LudoGame } from './components/LudoGame';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { OfflineBanner } from './components/OfflineBanner';
import { AppUpdateBanner } from './components/AppUpdateBanner';
import { ProfileModal } from './components/ProfileModal';
import { ReportModal } from './components/ReportModal';
import { BubbleSetupPrompt } from './components/BubbleSetupPrompt';
import { useMessengerSocket } from './hooks/useMessengerSocket';
import { usePushNotifications } from './hooks/usePushNotifications';
import { getUnreadCount, sortConversationsByRecent } from './shared/chatLogic';
import type {
  BootstrapPayload,
  ChatThemeColor,
  Conversation,
  FeedPost,
  FriendRequest,
  Message,
  NotificationItem,
  PostAudience,
  ReportReason,
  UserProfile,
  LiveRoom,
  WsServerEvent,
} from './shared/types';
import { playNotificationChime } from './utils/soundAlert';
import { Dices, Image as ImageIcon, MessageCircle, Newspaper, Users } from 'lucide-react';

const STORAGE_THEME_KEY = 'chatter_theme';

function MobileBottomNavigation({
  activeTab,
  onSelectTab,
}: {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}) {
  const items = [
    { id: 'chats' as NavTab, label: 'Chats', Icon: MessageCircle },
    { id: 'feed' as NavTab, label: 'Feed', Icon: Newspaper },
    { id: 'people' as NavTab, label: 'People', Icon: Users },
    { id: 'media' as NavTab, label: 'Media', Icon: ImageIcon },
    { id: 'games' as NavTab, label: 'Games', Icon: Dices },
  ];

  return (
    <div className="md:hidden mobile-tab-bar flex items-center justify-around border-t border-slate-200 bg-white px-1 pt-1.5 pb-safe dark:border-[#3A3B3C] dark:bg-[#242526]">
      {items.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          onClick={() => onSelectTab(id)}
          aria-label={label}
          aria-current={activeTab === id ? 'page' : undefined}
          className={`mobile-tab-button flex min-h-[52px] flex-1 min-w-0 flex-col items-center justify-center gap-1 rounded-lg text-[10px] font-semibold ${activeTab === id ? 'text-[#0084FF]' : 'text-[#65676B] dark:text-[#B0B3B8]'}`}
        >
          <Icon className="h-6 w-6 shrink-0" strokeWidth={2} />
          <span className="leading-none">{label}</span>
        </button>
      ))}
    </div>
  );
}

const adminPage = /^\/admin(?:\/slots)?\/?$/.test(window.location.pathname);
if (adminPage) document.title = location.pathname.includes('/slots') ? 'Slots Admin · Chatter' : 'Chatter Admin';

export default function App() {
  const [orbit,showOrbit]=useState(false);
  if(orbit)return <div className="flex h-[100dvh] flex-col bg-slate-950"><button className="self-start p-3 text-white" onClick={()=>showOrbit(false)}>← Chatter</button><Arcade role="player" embedded/></div>;
  if(/^\/slots\/store\/?$/.test(location.pathname))return <Arcade role="store"/>;
  if(/^\/slots\/play\/?$/.test(location.pathname))return <Arcade role="player"/>;
  return /^\/admin\/slots\/?$/.test(location.pathname) ? <SlotsLogin/> : <ChatterApp openOrbit={()=>showOrbit(true)}/>;
}

function ChatterApp({openOrbit}:{openOrbit:()=>void}) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [feedPosts, setFeedPosts] = useState<FeedPost[]>([]);
  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [liveRooms, setLiveRooms] = useState<LiveRoom[]>([]);
  const [liveEvents, setLiveEvents] = useState<WsServerEvent[]>([]);
  const [gameInvite,setGameInvite] = useState<Extract<WsServerEvent,{type:'ludo:invite-received'}>['payload'] | null>(null);
  const [ludoEvents, setLudoEvents] = useState<WsServerEvent[]>([]);
  const [typingByConv, setTypingByConv] = useState<Record<string, string[]>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Session tokens are kept strictly in React memory (never persisted in localStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [isSessionChecking, setIsSessionChecking] = useState(true);

  const [currentUserId, setCurrentUserId] = useState<string>('');
  const currentUserIdRef = useRef<string>(currentUserId);
  currentUserIdRef.current = currentUserId;

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return (
        localStorage.getItem(STORAGE_THEME_KEY) === 'dark' ||
        localStorage.getItem('messenger_theme') === 'dark'
      );
    } catch {
      return false;
    }
  });

  const [game, setGame] = useState<'ludo' | 'rush' | 'lake' | 'orbit' | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('chats');
  useEffect(() => {
    if (activeTab !== 'games' || !authToken) setGame(null);
  }, [activeTab, authToken]);
  const [showLiveStudio, setShowLiveStudio] = useState(false);
  const [selectedConversationId, setSelectedConversationId] = useState<
    string | null
  >(null);
  // Keep a pending bubble target until the default-chat effect has acknowledged it.
  // This prevents the first conversation in the list from overwriting a bubble target.
  const pendingBubbleConversationIdRef = useRef<string | null>(null);
  const [mobileShowThread, setMobileShowThread] = useState(false);
  const [showInfoDrawer, setShowInfoDrawer] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [profileModalUserId, setProfileModalUserId] = useState<string | null>(
    null
  );
  const [showNewConversationModal, setShowNewConversationModal] =
    useState(false);
  const [authModalState, setAuthModalState] = useState<{
    open: boolean;
    tab: AuthModalTab;
    prefill?: string;
  }>({ open: false, tab: 'register' });
  const [lightboxMessage, setLightboxMessage] = useState<Message | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [showNotificationsDrawer, setShowNotificationsDrawer] = useState(false);
  const [soundAlertsEnabled, setSoundAlertsEnabled] = useState(true);
  const [desktopAlertsEnabled, setDesktopAlertsEnabled] = useState(false);
  const [showBubbleSetup, setShowBubbleSetup] = useState(false);
  const {
    isSupported: pushSupported,
    isSubscribed: pushSubscribed,
    isBusy: pushBusy,
    error: pushError,
    togglePush,unregisterApp,remind,dismissReminder,enableFromReminder,appPush,permission:pushPermission,
  } = usePushNotifications(adminPage ? null : authToken);

  useEffect(() => {
    if (!authToken || adminPage) return;
    let remaining = 8;
    const report = (metric: string) => {
      if (remaining-- <= 0) return;
      void fetch('/api/diagnostics', {method:'POST',headers:{Authorization:'Bearer '+authToken,'Content-Type':'application/json'},body:JSON.stringify({metric})}).catch(()=>{});
    };
    const error = () => report('runtime');
    const rejection = () => report('rejection');
    window.addEventListener('error',error);
    window.addEventListener('unhandledrejection',rejection);
    return () => {
      window.removeEventListener('error',error);
      window.removeEventListener('unhandledrejection',rejection);
    };
  },[authToken]);

  // Show the Android bubble setup once after registration or the first signed-in app open.
  useEffect(() => {
    if (!authToken || !Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return;
    try {
      if (localStorage.getItem('chatter_bubble_setup_seen_v1') !== 'yes') {
        setShowBubbleSetup(true);
      }
    } catch {
      setShowBubbleSetup(true);
    }
  }, [authToken]);
  useEffect(() => {
    const handleFcmAction = (event: Event) => {
      const detail = (event as CustomEvent<Record<string, unknown>>).detail;
      if (!detail) return;
      if (detail.type === 'missed_call' &&
          typeof detail.conversationId === 'string') {
        setActiveTab('chats');
        setSelectedConversationId(detail.conversationId);
        setMobileShowThread(true);
        return;
      }
      if (detail.type !== 'incoming_call' ||
          typeof detail.callId !== 'string' ||
          typeof detail.conversationId !== 'string' ||
          typeof detail.fromUserId !== 'string' ||
          (detail.media !== 'audio' && detail.media !== 'video')) return;
      const {callId,conversationId,fromUserId,media}=detail;
      setActiveCall(current=>current?.status==='accepted'?current:{
        callId,conversationId,peerId:fromUserId,media,
        status: 'incoming',
        isCaller: false,
      });
    };
    window.addEventListener('chatter:fcm-action', handleFcmAction);
    return () => window.removeEventListener('chatter:fcm-action', handleFcmAction);
  }, []);

  // Each Android bubble has its own WebView. sessionStorage prevents the main app's WebView
  // from consuming the bubble's conversation ID before the floating window can read it.
  useEffect(() => {
    if (!authToken) return;
    const openBubbleConversation = () => {
      try {
        const conversationId = sessionStorage.getItem('chatter_bubble_conversation');
        if (!conversationId || !conversations.some((conversation) => conversation.id === conversationId)) return false;
        sessionStorage.removeItem('chatter_bubble_conversation');
        pendingBubbleConversationIdRef.current = conversationId;
        setActiveTab('chats');
        setSelectedConversationId(conversationId);
        setMobileShowThread(true);
        return true;
      } catch {
        return false;
      }
    };
    if (openBubbleConversation()) return;
    let attempts = 0;
    const intervalId = window.setInterval(() => {
      attempts += 1;
      if (openBubbleConversation() || attempts >= 120) window.clearInterval(intervalId);
    }, 250);
    return () => window.clearInterval(intervalId);
  }, [authToken, conversations]);

  const soundAlertsRef = useRef(soundAlertsEnabled);
  soundAlertsRef.current = soundAlertsEnabled;
  const subscribedRef=useRef(pushSubscribed);
  subscribedRef.current=pushSubscribed;
  const desktopAlertsRef = useRef(desktopAlertsEnabled);
  desktopAlertsRef.current = desktopAlertsEnabled;

  const [activeCall, setActiveCall] = useState<{ callId: string; conversationId: string; peerId: string; media: 'audio' | 'video'; status: 'calling' | 'incoming' | 'accepted' | 'declined' | 'ended'; isCaller: boolean } | null>(null);
  const [callSignals, setCallSignals] = useState<CallSignal[]>([]);
  const busyCall=!!activeCall&&['accepted','calling','incoming'].includes(activeCall.status);
  useLayoutEffect(()=>{
    setCallBusy(busyCall);
    return ()=>setCallBusy(false);
  },[busyCall]);
  const [socketNotice,setSocketNotice]=useState('');
  useEffect(()=>{
    if(!socketNotice)return;
    const timer=window.setTimeout(()=>setSocketNotice(''),5000);
    return ()=>window.clearTimeout(timer);
  },[socketNotice]);
  const [callError, setCallError] = useState('');
  const callSignalSequenceRef = useRef(1);

  const [reportTarget, setReportTarget] = useState<{
    targetType: 'post' | 'message' | 'user';
    targetId: string;
    targetLabel: string;
  } | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const handleChange = (e: MediaQueryListEvent) => {
      setShowInfoDrawer(e.matches);
    };
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(STORAGE_THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage failure
    }
  }, [isDark]);

  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      try {
        const response = await fetch('/api/auth/session', {
          credentials: 'same-origin',
        });
        if (!active) return;
        if (response.ok) {
          const payload = (await response.json()) as {
            token?: string;
            user?: UserProfile;
          };
          if (payload.token && payload.user) {
            setAuthToken(payload.token);
            setCurrentUserId(payload.user.id);
            setUsers([payload.user]);
          }
        } else {
          setAuthModalState({ open: true, tab: 'signin' });
        }
      } catch {
        if (active) setLoadError('Could not check your saved sign-in session. Please refresh the page.');
      } finally {
        if (active) setIsSessionChecking(false);
      }
    };
    void restoreSession();
    return () => {
      active = false;
    };
  }, []);

  // Refresh the visible list without remounting the composer or an active call.
  const listRoot = useRef<HTMLDivElement>(null);
  const refreshAction = useRef<() => void>(() => {});
  const [refreshHint, setRefreshHint] = useState('');
  const snapshot = useRef({messages, conversations, users, feedPosts});
  useEffect(() => { snapshot.current = {messages, conversations, users, feedPosts}; },
    [messages, conversations, users, feedPosts]);

  useEffect(() => {
    const root = listRoot.current;
    if (!root || !authToken || (activeTab !== 'chats' && activeTab !== 'feed')) return;
    const list = root.querySelector<HTMLElement>(activeTab === 'chats'
      ? 'aside[aria-label="Conversations and directory"] .chat-scroll'
      : 'main[aria-label="Chatter News Feed"]');
    if (!list) return;
    const oldOverscroll = list.style.overscrollBehaviorY;
    list.style.overscrollBehaviorY = 'contain';
    let request: AbortController | undefined;
    let dismiss: number | undefined;
    let start: {x:number; y:number} | undefined;
    let distance = 0;
    const refresh = async () => {
      list.scrollTo({top:0, behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
      if (request) return;
      window.clearTimeout(dismiss);
      setRefreshHint('Refreshing…');
      const controller = new AbortController();
      request = controller;
      const timeout = window.setTimeout(() => controller.abort(), 15000);
      const before = snapshot.current;
      try {
        const response = await fetch('/api/bootstrap', {
          headers: {Authorization: 'Bearer ' + authToken}, cache:'no-store', signal:controller.signal
        });
        if (!response.ok) throw Error('Refresh failed');
        const data: BootstrapPayload = await response.json();
        if (request !== controller) return;
        // Keep live socket updates and pending sends that arrived during the fetch.
        setUsers(prev => prev === before.users ? data.users : prev);
        setConversations(prev => prev === before.conversations ? data.conversations : prev);
        if (activeTab === 'chats') {
          setMessages(prev => prev === before.messages
            ? [...data.messages, ...prev.filter(m => m.id.startsWith('temp_'))] : prev);
        } else {
          setFeedPosts(prev => prev === before.feedPosts ? data.feedPosts ?? [] : prev);
        }
        setRefreshHint(activeTab === 'chats' ? 'Chats updated' : 'News Feed updated');
      } catch {
        if (request === controller) setRefreshHint('Couldn’t refresh. Try again.');
      } finally {
        window.clearTimeout(timeout);
        if (request === controller) {
          request = undefined;
          dismiss = window.setTimeout(() => setRefreshHint(''), 1600);
        }
      }
    };
    refreshAction.current = refresh;
    const reset = () => {
      if (distance && !request) setRefreshHint('');
      start = undefined;
      distance = 0;
    };
    const begin = (e: TouchEvent) => {
      reset();
      if (request || e.touches.length !== 1 || list.scrollTop > 0 ||
          (e.target as Element).closest('textarea,input,video,audio,[contenteditable=true]')) return;
      const t = e.touches[0];
      start = {x:t.clientX,y:t.clientY};
    };
    const move = (e: TouchEvent) => {
      if (!start) return;
      if (e.touches.length !== 1 || list.scrollTop > 0) return reset();
      const dx = Math.abs(e.touches[0].clientX - start.x);
      const dy = e.touches[0].clientY - start.y;
      if (dy < 0 || (dx > 8 && dx > dy)) return reset();
      if (dy < 8 && !distance) return;
      if (e.cancelable) e.preventDefault();
      distance = dy;
      setRefreshHint(dy >= 72 ? 'Release to refresh' : 'Pull to refresh');
    };
    const end = () => {
      const ready = distance >= 72;
      reset();
      if (ready) void refresh();
    };
    list.addEventListener('touchstart', begin, {passive:true});
    list.addEventListener('touchmove', move, {passive:false});
    list.addEventListener('touchend', end);
    list.addEventListener('touchcancel', reset);
    return () => {
      const pending = request;
      request = undefined;
      pending?.abort();
      refreshAction.current = () => {};
      window.clearTimeout(dismiss);
      setRefreshHint('');
      list.style.overscrollBehaviorY = oldOverscroll;
      list.removeEventListener('touchstart', begin);
      list.removeEventListener('touchmove', move);
      list.removeEventListener('touchend', end);
      list.removeEventListener('touchcancel', reset);
    };
  }, [activeTab, authToken, isLoading, loadError, currentUserId]);

  const selectTab = (tab: NavTab) => {
    const next = tab === 'stories' ? 'feed' : tab;
    setMobileShowThread(false);
    if (next === activeTab && (next === 'chats' || next === 'feed')) refreshAction.current();
    else setActiveTab(next);
  };

  const fetchBootstrap = useCallback(async (background=false) => {
    if (isSessionChecking) return;
    if (!authToken) {
      setUsers([]);
      setConversations([]);
      setMessages([]);
      setFeedPosts([]);
      setFriendRequests([]);
      setOnlineUserIds(new Set());
      setCurrentUserId('');
      setLoadError(null);
      setAuthModalState((prev) => prev.open ? prev : { open: true, tab: 'signin' });
      setIsLoading(false);
      return;
    }
    const silent=background||callBusy();
    if(!silent)setIsLoading(true);
    try {
      const response = await fetch('/api/bootstrap', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (response.status === 401) {
        setAuthToken(null);
        setAdminToken(null);
        setAuthModalState({ open: true, tab: 'signin' });
        return;
      }
      if (!response.ok) throw new Error('Failed to load Chatter data.');
      const data = (await response.json()) as BootstrapPayload;
      setUsers(data.users);
      setConversations(data.conversations);
      setMessages(data.messages);
      setFeedPosts(data.feedPosts ?? []);
      setFriendRequests(data.friendRequests ?? []);
      setOnlineUserIds(new Set(data.onlineUserIds));
      setLoadError(null);
    } catch (err) {
      if(!silent&&!callBusy())setLoadError(err instanceof Error ? err.message : 'Could not connect to server.');
    } finally {
      setIsLoading(false);
    }
  }, [authToken, isSessionChecking]);

  useEffect(() => {
    void fetchBootstrap();
  }, [fetchBootstrap]);

  // Keep incoming and outgoing contact requests in sync while the app stays open.
  useEffect(() => {
    if (!authToken) return;
    let isActive = true;
    const refreshFriendRequests = async () => {
      try {
        const response = await fetch('/api/friend-requests', {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (!response.ok) return;
        const data = (await response.json()) as { friendRequests?: FriendRequest[] };
        if (isActive && Array.isArray(data.friendRequests)) {
          setFriendRequests(data.friendRequests);
        }
      } catch {
        // Keep the last known requests if the network is temporarily unavailable.
      }
    };
    void refreshFriendRequests();
    const intervalId = window.setInterval(() => void refreshFriendRequests(), 4000);
    return () => {
      isActive = false;
      window.clearInterval(intervalId);
    };
  }, [authToken]);

  useEffect(() => {
    if (!authToken) {
      setNotifications([]);
      return;
    }
    let active = true;
    const loadNotifications = async () => {
      try {
        const res = await fetch('/api/notifications', {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (res.ok && active) {
          const data = (await res.json()) as {
            notifications: NotificationItem[];
          };
          setNotifications(data.notifications ?? []);
        }
      } catch {
        // Ignore transient network failure
      }
    };
    void loadNotifications();
    return () => {
      active = false;
    };
  }, [authToken]);

  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (lightboxMessage) {
        setLightboxMessage(null);
      } else if (reportTarget) {
        setReportTarget(null);
      } else if (showNotificationsDrawer) {
        setShowNotificationsDrawer(false);
      } else if (authModalState.open) {
        setAuthModalState((prev) => ({ ...prev, open: false }));
      } else if (showNewConversationModal) {
        setShowNewConversationModal(false);
      } else if (profileModalUserId) {
        setProfileModalUserId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    lightboxMessage,
    reportTarget,
    showNotificationsDrawer,
    authModalState.open,
    showNewConversationModal,
    profileModalUserId,
  ]);

  const handleServerEvent = useCallback((event: WsServerEvent) => {
    switch (event.type) {
      case 'live:list': {
        setLiveRooms(event.payload.rooms);
        setLiveEvents((prev) => [...prev, event].slice(-1000));
        break;
      }
      case 'live:started': {
        setLiveRooms((prev) => prev.some((room) => room.id === event.payload.room.id) ? prev : [...prev, event.payload.room]);
        setLiveEvents((prev) => [...prev, event].slice(-80));
        break;
      }
      case 'live:request-received':
      case 'live:request-status': {
        setLiveEvents((prev) => [...prev, event].slice(-80));
        break;
      }
      case 'live:joined': {
        setShowLiveStudio(true);
        setLiveEvents((prev) => [...prev, event].slice(-80));
        break;
      }
      case 'live:peer-joined':
      case 'live:peer-left':
      case 'live:signal': {
        setLiveEvents((prev) => [...prev, event].slice(-80));
        break;
      }
      case 'live:comment': {
        setLiveRooms((prev) => prev.map((room) => room.id === event.payload.roomId ? { ...room, feedComments: [...room.feedComments, event.payload.comment].slice(-100) } : room));
        setLiveEvents((prev) => [...prev, event].slice(-80));
        break;
      }
      case 'live:reaction': {
        setLiveRooms((prev) => prev.map((room) => room.id === event.payload.roomId ? { ...room, reactionUserIds: event.payload.reactionUserIds } : room));
        setLiveEvents((prev) => [...prev, event].slice(-80));
        break;
      }
      case 'live:error': {
        setLiveEvents((prev) => [...prev, event].slice(-80));
        break;
      }
      case 'live:ended': {
        setLiveRooms((prev) => prev.filter((room) => room.id !== event.payload.roomId));
        setLiveEvents((prev) => [...prev, event].slice(-80));
        break;
      }
      case 'ludo:voice':
        window.dispatchEvent(new CustomEvent('chatter-voice',{detail:event.payload}));
        break;
      case 'ludo:invite-received':
        setGameInvite(event.payload);
        break;
      case 'ludo:room':
      case 'ludo:error':
      case 'ludo:room-closed': {
        if(event.type === 'ludo:room')setGameInvite(null);
        setLudoEvents(prev=>event.type==='ludo:error'?[...prev.filter(e=>e.type==='ludo:room'),event]:[event]);
        break;
      }
      case 'presence:update': {
        setOnlineUserIds(new Set(event.payload.onlineUserIds));
        break;
      }
      case 'message:created': {
        const { message, clientTempId } = event.payload;
        setMessages((prev) => {
          const withoutTemp = clientTempId
            ? prev.filter((m) => m.id !== clientTempId)
            : prev;
          if (withoutTemp.some((m) => m.id === message.id)) {
            return withoutTemp;
          }
          return [...withoutTemp, message];
        });
        setTypingByConv((prev) => {
          const current = prev[message.conversationId];
          if (!current || !current.includes(message.senderId)) return prev;
          return {
            ...prev,
            [message.conversationId]: current.filter(
              (id) => id !== message.senderId
            ),
          };
        });
        break;
      }
      case 'message:updated': {
        const updated = event.payload.message;
        setMessages((prev) =>
          prev.map((m) => (m.id === updated.id ? updated : m))
        );
        break;
      }
      case 'message:deleted': {
        const { messageId } = event.payload;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId
              ? {
                  ...m,
                  text: '',
                  imageUrl: undefined,
                  imageCaption: undefined,
                  isDeleted: true,
                  editedAt: Date.now(),
                }
              : m
          )
        );
        break;
      }
      case 'conversation:created': {
        const created = event.payload.conversation;
        setConversations((prev) => {
          if (prev.some((c) => c.id === created.id)) return prev;
          return [created, ...prev];
        });
        break;
      }
      case 'conversation:updated': {
        const updated = event.payload.conversation;
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === updated.id);
          if (!exists) return [updated, ...prev];
          return prev.map((c) => (c.id === updated.id ? updated : c));
        });
        break;
      }
      case 'conversation:read': {
        const { conversationId, userId, messageIds } = event.payload;
        const idSet = new Set(messageIds);
        setMessages((prev) =>
          prev.map((m) => {
            if (
              m.conversationId === conversationId &&
              idSet.has(m.id) &&
              !m.readBy.includes(userId)
            ) {
              return { ...m, readBy: [...m.readBy, userId] };
            }
            return m;
          })
        );
        break;
      }
      case 'user:updated': {
        const updatedUser = event.payload.user;
        setUsers((prev) => {
          const exists = prev.some((u) => u.id === updatedUser.id);
          if (!exists) return [...prev, updatedUser];
          return prev.map((u) => (u.id === updatedUser.id ? updatedUser : u));
        });
        break;
      }
      case 'feed:post:created': {
        const post = event.payload.post;
        setFeedPosts((prev) =>
          prev.some((p) => p.id === post.id) ? prev : [post, ...prev]
        );
        break;
      }
      case 'feed:post:updated': {
        const updated = event.payload.post;
        setFeedPosts((prev) =>
          prev.map((p) => (p.id === updated.id ? updated : p))
        );
        break;
      }
      case 'feed:post:deleted': {
        const { postId } = event.payload;
        setFeedPosts((prev) => prev.filter((p) => p.id !== postId));
        break;
      }
      case 'notification:created': {
        const notif = event.payload.notification;
        setNotifications((prev) =>
          prev.some((n) => n.id === notif.id) ? prev : [notif, ...prev]
        );
        if (soundAlertsRef.current) {
          playNotificationChime();
        }
        if (
          desktopAlertsRef.current && !subscribedRef.current &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted'
        ) {
          try {
            new Notification('Chatter', { body: notif.previewText });
          } catch {
            // Ignore browser Notification restrictions inside sandboxed frames
          }
        }
        break;
      }
      case 'call:signal': {
        setCallSignals((prev) => [...prev, { ...event.payload, sequence: callSignalSequenceRef.current++ }].slice(-100));
        break;
      }
      case 'call:invite':
      case 'call:accept':
      case 'call:decline':
      case 'call:end': {
        const callEvent = event.payload;
        setActiveCall((current) => {
          if (event.type === 'call:invite' && (current?.status==='accepted'||current?.callId===callEvent.callId)) return current;
          if (event.type === 'call:invite') return { callId: callEvent.callId, conversationId: callEvent.conversationId, peerId: callEvent.fromUserId, media: callEvent.media, status: 'incoming', isCaller: false };
          if (!current || current.callId !== callEvent.callId) return current;
          if (event.type === 'call:decline' || event.type === 'call:end') return null;
          return { ...current, status: 'accepted' };
        });
        if (event.type === 'call:decline' || event.type === 'call:end') {
          setCallSignals([]);
          setCallError('');
        }
        break;
      }
      case 'error': {
        if(!event.payload.callId){
          setSocketNotice(event.payload.message);
          break;
        }
        if(event.payload.callId===activeCall?.callId && activeCall?.status==='calling'){
          setCallError(event.payload.message);
          setActiveCall(current=>current?.callId===event.payload.callId&&current?.status==='calling'?{...current,status:'ended'}:current);
        }
        break;
      }
      case 'typing:update': {
        const { conversationId, userId, isTyping } = event.payload;
        setTypingByConv((prev) => {
          const list = prev[conversationId] ?? [];
          if (isTyping) {
            if (list.includes(userId)) return prev;
            return { ...prev, [conversationId]: [...list, userId] };
          }
          if (!list.includes(userId)) return prev;
          return {
            ...prev,
            [conversationId]: list.filter((id) => id !== userId),
          };
        });
        break;
      }
      default:
        break;
    }
  }, [activeCall?.callId,activeCall?.status]);

  useEffect(()=>{if(!authToken){setGameInvite(null);setLudoEvents([])}},[authToken]);
  useEffect(()=>{
    if(!gameInvite)return;
    const timeout=setTimeout(()=>setGameInvite(null),60000);
    return ()=>clearTimeout(timeout);
  },[gameInvite]);
  const { sendEvent,connectionState } = useMessengerSocket({
    authToken: adminPage ? null : authToken,
    onServerEvent: handleServerEvent,
    onReconnectSync: ()=>void fetchBootstrap(true),
  });
  useEffect(()=>{
    if (!authToken) return;
    function openPush(hash:string) {
      if(hash==='#people'){
        setActiveTab('people');setMobileShowThread(false);void fetchBootstrap();
      } else if(hash==='#alerts')setShowNotificationsDrawer(true);
      else if(hash.startsWith('#chat=')){
        const id=new URLSearchParams(hash.slice(1)).get('chat');
        if(!id || !conversations.some(c=>c.id===id))return;
        pendingBubbleConversationIdRef.current=id;
        setActiveTab('chats');setSelectedConversationId(id);setMobileShowThread(true);
      } else return;
      if(location.hash===hash)history.replaceState(history.state,'',location.pathname+location.search);
    }
    function message(e:MessageEvent){
      if(e.data?.type==='chatter-push-open'&&typeof e.data.hash==='string')openPush(e.data.hash);
    }
    openPush(location.hash);
    navigator.serviceWorker?.addEventListener('message',message);
    return ()=>navigator.serviceWorker?.removeEventListener('message',message);
  },[authToken,conversations,fetchBootstrap]);

  const startCall = (media: 'audio' | 'video') => {
    if (!selectedConversation || selectedConversation.type !== 'direct' || !currentUser) return;
    const peerId = selectedConversation.participantIds.find((id) => id !== currentUser.id);
    if (!peerId) return;
    const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    setCallSignals([]);
    setCallError('');
    setActiveCall({ callId, conversationId: selectedConversation.id, peerId, media, status: 'calling', isCaller: true });
    const sent = sendEvent({ type: 'call:invite', payload: { callId, conversationId: selectedConversation.id, targetUserId: peerId, media } });
    if (!sent) {
      setCallError('Chatter is reconnecting. Please wait a moment and try the call again.');
      setActiveCall((current) => current ? { ...current, status: 'ended' } : current);
    }
  };
  const respondToCall = (accept: boolean) => {
    if (!activeCall) return;
    const eventType = accept ? 'call:accept' : 'call:decline';
    sendEvent({ type: eventType, payload: { callId: activeCall.callId, conversationId: activeCall.conversationId, targetUserId: activeCall.peerId, media: activeCall.media } });
    if (accept) setActiveCall((current) => current ? { ...current, status: 'accepted' } : null);
    else setActiveCall(null);
  };
  const endCall = () => {
    if (!activeCall) return;
    sendEvent({ type: 'call:end', payload: { callId: activeCall.callId, conversationId: activeCall.conversationId, targetUserId: activeCall.peerId, media: activeCall.media } });
    setActiveCall(null);
    setCallSignals([]);
  };


  type SignalPayload=Parameters<React.ComponentProps<typeof CallOverlay>['onSignal']>[0];
  const queuedSignals=useRef<SignalPayload[]>([]);
  useEffect(()=>{
    queuedSignals.current=queuedSignals.current.filter(item=>item.callId===activeCall?.callId&&activeCall.status==='accepted');
    if(connectionState!=='connected')return;
    while(queuedSignals.current.length){
      if(!sendEvent({type:'call:signal',payload:queuedSignals.current[0]}))break;
      queuedSignals.current.shift();
    }
  },[connectionState,activeCall?.callId,activeCall?.status,sendEvent]);
  const sendCallSignal = useCallback((payload: {
    callId: string;
    conversationId: string;
    targetUserId: string;
    kind: 'description' | 'candidate';
    description?: RTCSessionDescriptionInit;
    candidate?: RTCIceCandidateInit;
  }) => {
    if(!sendEvent({type:'call:signal',payload}))queuedSignals.current=[...queuedSignals.current,payload].slice(-100);
  }, [sendEvent]);

  const usersById = useMemo(() => {
    const map: Record<string, UserProfile> = {};
    for (const u of users) {
      map[u.id] = u;
    }
    return map;
  }, [users]);

  const noticeName=activeCall?usersById[activeCall.peerId]?.name:undefined;
  useEffect(()=>{
    const bridge=(window as Window & {ReactNativeWebView?:{postMessage:(msg:string)=>void}}).ReactNativeWebView;
    if(!activeCall||!bridge||window!==window.top)return;
    const {callId:id,status,media}=activeCall;
    if(status!=='incoming'&&status!=='accepted')return;
    const post=(value:string)=>bridge.postMessage(JSON.stringify({type:'callNotice',id,status:value,name:noticeName,video:media==='video'}));
    post(status);
    const ready=()=>post(status);
    window.addEventListener('chatter-push-ready',ready);
    return ()=>{window.removeEventListener('chatter-push-ready',ready);post('closed');};
  },[activeCall?.callId,activeCall?.status,noticeName]);
  useEffect(()=>{
    const bridge=(window as Window & {ReactNativeWebView?:{postMessage:(msg:string)=>void}}).ReactNativeWebView;
    if(!bridge||!activeCall||connectionState!=='connected'||window!==window.top)return;
    const {callId:id,status}=activeCall;
    if(status!=='incoming'&&status!=='accepted')return;
    const act=(e:Event)=>{
      const detail=(e as CustomEvent).detail;
      if(detail?.id!==id)return;
      if(detail.action==='answer'&&status==='incoming')respondToCall(true);
      if(detail.action==='decline'&&status==='incoming')respondToCall(false);
      if(detail.action==='end'&&status==='accepted')endCall();
    };
    const poll=()=>bridge.postMessage(JSON.stringify({type:'callNotice',id,status:'poll'}));
    window.addEventListener('chatter:call-button',act);
    poll();
    const timer=setInterval(poll,700);
    return ()=>{clearInterval(timer);window.removeEventListener('chatter:call-button',act);};
  },[activeCall?.callId,activeCall?.status,connectionState]);

  const currentUser = usersById[currentUserId] ?? users[0] ?? null;

  const userConversations = useMemo(
    () =>
      sortConversationsByRecent(
        conversations.filter((c) => c.participantIds.includes(currentUserId)),
        messages
      ),
    [conversations, messages, currentUserId]
  );

  useEffect(() => {
    const pendingBubbleId = pendingBubbleConversationIdRef.current;
    if (pendingBubbleId && userConversations.some((c) => c.id === pendingBubbleId)) {
      if (selectedConversationId !== pendingBubbleId) {
        setSelectedConversationId(pendingBubbleId);
      } else {
        pendingBubbleConversationIdRef.current = null;
      }
      return;
    }
    if (userConversations.length === 0) {
      setSelectedConversationId(null);
      return;
    }
    if (
      !selectedConversationId ||
      !userConversations.some((c) => c.id === selectedConversationId)
    ) {
      setSelectedConversationId(userConversations[0].id);
    }
  }, [userConversations, selectedConversationId]);

  const selectedConversation = useMemo(
    () =>
      conversations.find((c) => c.id === selectedConversationId) ?? null,
    [conversations, selectedConversationId]
  );

  const selectedMessages = useMemo(
    () =>
      selectedConversation
        ? messages.filter((m) => m.conversationId === selectedConversation.id)
        : [],
    [messages, selectedConversation]
  );

  useEffect(() => {
    if (!selectedConversation || !currentUser || !authToken) return;
    const unread = getUnreadCount(
      selectedConversation.id,
      messages,
      currentUser.id
    );
    if (unread > 0) {
      sendEvent({
        type: 'conversation:read',
        payload: {
          conversationId: selectedConversation.id,
          userId: currentUser.id,
        },
      });
    }
  }, [selectedConversation, messages, currentUser, authToken, sendEvent]);

  const totalUnread = useMemo(() => {
    if (!currentUser) return 0;
    return userConversations.reduce(
      (sum, conv) => sum + getUnreadCount(conv.id, messages, currentUser.id),
      0
    );
  }, [userConversations, messages, currentUser]);

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const handleSelectConversation = (conversationId: string) => {
    pendingBubbleConversationIdRef.current = null;
    setSelectedConversationId(conversationId);
    setMobileShowThread(true);
    setActiveTab('chats');
  };

  const handleSendFriendRequest = async (userId: string) => {
    if (!authToken) return;
    const response = await fetch(`/api/friend-requests/${userId}`, { method: 'POST', headers: { Authorization: `Bearer ${authToken}` } });
    const payload = await response.json() as { friendRequest?: FriendRequest; error?: string };
    if (!response.ok || !payload.friendRequest) throw new Error(payload.error ?? 'Could not send contact request.');
    setFriendRequests((prev) => [...prev.filter((item) => item.id !== payload.friendRequest!.id), payload.friendRequest!]);
  };

  const handleSearchUserByEmail = async (email: string): Promise<UserProfile> => {
    if (!authToken) throw new Error('Sign in required.');
    const response = await fetch(`/api/users/search?email=${encodeURIComponent(email)}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const payload = await response.json() as { user?: UserProfile; error?: string };
    if (!response.ok || !payload.user) {
      throw new Error(payload.error ?? 'Could not find that Chatter account.');
    }
    return payload.user;
  };

  const handleRespondFriendRequest = async (requestId: string, action: 'accept' | 'reject') => {
    if (!authToken) return;
    const response = await fetch(`/api/friend-requests/${requestId}/respond`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` }, body: JSON.stringify({ action }) });
    const payload = await response.json() as { friendRequest?: FriendRequest; error?: string };
    if (!response.ok || !payload.friendRequest) throw new Error(payload.error ?? 'Could not update request.');
    setFriendRequests((prev) => prev.map((item) => item.id === requestId ? payload.friendRequest! : item));
    if (action === 'accept') await fetchBootstrap();
  };

  const handleStartDirectChat = async (peerUserId: string) => {
    if (!currentUser || !authToken) return;
    const response = await fetch('/api/conversations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        participantIds: [currentUser.id, peerUserId],
        type: 'direct',
      }),
    });
    const payload = (await response.json()) as {
      conversation?: Conversation;
    };
    if (response.ok && payload.conversation) {
      const conv = payload.conversation;
      setConversations((prev) =>
        prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]
      );
      setSelectedConversationId(conv.id);
      setMobileShowThread(true);
      setActiveTab('chats');
    }
  };

  const handleCreateConversation = async (
    participantIds: string[],
    title?: string
  ) => {
    if (!authToken) throw new Error('Sign in required.');
    const response = await fetch('/api/conversations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        participantIds,
        title,
        type: participantIds.length > 2 ? 'group' : 'direct',
      }),
    });
    const payload = (await response.json()) as {
      conversation?: Conversation;
      error?: string;
    };
    if (!response.ok || !payload.conversation) {
      throw new Error(payload.error ?? 'Could not create conversation.');
    }
    const conv = payload.conversation;
    setConversations((prev) =>
      prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]
    );
    setSelectedConversationId(conv.id);
    setMobileShowThread(true);
    setActiveTab('chats');
  };

  const handleSendMessage = (payload: {
    text: string;
    imageUrl?: string;
    imageCaption?: string;
    audioUrl?: string;
    replyToId?: string;
  }) => {
    if (!selectedConversation || !currentUser || !authToken) return;
    const clientTempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const optimistic: Message = {
      id: clientTempId,
      conversationId: selectedConversation.id,
      senderId: currentUser.id,
      text: payload.text,
      imageUrl: payload.imageUrl,
      imageCaption: payload.imageCaption,
      audioUrl: payload.audioUrl,
      replyToId: payload.replyToId,
      createdAt: Date.now(),
      reactions: [],
      readBy: [currentUser.id],
    };

    setMessages((prev) => [...prev, optimistic]);
    sendEvent({
      type: 'message:send',
      payload: {
        clientTempId,
        conversationId: selectedConversation.id,
        senderId: currentUser.id,
        text: payload.text,
        imageUrl: payload.imageUrl,
        imageCaption: payload.imageCaption,
        audioUrl: payload.audioUrl,
        replyToId: payload.replyToId,
      },
    });
  };


  const handleSendStoryReply = async (recipientId: string, text: string) => {
    if (!currentUser || !authToken) throw new Error('Sign in required.');
    const response = await fetch('/api/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + authToken },
      body: JSON.stringify({ participantIds: [currentUser.id, recipientId], type: 'direct' }),
    });
    const payload = await response.json() as { conversation?: Conversation; error?: string };
    if (!response.ok || !payload.conversation) throw new Error(payload.error ?? 'Could not open the inbox conversation.');
    const conversation = payload.conversation;
    setConversations(prev => prev.some(item => item.id === conversation.id) ? prev : [conversation, ...prev]);
    const clientTempId = 'temp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    const message: Message = {
      id: clientTempId,
      conversationId: conversation.id,
      senderId: currentUser.id,
      text,
      createdAt: Date.now(),
      reactions: [],
      readBy: [currentUser.id],
    };
    setMessages(prev => [...prev, message]);
    sendEvent({
      type: 'message:send',
      payload: { clientTempId, conversationId: conversation.id, senderId: currentUser.id, text },
    });
    setSelectedConversationId(conversation.id);
    setMobileShowThread(true);
    setActiveTab('chats');
  };

  const handleReactMessage = (messageId: string, emoji: string) => {
    if (!selectedConversation || !currentUser) return;
    sendEvent({
      type: 'message:react',
      payload: {
        conversationId: selectedConversation.id,
        messageId,
        userId: currentUser.id,
        emoji,
      },
    });
  };

  const handleEditMessage = async (messageId: string, text: string) => {
    if (!authToken) throw new Error('Authentication required.');
    const response = await fetch(`/api/messages/${messageId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ text }),
    });
    const payload = (await response.json()) as {
      message?: Message;
      error?: string;
    };
    if (!response.ok || !payload.message) {
      throw new Error(payload.error ?? 'Unable to edit message.');
    }
    const updated = payload.message;
    setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
  };

  const handleDeleteMessage = async (messageId: string) => {
    if (!authToken) return;
    const response = await fetch(`/api/messages/${messageId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (response.ok) {
      const payload = (await response.json()) as { message?: Message };
      if (payload.message) {
        const updated = payload.message;
        setMessages((prev) =>
          prev.map((m) => (m.id === updated.id ? updated : m))
        );
      }
    }
  };

  const handleTypingChange = (isTyping: boolean) => {
    if (!selectedConversation || !currentUser) return;
    sendEvent({
      type: isTyping ? 'typing:start' : 'typing:stop',
      payload: {
        conversationId: selectedConversation.id,
        userId: currentUser.id,
      },
    });
  };

  const handleUpdateThemeColor = async (color: ChatThemeColor) => {
    if (!selectedConversation || !authToken) return;
    const response = await fetch(
      `/api/conversations/${selectedConversation.id}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ themeColor: color }),
      }
    );
    if (response.ok) {
      const { conversation } = (await response.json()) as {
        conversation: Conversation;
      };
      setConversations((prev) =>
        prev.map((c) => (c.id === conversation.id ? conversation : c))
      );
    }
  };

  const handleToggleMute = async () => {
    if (!selectedConversation || !currentUser || !authToken) return;
    const response = await fetch(
      `/api/conversations/${selectedConversation.id}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ toggleMuteForUserId: currentUser.id }),
      }
    );
    if (response.ok) {
      const { conversation } = (await response.json()) as {
        conversation: Conversation;
      };
      setConversations((prev) =>
        prev.map((c) => (c.id === conversation.id ? conversation : c))
      );
    }
  };

  const handleSaveProfile = async (
    userId: string,
    updates: Partial<UserProfile>
  ) => {
    if (!authToken) throw new Error('Authentication required.');
    const response = await fetch(`/api/users/${userId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(updates),
    });
    const payload = (await response.json()) as {
      user?: UserProfile;
      error?: string;
    };
    if (!response.ok || !payload.user) {
      throw new Error(payload.error ?? 'Unable to update profile.');
    }
    const updatedUser = payload.user;
    setUsers((prev) =>
      prev.map((u) => (u.id === updatedUser.id ? updatedUser : u))
    );
  };

  const handleSwitchUser = (_targetUser: UserProfile) => {
    if (authToken) {
      void unregisterApp().catch(()=>{});
      if ('serviceWorker' in navigator && 'PushManager' in window) {
        void navigator.serviceWorker.ready.then(async reg=>{
          const sub=await reg.pushManager.getSubscription();
          if(!sub)return;
          await sub.unsubscribe();
          await fetch('/api/push/subscribe',{method:'DELETE',headers:{'Content-Type':'application/json',Authorization:'Bearer '+authToken},body:JSON.stringify({endpoint:sub.endpoint})});
        }).catch(()=>{});
      }
      void fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
    }
    setAuthToken(null);
    setAdminToken(null);
    setCurrentUserId('');
    setMobileShowThread(false);
    setAuthModalState({ open: true, tab: 'signin' });
  };

  const handleAuthSuccess = (token: string, user: UserProfile) => {
    // Close the sign-in/register modal as soon as authentication succeeds.
    setAuthModalState((prev) => ({ ...prev, open: false }));
    setIsLoading(true);
    setAuthToken(token);
    setAdminToken(null);
    setCurrentUserId(user.id);
    setUsers((prev) => {
      const exists = prev.some((u) => u.id === user.id);
      if (!exists) return [...prev, user];
      return prev.map((u) => (u.id === user.id ? user : u));
    });
    setMobileShowThread(false);
  };

  // News Feed API handlers
  const handleCreateFeedPost = async (input: {
    text: string;
    imageUrl?: string;
    locationTag?: string;
    audience?: PostAudience;
  }) => {
    if (!authToken) throw new Error('Sign in required to publish.');
    const response = await fetch('/api/feed', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(input),
    });
    const payload = (await response.json()) as {
      post?: FeedPost;
      error?: string;
    };
    if (!response.ok || !payload.post) {
      throw new Error(payload.error ?? 'Unable to publish post.');
    }
    const created = payload.post;
    setFeedPosts((prev) =>
      prev.some((p) => p.id === created.id) ? prev : [created, ...prev]
    );
  };

  const handleEditFeedPost = async (
    postId: string,
    updates: { text: string; locationTag?: string; audience?: PostAudience }
  ) => {
    if (!authToken) throw new Error('Sign in required to edit post.');
    const response = await fetch(`/api/feed/${postId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(updates),
    });
    const payload = (await response.json()) as {
      post?: FeedPost;
      error?: string;
    };
    if (!response.ok || !payload.post) {
      throw new Error(payload.error ?? 'Unable to update post.');
    }
    const updated = payload.post;
    setFeedPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleToggleFeedLike = async (postId: string) => {
    if (!authToken) return;
    const response = await fetch(`/api/feed/${postId}/like`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (response.ok) {
      const { post } = (await response.json()) as { post: FeedPost };
      setFeedPosts((prev) => prev.map((p) => (p.id === post.id ? post : p)));
    }
  };

  const handleAddFeedComment = async (postId: string, text: string) => {
    if (!authToken) return;
    const response = await fetch(`/api/feed/${postId}/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ text }),
    });
    if (response.ok) {
      const { post } = (await response.json()) as { post: FeedPost };
      setFeedPosts((prev) => prev.map((p) => (p.id === post.id ? post : p)));
    }
  };

  const handleDeleteFeedPost = async (postId: string) => {
    const token = adminToken || authToken;
    if (!token) return;
    const response = await fetch(`/api/feed/${postId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.ok) {
      setFeedPosts((prev) => prev.filter((p) => p.id !== postId));
    }
  };

  const handleToggleBlockUser = async (targetUserId: string) => {
    if (!authToken) return;
    const response = await fetch(`/api/users/${targetUserId}/block`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (response.ok) {
      const { user } = (await response.json()) as { user: UserProfile };
      setUsers((prev) => prev.map((u) => (u.id === user.id ? user : u)));
    }
  };

  const handleLogoutAllDevices = async (): Promise<string> => {
    if (!authToken) throw new Error('Authentication required.');
    const response = await fetch('/api/auth/logout-all', {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const payload = (await response.json()) as {
      token?: string;
      user?: UserProfile;
      message?: string;
      error?: string;
    };
    if (!response.ok || !payload.token || !payload.user) {
      throw new Error(payload.error ?? 'Unable to revoke other sessions.');
    }
    setAuthToken(payload.token);
    setAdminToken(null);
    const updatedUser = payload.user;
    setUsers((prev) =>
      prev.map((u) => (u.id === updatedUser.id ? updatedUser : u))
    );
    return payload.message ?? 'Signed out all other devices.';
  };

  const handleSubmitReport = async (reason: ReportReason, details: string) => {
    if (!authToken || !reportTarget) throw new Error('Authentication required.');
    const response = await fetch('/api/reports', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        targetType: reportTarget.targetType,
        targetId: reportTarget.targetId,
        reason,
        details,
      }),
    });
    const payload = (await response.json()) as { error?: string };
    if (!response.ok) {
      throw new Error(payload.error ?? 'Unable to submit report.');
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    if (!authToken) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    await fetch('/api/notifications/read', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({}),
    });
  };

  const handleClearNotificationHistory = async () => {
    if (!authToken || !window.confirm('Clear all your notification history? This cannot be undone.')) return;
    const response = await fetch('/api/notifications', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const payload = (await response.json()) as { error?: string };
    if (!response.ok) {
      window.alert(payload.error ?? 'Unable to clear notification history.');
      return;
    }
    setNotifications([]);
  };

  const handleSelectNotification = async (notif: NotificationItem) => {
    if (!notif.read && authToken) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n))
      );
      void fetch('/api/notifications/read', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ notificationId: notif.id }),
      });
    }
    setShowNotificationsDrawer(false);
    if (notif.targetType === 'conversation') {
      setActiveTab('chats');
      setSelectedConversationId(notif.targetId);
      setMobileShowThread(true);
    } else if (notif.targetType === 'post') {
      setActiveTab('feed');
    } else if (notif.targetType === 'story') {
      setActiveTab('stories');
    } else if (notif.targetType === 'admin') {
      setActiveTab('admin');
    }
  };

  const handleToggleDesktopAlerts = async () => {
    if (desktopAlertsEnabled) {
      setDesktopAlertsEnabled(false);
      return;
    }
    if (typeof Notification === 'undefined') return;
    if (Notification.permission === 'granted') {
      setDesktopAlertsEnabled(true);
    } else if (Notification.permission === 'default') {
      const result = await Notification.requestPermission();
      if (result === 'granted') {
        setDesktopAlertsEnabled(true);
      }
    }
  };

  if (!authToken && !isSessionChecking) {
    return (
      <div className="flex h-full min-h-screen items-center justify-center bg-white dark:bg-[#18191A]">
        <AuthModal openOrbit={adminPage?undefined:openOrbit}
          initialTab={authModalState.tab}
          prefillIdentifier={authModalState.prefill}
          onClose={() => setAuthModalState((prev) => ({ ...prev, open: true }))}
          onAuthSuccess={handleAuthSuccess}
        />
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center bg-white dark:bg-[#18191A]">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-3 border-[#0084FF]/25 border-t-[#0084FF]" />
          <p className="mt-3 text-sm font-medium text-[#65676B] dark:text-[#B0B3B8]">
            Loading Chatter...
          </p>
        </div>
      </div>
    );
  }

  if (loadError || !currentUser) {
    return (
      <div className="flex h-full items-center justify-center bg-white p-6 dark:bg-[#18191A]">
        <div className="max-w-sm text-center">
          <h1 className="font-display text-lg font-bold text-[#050505] dark:text-[#E4E6EB]">
            Unable to load Chatter
          </h1>
          <p className="mt-1 text-sm text-[#65676B] dark:text-[#B0B3B8]">
            {loadError ?? 'No user accounts available.'}
          </p>
          <button
            type="button"
            onClick={() => void fetchBootstrap()}
            className="mt-4 rounded-xl bg-[#0084FF] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0073E6]"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (adminPage) return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-slate-50 dark:bg-[#18191A] dark:text-white">
      <header className="flex items-center justify-between border-b border-slate-200 px-5 py-3 dark:border-slate-700">
        <strong>Chatter Admin</strong>
        <a className="text-sm font-semibold text-blue-600 dark:text-blue-300" href="/">Back to Chatter</a>
      </header>
      <AdminDashboard
            authToken={authToken}
            adminToken={adminToken}
            onAdminAuthenticated={(token) => setAdminToken(token)}
            onLockAdmin={() => setAdminToken(null)}
            users={users}
            usersById={usersById}
            onlineUserIds={onlineUserIds}
            messages={messages}
            feedPosts={feedPosts}
            currentUser={currentUser}
            onUserUpdated={(updated) =>
              setUsers((prev) =>
                prev.map((u) => (u.id === updated.id ? updated : u))
              )
            }
            onPostDeleted={(postId) =>
              setFeedPosts((prev) => prev.filter((p) => p.id !== postId))
            }
          />
    </div>
  );

  const modalProfileUser = profileModalUserId
    ? usersById[profileModalUserId] ?? null
    : null;

  const isSidebarTab =
    activeTab === 'chats' || activeTab === 'people' || activeTab === 'media';

  return (
    <div ref={listRoot} className="flex h-full w-full overflow-hidden bg-white dark:bg-[#18191A]">
      {refreshHint && <div role="status" style={{top:'calc(env(safe-area-inset-top, 0px) + 4.5rem)'}}
        className="pointer-events-none fixed left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-lg dark:bg-white dark:text-slate-900">
        {refreshHint === 'Refreshing…' && <span className="size-4 rounded-full border-2 border-current border-t-transparent motion-safe:animate-spin" />}
        {refreshHint}
      </div>}
      {gameInvite && !ludoEvents.some(e=>e.type==='ludo:room') && <div role="dialog" aria-label="Ludo invitation" className="fixed inset-x-3 top-4 z-[120] mx-auto max-w-sm rounded-3xl bg-indigo-950 p-5 text-white shadow-xl">
        <p className="text-xs font-bold uppercase tracking-widest text-violet-300">Ludo invitation</p>
        <p className="my-3 text-lg font-bold">{gameInvite.fromUser.name} invited you to play</p>
        <div className="flex gap-3">
          <button className="flex-1 rounded-xl bg-white/10 py-3" onClick={()=>setGameInvite(null)}>Decline</button>
          <button className="flex-1 rounded-xl bg-violet-500 py-3 font-bold" disabled={connectionState!=='connected'} onClick={()=>{
            if(sendEvent({type:'ludo:join',payload:{code:gameInvite.roomCode}})){
              setGame('ludo');setActiveTab('games');setGameInvite(null);
            }
          }}>Join game</button>
        </div>
      </div>}
      {remind && !pushSubscribed && !activeCall && !showBubbleSetup && !showNotificationsDrawer && !gameInvite && (
        <aside role="dialog" aria-labelledby="notify-title" className="fixed inset-x-3 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-[120] mx-auto max-w-sm rounded-3xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl">
          <h2 id="notify-title" className="text-lg font-bold">Turn on notifications?</h2>
          <p className="mt-1 text-sm text-slate-600">Get alerts for messages, calls and friend requests when Chatter is in the background.</p>
          {pushPermission==='denied' ? (
            <p role="status" className="mt-3 text-sm">{/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1
              ? 'Open Settings → Notifications → Chatter and turn on Allow Notifications.'
              : 'Allow notifications for Chatter in your browser’s site settings.'}</p>
          ) : pushError && <p role="status" className="mt-3 text-sm">{pushError}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={dismissReminder} className="min-h-11 rounded-full px-4 font-semibold text-slate-600">Not now</button>
            {pushPermission!=='denied' && <button type="button" disabled={pushBusy} onClick={()=>void enableFromReminder()} className="min-h-11 rounded-full bg-blue-600 px-5 font-semibold text-white disabled:opacity-60">{pushBusy?'Checking…':pushError?'Retry':'Allow notifications'}</button>}
          </div>
        </aside>
      )}
      {showBubbleSetup && (
        <BubbleSetupPrompt
          onClose={() => {
            try { localStorage.setItem('chatter_bubble_setup_seen_v1', 'yes'); } catch { /* ignore storage errors */ }
            setShowBubbleSetup(false);
          }}
        />
      )}
      <OfflineBanner />
      <AppUpdateBanner />
      <NavRail
        activeTab={activeTab}
        onSelectTab={selectTab}
        totalUnread={totalUnread}
        unreadNotifications={unreadNotifications}
        currentUser={currentUser}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        onOpenMyProfile={() => setProfileModalUserId(currentUser.id)}
        onOpenNotifications={() => setShowNotificationsDrawer(true)}
      />

      {/* Full-width News Feed View */}
      {activeTab === 'feed' && (
        <div className="flex h-full min-w-0 flex-1 flex-col">
          <NewsFeed
            posts={feedPosts}
            liveRooms={liveRooms}
            liveEvents={liveEvents}
            sendLiveEvent={sendEvent}
            onStartLive={() => setShowLiveStudio(true)}
            conversations={conversations}
            usersById={usersById}
            onlineUserIds={onlineUserIds}
            currentUser={currentUser}
            authToken={authToken ?? ''}
            unreadNotifications={unreadNotifications}
            onOpenNotifications={() => setShowNotificationsDrawer(true)}
            onCreatePost={handleCreateFeedPost}
            onEditPost={handleEditFeedPost}
            onToggleLike={handleToggleFeedLike}
            onAddComment={handleAddFeedComment}
            onDeletePost={handleDeleteFeedPost}
            onReportPost={(post) => {
              const author = usersById[post.authorId];
              setReportTarget({
                targetType: 'post',
                targetId: post.id,
                targetLabel: `post by ${author?.name ?? 'member'}`,
              });
            }}
            onOpenUserProfile={(user) => setProfileModalUserId(user.id)}
            onOpenImageLightbox={(msg) => setLightboxMessage(msg)}
            onSendStoryReply={handleSendStoryReply}
          />
          <MobileBottomNavigation activeTab={activeTab} onSelectTab={selectTab} />
        </div>
      )}


      {showLiveStudio && (
        <LivePage
          currentUser={currentUser}
          events={liveEvents}
          sendEvent={sendEvent}
          onClose={() => setShowLiveStudio(false)}
        />
      )}

      {/* Full-width Admin Console View */}
      {activeTab === 'admin' && (
        <div className="flex h-full min-w-0 flex-1 flex-col">
          <AdminDashboard
            authToken={authToken}
            adminToken={adminToken}
            onAdminAuthenticated={(token) => setAdminToken(token)}
            onLockAdmin={() => setAdminToken(null)}
            users={users}
            usersById={usersById}
            onlineUserIds={onlineUserIds}
            messages={messages}
            feedPosts={feedPosts}
            currentUser={currentUser}
            onUserUpdated={(updated) =>
              setUsers((prev) =>
                prev.map((u) => (u.id === updated.id ? updated : u))
              )
            }
            onPostDeleted={(postId) =>
              setFeedPosts((prev) => prev.filter((p) => p.id !== postId))
            }
          />
          <MobileBottomNavigation activeTab={activeTab} onSelectTab={selectTab} />
        </div>
      )}

      {activeTab === 'games' && (
        <div className="flex h-full min-w-0 flex-1 flex-col">
          {game==='orbit'?<div className="flex min-h-0 flex-1 flex-col">
            <button className="self-start px-4 py-3 font-semibold text-blue-600" onClick={()=>setGame(null)}>← Games</button>
            <ChatterGames.Provider value={{
              friends:users.filter(u=>friendRequests.some(r=>r.status==='accepted'&&((r.senderId===currentUser.id&&r.recipientId===u.id)||(r.recipientId===currentUser.id&&r.senderId===u.id)))).map(u=>({id:u.id,name:u.name,online:onlineUserIds.has(u.id)})),
              invite:handleSendStoryReply,post:text=>handleCreateFeedPost({text,audience:'contacts'})
            }}><Arcade role="player" embedded/></ChatterGames.Provider>
          </div>:<GamePicker token={authToken ?? ''} game={game} select={setGame}>
          <LudoGame
            currentUser={currentUser}
            friends={users.filter((user) => friendRequests.some((request) =>
              request.status === 'accepted' &&
              ((request.senderId === currentUser.id && request.recipientId === user.id) ||
               (request.recipientId === currentUser.id && request.senderId === user.id))
            ))}
            onlineUserIds={onlineUserIds}
            sendEvent={sendEvent}
            token={authToken ?? ''} online={connectionState==='connected'}
            events={ludoEvents}
          />
          </GamePicker>}
          <MobileBottomNavigation activeTab={activeTab} onSelectTab={selectTab} />
        </div>
      )}

      {/* Messaging 3-Pane Workspace (Chats / People / Media) */}
      {isSidebarTab && (
        <>
          <div
            className={`${
              mobileShowThread ? 'hidden md:flex' : 'flex w-full md:w-auto'
            } h-full shrink-0`}
          >
            <ConversationSidebar
              activeTab={activeTab}
              onSelectTab={selectTab}
              users={users}
              friendRequests={friendRequests}
              onSendFriendRequest={handleSendFriendRequest}
              onSearchByEmail={handleSearchUserByEmail}
              onRespondFriendRequest={handleRespondFriendRequest}
              usersById={usersById}
              conversations={conversations}
              messages={messages}
              onlineUserIds={onlineUserIds}
              typingByConv={typingByConv}
              currentUser={currentUser}
              selectedConversationId={selectedConversationId}
              onSelectConversation={handleSelectConversation}
              onStartDirectChat={(uid) => void handleStartDirectChat(uid)}
              onOpenNewConversation={() => setShowNewConversationModal(true)}
              onOpenUserProfile={(user) => setProfileModalUserId(user.id)}
              onOpenMyProfile={() => setProfileModalUserId(currentUser.id)}
              onSignOut={() => handleSwitchUser(currentUser)}
              onOpenImageLightbox={(msg) => setLightboxMessage(msg)}
              isDark={isDark}
              onToggleTheme={() => setIsDark((prev) => !prev)}
              totalUnread={totalUnread}
              unreadNotifications={unreadNotifications}
              onOpenNotifications={() => setShowNotificationsDrawer(true)}
            />
          </div>

          <div
            className={`${
              mobileShowThread ? 'flex' : 'hidden md:flex'
            } h-full min-w-0 flex-1`}
          >
            <ChatThread
              conversation={selectedConversation}
              messages={selectedMessages}
              usersById={usersById}
              onlineUserIds={onlineUserIds}
              typingUserIds={
                selectedConversation
                  ? typingByConv[selectedConversation.id] ?? []
                  : []
              }
              currentUser={currentUser}
              authToken={authToken ?? ''}
              showInfoDrawer={showInfoDrawer}
              onToggleInfoDrawer={() => setShowInfoDrawer((prev) => !prev)}
              onBackMobile={() => setMobileShowThread(false)}
              onOpenUserProfile={(user) => setProfileModalUserId(user.id)}
              onSendMessage={handleSendMessage}
              onEditMessage={handleEditMessage}
              onDeleteMessage={handleDeleteMessage}
              onReportMessage={(msg) => {
                const sender = usersById[msg.senderId];
                setReportTarget({
                  targetType: 'message',
                  targetId: msg.id,
                  targetLabel: `message from ${sender?.name ?? 'member'}`,
                });
              }}
              onReactMessage={handleReactMessage}
              onTypingChange={handleTypingChange}
              onOpenImageLightbox={(msg) => setLightboxMessage(msg)}
              onStartCall={startCall}
            />
          </div>

          {showInfoDrawer && selectedConversation && (
            <>
              <div
                aria-hidden="true"
                onClick={() => setShowInfoDrawer(false)}
                className="fixed inset-0 z-20 bg-black/40 lg:hidden"
              />
              <div className="fixed inset-y-0 right-0 z-30 flex lg:static">
                <InfoDrawer
                  conversation={selectedConversation}
                  messages={selectedMessages}
                  usersById={usersById}
                  onlineUserIds={onlineUserIds}
                  currentUser={currentUser}
                  onClose={() => setShowInfoDrawer(false)}
                  onOpenUserProfile={(user) => setProfileModalUserId(user.id)}
                  onUpdateThemeColor={(color) =>
                    void handleUpdateThemeColor(color)
                  }
                  onToggleMute={() => void handleToggleMute()}
                  onOpenImageLightbox={(msg) => setLightboxMessage(msg)}
                />
              </div>
            </>
          )}
        </>
      )}

      {/* User Profile & Password Management Modal */}
      {modalProfileUser && (
        <ProfileModal
          key={modalProfileUser.id}
          profile={modalProfileUser}
          currentUser={currentUser}
          allUsers={users}
          onlineUserIds={onlineUserIds}
          authToken={authToken}
          onClose={() => setProfileModalUserId(null)}
          onSaveProfile={handleSaveProfile}
          onSwitchUser={(user) => void handleSwitchUser(user)}
          onStartDirectChat={(userId) => void handleStartDirectChat(userId)}
          onOpenAuthModal={(tab, prefill) =>
            setAuthModalState({ open: true, tab, prefill })
          }
          onProfileUpdated={(updated, newToken) => {
            if (newToken) {
              setAuthToken(newToken);
            }
            setUsers((prev) =>
              prev.map((u) => (u.id === updated.id ? updated : u))
            );
          }}
          onToggleBlockUser={handleToggleBlockUser}
          onReportUser={(user) =>
            setReportTarget({
              targetType: 'user',
              targetId: user.id,
              targetLabel: `${user.name} (@${user.username})`,
            })
          }
          onLogoutAllDevices={handleLogoutAllDevices}
        />
      )}

      {/* Notifications Drawer */}
      {showNotificationsDrawer && (
        <NotificationsDrawer authToken={authToken}
          notifications={notifications}
          usersById={usersById}
          soundEnabled={soundAlertsEnabled}
          desktopEnabled={desktopAlertsEnabled}
          pushSupported={pushSupported}
          pushSubscribed={pushSubscribed}
          pushBusy={pushBusy}
          pushError={pushError}
          onToggleSound={() => setSoundAlertsEnabled((prev) => !prev)}
          onToggleDesktop={() => void handleToggleDesktopAlerts()}
          onTogglePush={() => void togglePush()}
          onMarkAllRead={() => void handleMarkAllNotificationsRead()}
          onClearHistory={() => void handleClearNotificationHistory()}
          onSelectNotification={(notif) => void handleSelectNotification(notif)}
          onClose={() => setShowNotificationsDrawer(false)}
        />
      )}

      {/* Report Content or User Modal */}
      {reportTarget && (
        <ReportModal
          targetType={reportTarget.targetType}
          targetLabel={reportTarget.targetLabel}
          onSubmit={handleSubmitReport}
          onClose={() => setReportTarget(null)}
        />
      )}

      {authToken && connectionState!=='connected' && <div role="status" className="pointer-events-none fixed inset-x-0 top-[max(8px,env(safe-area-inset-top))] z-[100] mx-auto w-fit rounded-full bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg">{navigator.onLine?'Reconnecting to Chatter…':'Offline · Waiting for network'}</div>}
      {/* Create Account / Sign In / Reset Password Modal */}
      {authModalState.open && (
        <AuthModal
          initialTab={authModalState.tab}
          prefillIdentifier={authModalState.prefill}
          onClose={() =>
            setAuthModalState((prev) => ({ ...prev, open: false }))
          }
          onAuthSuccess={handleAuthSuccess}
        />
      )}

      {/* New Conversation Modal */}
      {showNewConversationModal && (
        <NewConversationModal
          users={users.filter((user) => friendRequests.some((request) => request.status === 'accepted' && ((request.senderId === currentUser.id && request.recipientId === user.id) || (request.recipientId === currentUser.id && request.senderId === user.id))))}
          onlineUserIds={onlineUserIds}
          currentUserId={currentUser.id}
          onClose={() => setShowNewConversationModal(false)}
          onCreateConversation={handleCreateConversation}
        />
      )}

      {socketNotice && <p role="status" className="fixed top-16 left-1/2 z-[110] -translate-x-1/2 rounded-xl bg-slate-900 p-3 text-sm text-white">{socketNotice}</p>}
      {activeCall && (
        <CallOverlay
          call={activeCall}
          authToken={authToken ?? ''}
          peerName={usersById[activeCall.peerId]?.name ?? 'Chatter contact'}
          callError={callError}
          signals={callSignals}
          isCaller={activeCall.isCaller}
          onSignal={sendCallSignal}
          onAccept={() => respondToCall(true)}
          onDecline={() => respondToCall(false)}
          onEnd={endCall}
          onClose={() => { setActiveCall(null); setCallSignals([]); }}
        />
      )}

      {/* Full-Resolution Image Lightbox */}
      {lightboxMessage && (
        <ImageLightbox
          message={lightboxMessage}
          sender={usersById[lightboxMessage.senderId]}
          onClose={() => setLightboxMessage(null)}
        />
      )}
    </div>
  );
}
