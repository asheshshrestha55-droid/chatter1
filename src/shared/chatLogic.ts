import type {
  Conversation,
  FeedPost,
  Message,
  MessageReaction,
  UserProfile,
} from './types';

export const MAX_MESSAGE_LENGTH = 4000;
export const MAX_POST_LENGTH = 2000;
export const MAX_COMMENT_LENGTH = 500;
export const MAX_NAME_LENGTH = 50;
export const MAX_BIO_LENGTH = 160;
export const MAX_STATUS_LENGTH = 80;
export const MIN_PASSWORD_LENGTH = 8;
export const USERNAME_PATTERN = /^[a-z0-9_.]{2,30}$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function extractMentions(text: string): string[] {
  if (!text) return [];
  const matches = text.match(/(?:^|\s)@([a-z0-9_.]{2,30})\b/gi);
  if (!matches) return [];
  const unique = new Set<string>();
  for (const raw of matches) {
    const cleaned = raw.trim().replace(/^@/, '').toLowerCase();
    if (USERNAME_PATTERN.test(cleaned)) {
      unique.add(cleaned);
    }
  }
  return Array.from(unique);
}

export interface SafeUrlPreview {
  href: string;
  hostname: string;
  pathname: string;
}

const PRIVATE_HOST_PATTERN =
  /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.0\.0\.0|\[::1?\])/i;

export function extractFirstSafeUrl(text: string): SafeUrlPreview | null {
  if (!text) return null;
  const match = text.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/i);
  if (!match) return null;
  const rawUrl = match[0].replace(/[),.!?;:]+$/, '');
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (PRIVATE_HOST_PATTERN.test(parsed.hostname)) {
      return null;
    }
    return {
      href: parsed.toString(),
      hostname: parsed.hostname.replace(/^www\./, ''),
      pathname: parsed.pathname === '/' ? '' : parsed.pathname,
    };
  } catch {
    return null;
  }
}

export function canViewFeedPost(
  post: FeedPost,
  viewerId: string,
  conversations: Conversation[],
  blockedByViewer: Set<string>,
  viewerIsAdmin = false
): boolean {
  if (blockedByViewer.has(post.authorId)) return false;
  if (post.authorId === viewerId || viewerIsAdmin) return true;
  if (!post.audience || post.audience === 'public') return true;
  return conversations.some(
    (c) =>
      c.participantIds.includes(viewerId) &&
      c.participantIds.includes(post.authorId)
  );
}

export function checkSlidingWindowLimit(
  timestamps: number[],
  nowMs: number,
  windowMs: number,
  maxAttempts: number
): { allowed: boolean; recentTimestamps: number[]; retryAfterSec: number } {
  const cutoff = nowMs - windowMs;
  const recent = timestamps.filter((t) => t > cutoff);
  if (recent.length >= maxAttempts) {
    const oldest = recent[0] ?? nowMs;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
    return { allowed: false, recentTimestamps: recent, retryAfterSec };
  }
  return {
    allowed: true,
    recentTimestamps: [...recent, nowMs],
    retryAfterSec: 0,
  };
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

export function isValidImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/api/uploads/')) return true;
  // Android Capacitor resolves uploaded media URLs to the production API host.
  if (/^https:\/\/chatter-133o\.onrender\.com\/api\/uploads\/[a-zA-Z0-9._-]+$/i.test(trimmed)) return true;
  if (trimmed.startsWith('/src/assets/images/')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return true;
  }
  return false;
}

export function validateMessagePayload(
  text: string,
  imageUrl?: string,
  audioUrl?: string
): ValidationResult {
  const trimmedText = text.trim();
  const hasImage = Boolean(imageUrl && imageUrl.trim().length > 0);
  const hasAudio = Boolean(audioUrl && audioUrl.trim().length > 0);

  if (!trimmedText && !hasImage && !hasAudio) {
    return { valid: false, error: 'Message text or an attachment is required.' };
  }
  if (trimmedText.length > MAX_MESSAGE_LENGTH) {
    return {
      valid: false,
      error: `Message cannot exceed ${MAX_MESSAGE_LENGTH} characters.`,
    };
  }
  if (hasImage && imageUrl && !isValidImageUrl(imageUrl)) {
    return { valid: false, error: 'Unsupported image attachment format.' };
  }
  if (hasAudio && audioUrl && !/^\/api\/uploads\/[a-zA-Z0-9._-]+$/.test(audioUrl.trim())) {
    return { valid: false, error: 'Unsupported voice message attachment.' };
  }
  return { valid: true };
}

export function validateFeedPostPayload(
  text: string,
  imageUrl?: string
): ValidationResult {
  const trimmedText = text.trim();
  const hasImage = Boolean(imageUrl && imageUrl.trim().length > 0);

  if (!trimmedText && !hasImage) {
    return { valid: false, error: 'Write a caption or upload a photo to post.' };
  }
  if (trimmedText.length > MAX_POST_LENGTH) {
    return {
      valid: false,
      error: `Post cannot exceed ${MAX_POST_LENGTH} characters.`,
    };
  }
  if (hasImage && imageUrl && !isValidImageUrl(imageUrl)) {
    return { valid: false, error: 'Unsupported photo format.' };
  }
  return { valid: true };
}

export function validateProfileInput(input: {
  name: string;
  username: string;
  bio?: string;
  statusText?: string;
  email?: string;
}): ValidationResult {
  const name = input.name.trim();
  const username = input.username.trim().toLowerCase();
  const bio = (input.bio ?? '').trim();
  const statusText = (input.statusText ?? '').trim();

  if (name.length < 2 || name.length > MAX_NAME_LENGTH) {
    return {
      valid: false,
      error: `Display name must be between 2 and ${MAX_NAME_LENGTH} characters.`,
    };
  }
  if (!USERNAME_PATTERN.test(username)) {
    return {
      valid: false,
      error: 'Username must be 2–30 characters using lowercase letters, numbers, dots, or underscores.',
    };
  }
  if (input.email !== undefined && !EMAIL_PATTERN.test(input.email.trim().toLowerCase())) {
    return {
      valid: false,
      error: 'Please enter a valid email address.',
    };
  }
  if (bio.length > MAX_BIO_LENGTH) {
    return {
      valid: false,
      error: `Bio cannot exceed ${MAX_BIO_LENGTH} characters.`,
    };
  }
  if (statusText.length > MAX_STATUS_LENGTH) {
    return {
      valid: false,
      error: `Status note cannot exceed ${MAX_STATUS_LENGTH} characters.`,
    };
  }
  return { valid: true };
}

export function validateRegistrationInput(input: {
  name: string;
  username: string;
  email: string;
  password: string;
}): ValidationResult {
  const base = validateProfileInput({
    name: input.name,
    username: input.username,
    email: input.email,
  });
  if (!base.valid) return base;
  if (input.password.length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
    };
  }
  return { valid: true };
}

export function toggleReaction(
  reactions: MessageReaction[],
  userId: string,
  emoji: string
): MessageReaction[] {
  const existing = reactions.find((r) => r.userId === userId);
  if (existing && existing.emoji === emoji) {
    return reactions.filter((r) => r.userId !== userId);
  }
  const withoutUser = reactions.filter((r) => r.userId !== userId);
  return [...withoutUser, { userId, emoji }];
}

export function toggleStringMembership(list: string[], id: string): string[] {
  if (list.includes(id)) {
    return list.filter((item) => item !== id);
  }
  return [...list, id];
}

export function getUnreadCount(
  conversationId: string,
  messages: Message[],
  currentUserId: string
): number {
  let count = 0;
  for (const msg of messages) {
    if (
      msg.conversationId === conversationId &&
      msg.senderId !== currentUserId &&
      !msg.readBy.includes(currentUserId)
    ) {
      count += 1;
    }
  }
  return count;
}

export interface ConversationDisplayInfo {
  title: string;
  subtitle: string;
  avatars: string[];
  primaryUser: UserProfile | null;
  isOnline: boolean;
}

export function getConversationDisplay(
  conversation: Conversation,
  currentUserId: string,
  usersById: Record<string, UserProfile>,
  onlineUserIds: Set<string>
): ConversationDisplayInfo {
  const others = conversation.participantIds
    .filter((id) => id !== currentUserId)
    .map((id) => usersById[id])
    .filter((u): u is UserProfile => Boolean(u));

  if (conversation.type === 'direct') {
    const peer = others[0] ?? usersById[currentUserId] ?? null;
    const isPeerOnline = peer
      ? peer.showActiveStatus && onlineUserIds.has(peer.id)
      : false;
    return {
      title: peer ? peer.name : 'Conversation',
      subtitle: isPeerOnline
        ? 'Active now'
        : peer?.statusText || (peer ? `@${peer.username}` : 'Offline'),
      avatars: peer ? [peer.avatarUrl] : [],
      primaryUser: peer,
      isOnline: isPeerOnline,
    };
  }

  const groupNames = others.map((u) => u.name.split(' ')[0]).slice(0, 3);
  const title =
    conversation.title?.trim() ||
    (groupNames.length > 0 ? groupNames.join(', ') : 'Group Chat');
  const anyOnline = others.some(
    (u) => u.showActiveStatus && onlineUserIds.has(u.id)
  );
  return {
    title,
    subtitle: `${conversation.participantIds.length} members`,
    avatars: others.slice(0, 2).map((u) => u.avatarUrl),
    primaryUser: null,
    isOnline: anyOnline,
  };
}

export function getLatestMessageForConversation(
  conversationId: string,
  messages: Message[]
): Message | null {
  let latest: Message | null = null;
  for (const msg of messages) {
    if (msg.conversationId === conversationId) {
      if (!latest || msg.createdAt > latest.createdAt) {
        latest = msg;
      }
    }
  }
  return latest;
}

export function sortConversationsByRecent(
  conversations: Conversation[],
  messages: Message[]
): Conversation[] {
  const latestMap = new Map<string, number>();
  for (const msg of messages) {
    const prev = latestMap.get(msg.conversationId) ?? 0;
    if (msg.createdAt > prev) {
      latestMap.set(msg.conversationId, msg.createdAt);
    }
  }
  return [...conversations].sort((a, b) => {
    const timeA = Math.max(a.updatedAt, latestMap.get(a.id) ?? 0);
    const timeB = Math.max(b.updatedAt, latestMap.get(b.id) ?? 0);
    return timeB - timeA;
  });
}

export function filterConversations(
  conversations: Conversation[],
  messages: Message[],
  usersById: Record<string, UserProfile>,
  onlineUserIds: Set<string>,
  currentUserId: string,
  query: string,
  filterMode: 'all' | 'unread'
): Conversation[] {
  const normalizedQuery = query.trim().toLowerCase();
  const sorted = sortConversationsByRecent(conversations, messages);

  return sorted.filter((conv) => {
    if (!conv.participantIds.includes(currentUserId)) {
      return false;
    }
    if (filterMode === 'unread') {
      const unread = getUnreadCount(conv.id, messages, currentUserId);
      if (unread === 0) return false;
    }
    if (!normalizedQuery) return true;

    const display = getConversationDisplay(
      conv,
      currentUserId,
      usersById,
      onlineUserIds
    );
    if (display.title.toLowerCase().includes(normalizedQuery)) {
      return true;
    }
    const matchingParticipant = conv.participantIds.some((id) => {
      const user = usersById[id];
      if (!user) return false;
      return (
        user.name.toLowerCase().includes(normalizedQuery) ||
        user.username.toLowerCase().includes(normalizedQuery)
      );
    });
    if (matchingParticipant) return true;

    return messages.some(
      (msg) =>
        msg.conversationId === conv.id &&
        (msg.text.toLowerCase().includes(normalizedQuery) ||
          (msg.imageCaption ?? '').toLowerCase().includes(normalizedQuery))
    );
  });
}

export interface GroupedMessage {
  message: Message;
  isFirstInCluster: boolean;
  isLastInCluster: boolean;
  showTimestampDivider: boolean;
}

const CLUSTER_GAP_MS = 3 * 60 * 1000;
const DIVIDER_GAP_MS = 15 * 60 * 1000;

export function groupMessagesByCluster(messages: Message[]): GroupedMessage[] {
  const sorted = [...messages].sort((a, b) => a.createdAt - b.createdAt);
  return sorted.map((msg, idx) => {
    const prev = idx > 0 ? sorted[idx - 1] : null;
    const next = idx < sorted.length - 1 ? sorted[idx + 1] : null;

    const showTimestampDivider =
      !prev || msg.createdAt - prev.createdAt >= DIVIDER_GAP_MS;

    const samePrevSender =
      Boolean(prev) &&
      prev!.senderId === msg.senderId &&
      msg.createdAt - prev!.createdAt < CLUSTER_GAP_MS &&
      !showTimestampDivider;

    const nextShowsDivider =
      Boolean(next) && next!.createdAt - msg.createdAt >= DIVIDER_GAP_MS;

    const sameNextSender =
      Boolean(next) &&
      next!.senderId === msg.senderId &&
      next!.createdAt - msg.createdAt < CLUSTER_GAP_MS &&
      !nextShowsDivider;

    return {
      message: msg,
      isFirstInCluster: !samePrevSender,
      isLastInCluster: !sameNextSender,
      showTimestampDivider,
    };
  });
}

export function formatShortTimestamp(timestampMs: number, nowMs = Date.now()): string {
  const diffMs = Math.max(0, nowMs - timestampMs);
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m`;

  const date = new Date(timestampMs);
  const now = new Date(nowMs);
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  const diffDays = Math.floor(diffMs / 86400000);
  if (diffDays < 7) {
    return date.toLocaleDateString([], { weekday: 'short' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatDividerTimestamp(timestampMs: number, nowMs = Date.now()): string {
  const date = new Date(timestampMs);
  const now = new Date(nowMs);
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const timeStr = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (sameDay) return timeStr;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();

  if (isYesterday) return `Yesterday ${timeStr}`;
  return `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })} at ${timeStr}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
