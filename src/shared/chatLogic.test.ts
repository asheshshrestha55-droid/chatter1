import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canViewFeedPost,
  checkSlidingWindowLimit,
  extractFirstSafeUrl,
  extractMentions,
  filterConversations,
  getConversationDisplay,
  getInitials,
  getUnreadCount,
  groupMessagesByCluster,
  sortConversationsByRecent,
  toggleReaction,
  toggleStringMembership,
  validateFeedPostPayload,
  validateMessagePayload,
  validateProfileInput,
  validateRegistrationInput,
} from './chatLogic';
import type { Conversation, FeedPost, Message, UserProfile } from './types';

const USERS: Record<string, UserProfile> = {
  u1: {
    id: 'u1',
    name: 'Maya Lin',
    username: 'maya.lin',
    email: 'maya@chatter.app',
    bio: 'Product designer',
    statusText: 'In studio',
    role: 'Designer',
    appRole: 'admin',
    location: 'San Francisco',
    avatarUrl: '/src/assets/images/avatar_maya_lin_1797434706031.jpg',
    accentColor: '#0084FF',
    showActiveStatus: true,
    lastSeenAt: 1000,
  },
  u2: {
    id: 'u2',
    name: 'Marcus Cole',
    username: 'marcus.cole',
    email: 'marcus@chatter.app',
    bio: 'Architect',
    statusText: 'Sketching',
    role: 'Architect',
    appRole: 'member',
    location: 'Chicago',
    avatarUrl: '/src/assets/images/avatar_marcus_cole_1797434706490.jpg',
    accentColor: '#0D9488',
    showActiveStatus: true,
    lastSeenAt: 1000,
  },
  u3: {
    id: 'u3',
    name: 'Elena Rostova',
    username: 'elena.r',
    email: 'elena@chatter.app',
    bio: 'Creative director',
    statusText: 'Away',
    role: 'Director',
    appRole: 'member',
    location: 'New York',
    avatarUrl: '/src/assets/images/avatar_elena_rostova_1797434705743.jpg',
    accentColor: '#7C3AED',
    showActiveStatus: false,
    lastSeenAt: 1000,
  },
};

test('validateMessagePayload rejects empty messages and accepts text or valid images', () => {
  assert.equal(validateMessagePayload('   ').valid, false);
  assert.equal(validateMessagePayload('Hello there').valid, true);
  assert.equal(
    validateMessagePayload('', '/api/uploads/photo-123.jpg').valid,
    true
  );
  assert.equal(
    validateMessagePayload('', 'https://evil.example.com/x.png').valid,
    false
  );
  assert.equal(validateMessagePayload('a'.repeat(4001)).valid, false);
});

test('validateFeedPostPayload and validateRegistrationInput enforce constraints', () => {
  assert.equal(validateFeedPostPayload('  ').valid, false);
  assert.equal(validateFeedPostPayload('Morning hike!').valid, true);
  assert.equal(
    validateFeedPostPayload('', '/api/uploads/feed_photo.png').valid,
    true
  );
  assert.equal(validateFeedPostPayload('a'.repeat(2001)).valid, false);

  assert.equal(
    validateRegistrationInput({
      name: 'Alex Rivera',
      username: 'alex.r',
      email: 'bad-email',
      password: 'password123',
    }).valid,
    false
  );
  assert.equal(
    validateRegistrationInput({
      name: 'Alex Rivera',
      username: 'alex.r',
      email: 'alex@chatter.app',
      password: 'short',
    }).valid,
    false
  );
  assert.equal(
    validateRegistrationInput({
      name: 'Alex Rivera',
      username: 'alex.r',
      email: 'alex@chatter.app',
      password: 'strongpassword1',
    }).valid,
    true
  );
});

test('validateProfileInput enforces name, username pattern, and bio bounds', () => {
  assert.equal(
    validateProfileInput({ name: 'A', username: 'maya.lin' }).valid,
    false
  );
  assert.equal(
    validateProfileInput({ name: 'Maya Lin', username: 'Bad User!' }).valid,
    false
  );
  assert.equal(
    validateProfileInput({
      name: 'Maya Lin',
      username: 'maya.lin',
      bio: 'x'.repeat(161),
    }).valid,
    false
  );
  assert.equal(
    validateProfileInput({
      name: 'Maya Lin',
      username: 'maya.lin',
      bio: 'Designing calm tools.',
    }).valid,
    true
  );
});

test('toggleReaction and toggleStringMembership toggle values idempotently', () => {
  const afterAdd = toggleReaction([], 'u1', '❤️');
  assert.deepEqual(afterAdd, [{ userId: 'u1', emoji: '❤️' }]);

  const afterSwitch = toggleReaction(afterAdd, 'u1', '👍');
  assert.deepEqual(afterSwitch, [{ userId: 'u1', emoji: '👍' }]);

  const afterRemove = toggleReaction(afterSwitch, 'u1', '👍');
  assert.deepEqual(afterRemove, []);

  assert.deepEqual(toggleStringMembership(['u1'], 'u2'), ['u1', 'u2']);
  assert.deepEqual(toggleStringMembership(['u1', 'u2'], 'u1'), ['u2']);
});

test('getUnreadCount counts only incoming messages unread by currentUserId', () => {
  const messages: Message[] = [
    {
      id: 'm1',
      conversationId: 'c1',
      senderId: 'u1',
      text: 'Hi',
      createdAt: 100,
      reactions: [],
      readBy: ['u1'],
    },
    {
      id: 'm2',
      conversationId: 'c1',
      senderId: 'u2',
      text: 'Hey!',
      createdAt: 200,
      reactions: [],
      readBy: ['u2'],
    },
    {
      id: 'm3',
      conversationId: 'c1',
      senderId: 'u2',
      text: 'See this?',
      createdAt: 300,
      reactions: [],
      readBy: ['u2', 'u1'],
    },
  ];
  assert.equal(getUnreadCount('c1', messages, 'u1'), 1);
  assert.equal(getUnreadCount('c1', messages, 'u2'), 1);
});

test('getConversationDisplay respects showActiveStatus and group titles', () => {
  const online = new Set(['u2', 'u3']);
  const dm: Conversation = {
    id: 'c1',
    type: 'direct',
    participantIds: ['u1', 'u2'],
    themeColor: '#0084FF',
    mutedBy: [],
    updatedAt: 100,
  };
  const dmInfo = getConversationDisplay(dm, 'u1', USERS, online);
  assert.equal(dmInfo.title, 'Marcus Cole');
  assert.equal(dmInfo.isOnline, true);

  const hiddenOnlineDm: Conversation = {
    id: 'c2',
    type: 'direct',
    participantIds: ['u1', 'u3'],
    themeColor: '#0084FF',
    mutedBy: [],
    updatedAt: 100,
  };
  const hiddenInfo = getConversationDisplay(hiddenOnlineDm, 'u1', USERS, online);
  assert.equal(hiddenInfo.isOnline, false);
});

test('sortConversationsByRecent and filterConversations order and filter accurately', () => {
  const convs: Conversation[] = [
    {
      id: 'c1',
      type: 'direct',
      participantIds: ['u1', 'u2'],
      themeColor: '#0084FF',
      mutedBy: [],
      updatedAt: 100,
    },
    {
      id: 'c2',
      type: 'group',
      title: 'Design Critique',
      participantIds: ['u1', 'u2', 'u3'],
      themeColor: '#7C3AED',
      mutedBy: [],
      updatedAt: 200,
    },
  ];
  const msgs: Message[] = [
    {
      id: 'm1',
      conversationId: 'c1',
      senderId: 'u2',
      text: 'Coffee later?',
      createdAt: 500,
      reactions: [],
      readBy: ['u2'],
    },
  ];

  const sorted = sortConversationsByRecent(convs, msgs);
  assert.equal(sorted[0].id, 'c1');

  const unreadOnly = filterConversations(
    convs,
    msgs,
    USERS,
    new Set(),
    'u1',
    '',
    'unread'
  );
  assert.equal(unreadOnly.length, 1);
  assert.equal(unreadOnly[0].id, 'c1');

  const byText = filterConversations(
    convs,
    msgs,
    USERS,
    new Set(),
    'u1',
    'critique',
    'all'
  );
  assert.equal(byText.length, 1);
  assert.equal(byText[0].id, 'c2');
});

test('groupMessagesByCluster groups tight bursts and inserts time dividers across 15m gaps', () => {
  const base = 1_700_000_000_000;
  const msgs: Message[] = [
    {
      id: 'm1',
      conversationId: 'c1',
      senderId: 'u1',
      text: 'First',
      createdAt: base,
      reactions: [],
      readBy: ['u1'],
    },
    {
      id: 'm2',
      conversationId: 'c1',
      senderId: 'u1',
      text: 'Second',
      createdAt: base + 30_000,
      reactions: [],
      readBy: ['u1'],
    },
    {
      id: 'm3',
      conversationId: 'c1',
      senderId: 'u1',
      text: 'After break',
      createdAt: base + 20 * 60_000,
      reactions: [],
      readBy: ['u1'],
    },
  ];
  const grouped = groupMessagesByCluster(msgs);
  assert.equal(grouped[0].showTimestampDivider, true);
  assert.equal(grouped[0].isFirstInCluster, true);
  assert.equal(grouped[0].isLastInCluster, false);
  assert.equal(grouped[1].isFirstInCluster, false);
  assert.equal(grouped[1].isLastInCluster, true);
  assert.equal(grouped[2].showTimestampDivider, true);
  assert.equal(grouped[2].isFirstInCluster, true);
});

test('getInitials returns up to two uppercase initials', () => {
  assert.equal(getInitials('Maya Lin'), 'ML');
  assert.equal(getInitials('Soren'), 'SO');
  assert.equal(getInitials(''), '?');
});

test('extractMentions and extractFirstSafeUrl parse safe entities only', () => {
  assert.deepEqual(
    extractMentions('Hey @marcus.cole and @Elena.R, check @marcus.cole!'),
    ['marcus.cole', 'elena.r']
  );
  assert.equal(extractFirstSafeUrl('Check javascript:alert(1)'), null);
  assert.equal(extractFirstSafeUrl('Local http://127.0.0.1:3000/test'), null);
  const safe = extractFirstSafeUrl('Review specs at https://example.com/docs/v2.');
  assert.deepEqual(safe, {
    href: 'https://example.com/docs/v2',
    hostname: 'example.com',
    pathname: '/docs/v2',
  });
});

test('canViewFeedPost respects blocked users and contacts-only audience', () => {
  const convs: Conversation[] = [
    {
      id: 'c1',
      type: 'direct',
      participantIds: ['u1', 'u2'],
      themeColor: '#0084FF',
      mutedBy: [],
      updatedAt: 100,
    },
  ];
  const contactsPost: FeedPost = {
    id: 'p1',
    authorId: 'u2',
    text: 'Contacts only',
    audience: 'contacts',
    createdAt: 100,
    likes: [],
    comments: [],
  };
  assert.equal(canViewFeedPost(contactsPost, 'u1', convs, new Set()), true);
  assert.equal(canViewFeedPost(contactsPost, 'u3', convs, new Set()), false);
  assert.equal(canViewFeedPost(contactsPost, 'u1', convs, new Set(['u2'])), false);
});

test('checkSlidingWindowLimit enforces request quotas and computes Retry-After', () => {
  const now = 100_000;
  let history: number[] = [];
  for (let i = 0; i < 3; i += 1) {
    const res = checkSlidingWindowLimit(history, now + i * 100, 60_000, 3);
    assert.equal(res.allowed, true);
    history = res.recentTimestamps;
  }
  const blocked = checkSlidingWindowLimit(history, now + 500, 60_000, 3);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 59);
});

