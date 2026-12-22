export type ChatThemeColor = '#0084FF' | '#7C3AED' | '#0D9488' | '#E11D48' | '#EA580C';

export const CHAT_THEME_COLORS: { color: ChatThemeColor; label: string }[] = [
  { color: '#0084FF', label: 'Chatter Blue' },
  { color: '#7C3AED', label: 'Iris Violet' },
  { color: '#0D9488', label: 'Ocean Teal' },
  { color: '#E11D48', label: 'Crimson Rose' },
  { color: '#EA580C', label: 'Warm Tangerine' },
];

export interface UserProfile {
  id: string;
  name: string;
  username: string;
  email: string;
  emailVerified?: boolean;
  bio: string;
  statusText: string;
  role: string;
  appRole: 'admin' | 'member';
  isSuspended?: boolean;
  hasPassword?: boolean;
  blockedUserIds?: string[];
  location: string;
  avatarUrl: string;
  coverUrl?: string;
  accentColor: string;
  showActiveStatus: boolean;
  lastSeenAt: number;
}

export interface FriendRequest {
  id: string;
  senderId: string;
  recipientId: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: number;
  updatedAt: number;
}

export interface MessageReaction {
  emoji: string;
  userId: string;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  text: string;
  imageUrl?: string;
  imageCaption?: string;
  audioUrl?: string;
  replyToId?: string;
  createdAt: number;
  editedAt?: number;
  isDeleted?: boolean;
  reactions: MessageReaction[];
  readBy: string[];
}

export interface Conversation {
  id: string;
  type: 'direct' | 'group';
  title?: string;
  participantIds: string[];
  themeColor: ChatThemeColor;
  mutedBy: string[];
  updatedAt: number;
}

export interface FeedComment {
  id: string;
  authorId: string;
  text: string;
  createdAt: number;
}

export type PostAudience = 'public' | 'contacts';

export interface StoryPost {
  id: string;
  authorId: string;
  imageUrl: string;
  createdAt: number;
  expiresAt: number;
  viewerIds: string[];
  reactions?: MessageReaction[];
}

export interface FeedPost {
  id: string;
  authorId: string;
  text: string;
  imageUrl?: string;
  locationTag?: string;
  audience?: PostAudience;
  createdAt: number;
  editedAt?: number;
  likes: string[];
  comments: FeedComment[];
}

export type NotificationType = 'mention' | 'like' | 'comment' | 'message' | 'message_reaction' | 'story_reaction' | 'report';

export interface NotificationItem {
  id: string;
  recipientId: string;
  actorId: string;
  type: NotificationType;
  targetType: 'conversation' | 'post' | 'story' | 'admin';
  targetId: string;
  previewText: string;
  createdAt: number;
  read: boolean;
}

export type ReportReason = 'spam' | 'harassment' | 'inappropriate' | 'other';
export type ReportStatus = 'pending' | 'resolved' | 'dismissed';

export interface ModerationReport {
  id: string;
  reporterId: string;
  targetType: 'post' | 'message' | 'user';
  targetId: string;
  targetOwnerId?: string;
  targetPreview: string;
  reason: ReportReason;
  details?: string;
  status: ReportStatus;
  createdAt: number;
  resolvedBy?: string;
  resolvedAt?: number;
  resolutionNote?: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  action: string;
  targetLabel: string;
  details: string;
  createdAt: number;
}

export interface AdminProductionStatus {
  dbEngine: 'neon-postgres';
  objectStorageDriver: 's3' | 'local';
  emailProvider: 'resend' | 'preview';
  vapidConfigured: boolean;
  adminPasscodeSource: 'env' | 'claimed' | 'unset';
}

export interface AdminOverview {
  health?: Record<string,number>;
  activeSocketCount: number;
  pendingReportCount: number;
  verifiedUserCount: number;
  uploadCount: number;
  uploadBytes: number;
  pushSubscriptionCount: number;
  productionStatus?: AdminProductionStatus;
}

export interface BootstrapPayload {
  users: UserProfile[];
  conversations: Conversation[];
  messages: Message[];
  feedPosts: FeedPost[];
  stories: StoryPost[];
  onlineUserIds: string[];
  friendRequests: FriendRequest[];
}

export type LudoColor = 'red' | 'green' | 'yellow' | 'blue';

export interface LudoPlayer {
  userId: string;
  name: string;
  color: LudoColor;
  tokens: number[];
}

export interface LudoChatMessage {
  id: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: number;
}

export interface VoicePacket {
  roomId: string;
  action: 'join' | 'leave' | 'offer' | 'answer' | 'ice' | 'busy';
  peer?: string;
  sdp?: string;
  ice?: RTCIceCandidateInit;
}
export interface LudoRoom {
  rules?: import('./ludoRules.ts').Rules;
  sixes?: number;
  sprint?: boolean;
  lastRoll?: number;
  rollId?: number;
  id: string;
  code: string;
  hostId: string;
  status: 'waiting' | 'playing';
  players: LudoPlayer[];
  turnIndex: number;
  dice: number | null;
  movableTokenIndexes: number[];
  winnerId?: string;
  chat: LudoChatMessage[];
  statusMessage: string;
  createdAt: number;
  updatedAt: number;
}

export type WsClientEvent =
  | { type: 'auth:identify'; token: string }
  | { type: 'ludo:voice'; payload: VoicePacket }
  | { type: 'ludo:create' }
  | { type: 'ludo:rules'; payload: {roomId:string; rules:import('./ludoRules.ts').Rules} }
  | { type: 'ludo:mode'; payload: { roomId: string; sprint: boolean } }
  | { type: 'ludo:join'; payload: { code: string } }
  | { type: 'ludo:leave'; payload: { roomId: string } }
  | { type: 'ludo:start' | 'ludo:roll'; payload: { roomId: string } }
  | { type: 'ludo:move'; payload: { roomId: string; tokenIndex: number } }
  | { type: 'ludo:chat'; payload: { roomId: string; text: string } }
  | { type: 'ludo:invite'; payload: { roomId: string; targetUserId: string } }
  | { type: 'live:list' }
  | { type: 'live:start'; payload: { title: string } }
  | { type: 'live:join' | 'live:leave'; payload: { roomId: string } }
  | { type: 'live:react'; payload: { roomId: string; emoji: string } }
  | { type: 'live:signal'; payload: { roomId: string; targetUserId: string; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit } }
  | { type: 'live:comment'; payload: { roomId: string; text: string } }
  | {
      type: 'message:send';
      payload: {
        clientTempId?: string;
        conversationId: string;
        senderId: string;
        text: string;
        imageUrl?: string;
        imageCaption?: string;
        audioUrl?: string;
        replyToId?: string;
      };
    }
  | {
      type: 'message:react';
      payload: {
        conversationId: string;
        messageId: string;
        userId: string;
        emoji: string;
      };
    }
  | {
      type: 'conversation:read';
      payload: {
        conversationId: string;
        userId: string;
      };
    }
  | { type: 'call:invite' | 'call:accept' | 'call:decline' | 'call:end'; payload: { callId: string; conversationId: string; targetUserId: string; media: 'audio' | 'video' } }
  | { type: 'call:signal'; payload: { callId: string; conversationId: string; targetUserId: string; kind: 'description' | 'candidate'; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit } }
  | {
      type: 'typing:start' | 'typing:stop';
      payload: {
        conversationId: string;
        userId: string;
      };
    };

export type WsServerEvent =
  | { type: 'presence:update'; payload: { onlineUserIds: string[] } }
  | { type: 'live:list'; payload: { rooms: LiveRoom[] } }
  | { type: 'live:started'; payload: { room: LiveRoom } }
  | { type: 'live:joined'; payload: { room: LiveRoom } }
  | { type: 'live:request-received'; payload: { roomId: string; user: { id: string; name: string; avatarUrl?: string } } }
  | { type: 'live:request-status'; payload: { roomId: string; status: 'pending' | 'approved' | 'denied' } }
  | { type: 'live:reaction'; payload: { roomId: string; reactionUserIds: Record<string, string[]> } }
  | { type: 'live:peer-joined' | 'live:peer-left'; payload: { roomId: string; userId: string } }
  | { type: 'live:signal'; payload: { roomId: string; fromUserId: string; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit } }
  | { type: 'live:comment'; payload: { roomId: string; comment: LiveComment } }
  | { type: 'live:ended'; payload: { roomId: string } }
  | { type: 'live:error'; payload: { message: string } }
  | { type: 'ludo:voice'; payload: VoicePacket }
  | { type: 'ludo:room'; payload: { room: LudoRoom } }
  | { type: 'ludo:invite-received'; payload: { roomId: string; roomCode: string; fromUser: { id: string; name: string; avatarUrl?: string } } }
  | { type: 'ludo:error'; payload: { message: string } }
  | { type: 'ludo:room-closed'; payload: { roomId: string } }
  | { type: 'message:created'; payload: { message: Message; clientTempId?: string } }
  | { type: 'message:updated'; payload: { message: Message } }
  | { type: 'message:deleted'; payload: { messageId: string; conversationId: string } }
  | { type: 'conversation:created'; payload: { conversation: Conversation } }
  | { type: 'conversation:updated'; payload: { conversation: Conversation } }
  | { type: 'conversation:read'; payload: { conversationId: string; userId: string; messageIds: string[] } }
  | { type: 'user:updated'; payload: { user: UserProfile } }
  | { type: 'feed:post:created'; payload: { post: FeedPost } }
  | { type: 'feed:post:updated'; payload: { post: FeedPost } }
  | { type: 'feed:post:deleted'; payload: { postId: string } }
  | { type: 'notification:created'; payload: { notification: NotificationItem } }
  | { type: 'typing:update'; payload: { conversationId: string; userId: string; isTyping: boolean } }
  | { type: 'call:invite' | 'call:accept' | 'call:decline' | 'call:end'; payload: { callId: string; conversationId: string; fromUserId: string; media: 'audio' | 'video' } }
  | { type: 'call:signal'; payload: { callId: string; conversationId: string; fromUserId: string; kind: 'description' | 'candidate'; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit } }
  | { type: 'error'; payload: { message: string; callId?:string } };


export interface LiveRoom {
  id: string;
  title: string;
  hostId: string;
  hostName: string;
  viewerIds: string[];
  startedAt: number;
  feedComments: LiveComment[];
  reactionUserIds: Record<string, string[]>;
}

export interface LiveComment {
  id: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: number;
}

