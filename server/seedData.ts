import type {
  AuditLogEntry,
  Conversation,
  FeedPost,
  StoryPost,
  FriendRequest,
  Message,
  ModerationReport,
  NotificationItem,
  UserProfile,
} from '../src/shared/types.ts';

export interface StoredUserRecord extends UserProfile {
  tokenVersion: number;
  passwordHash?: string;
  resetCodeHash?: string;
  resetCodeExpiresAt?: number;
  verifyCodeHash?: string;
  verifyCodeExpiresAt?: number;
}

export interface MessengerStoreData {
  users: StoredUserRecord[];
  conversations: Conversation[];
  messages: Message[];
  feedPosts: FeedPost[];
  stories: StoryPost[];
  notifications: NotificationItem[];
  reports: ModerationReport[];
  auditLogs: AuditLogEntry[];
  friendRequests: FriendRequest[];
  adminPasscodeHash?: string;
}

// New installations start empty. Real accounts are created through registration.
export function createSeedData(): MessengerStoreData {
  return {
    users: [],
    conversations: [],
    messages: [],
    feedPosts: [],
    stories: [],
    notifications: [],
    reports: [],
    auditLogs: [],
    friendRequests: [],
  };
}
