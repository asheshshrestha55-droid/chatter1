import type {
  AuditLogEntry,
  Conversation,
  FeedPost,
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
  notifications: NotificationItem[];
  reports: ModerationReport[];
  auditLogs: AuditLogEntry[];
  adminPasscodeHash?: string;
}

export function createSeedFeedPosts(now = Date.now()): FeedPost[] {
  const min = 60_000;
  const hour = 60 * min;

  return [
    {
      id: 'p_201',
      authorId: 'u_elena',
      text: 'Golden hour along the headlands ridge. Worth the early hike out before the fog rolled back in.',
      imageUrl: '/src/assets/images/shared_coastal_hike_1797434705668.jpg',
      locationTag: 'Marin Headlands, CA',
      createdAt: now - 52 * min,
      likes: ['u_maya', 'u_marcus', 'u_devon'],
      comments: [
        {
          id: 'fc_1',
          authorId: 'u_maya',
          text: 'The light on the cliffs is incredible — saving this spot for Saturday!',
          createdAt: now - 40 * min,
        },
        {
          id: 'fc_2',
          authorId: 'u_devon',
          text: 'Trail shoes packed and ready.',
          createdAt: now - 25 * min,
        },
      ],
    },
    {
      id: 'p_202',
      authorId: 'u_marcus',
      text: 'Morning espresso and courtyard elevation sketches before heading to the site.',
      imageUrl: '/src/assets/images/shared_coffee_studio_1797434705912.jpg',
      locationTag: 'West Loop, Chicago',
      createdAt: now - 3 * hour,
      likes: ['u_maya', 'u_elena'],
      comments: [
        {
          id: 'fc_3',
          authorId: 'u_elena',
          text: 'Love those pen line weights.',
          createdAt: now - 2 * hour,
        },
      ],
    },
    {
      id: 'p_203',
      authorId: 'u_devon',
      text: 'Just wrapped up real-time WebSocket sync and photo uploads across Chatter. Drop a photo in the feed and test it out!',
      locationTag: 'Seattle, WA',
      createdAt: now - 7 * hour,
      likes: ['u_maya'],
      comments: [],
    },
  ];
}

export function createSeedData(now = Date.now()): MessengerStoreData {
  const min = 60_000;
  const hour = 60 * min;

  const users: StoredUserRecord[] = [
    {
      id: 'u_maya',
      name: 'Maya Lin',
      username: 'maya.lin',
      email: 'maya@chatter.app',
      emailVerified: true,
      tokenVersion: 1,
      blockedUserIds: [],
      bio: 'Designing calm, tactile interfaces for everyday communication.',
      statusText: 'Sketching new layouts',
      role: 'Product Designer',
      appRole: 'admin',
      isSuspended: false,
      location: 'San Francisco, CA',
      avatarUrl: '/src/assets/images/avatar_maya_lin_1797434706031.jpg',
      accentColor: '#0084FF',
      showActiveStatus: true,
      lastSeenAt: now,
    },
    {
      id: 'u_marcus',
      name: 'Marcus Cole',
      username: 'marcus.cole',
      email: 'marcus@chatter.app',
      emailVerified: true,
      tokenVersion: 1,
      blockedUserIds: [],
      bio: 'Timber structures, daylight studies, and weekend espresso runs.',
      statusText: 'On site until 4 PM',
      role: 'Principal Architect',
      appRole: 'member',
      isSuspended: false,
      location: 'Chicago, IL',
      avatarUrl: '/src/assets/images/avatar_marcus_cole_1797434706490.jpg',
      accentColor: '#0D9488',
      showActiveStatus: true,
      lastSeenAt: now - 2 * min,
    },
    {
      id: 'u_elena',
      name: 'Elena Rostova',
      username: 'elena.r',
      email: 'elena@chatter.app',
      emailVerified: true,
      tokenVersion: 1,
      blockedUserIds: [],
      bio: 'Visual storytelling, 35mm film, and coastal trails.',
      statusText: 'Reviewing lookbook proofs',
      role: 'Creative Director',
      appRole: 'member',
      isSuspended: false,
      location: 'New York, NY',
      avatarUrl: '/src/assets/images/avatar_elena_rostova_1797434705743.jpg',
      accentColor: '#7C3AED',
      showActiveStatus: true,
      lastSeenAt: now - 12 * min,
    },
    {
      id: 'u_devon',
      name: 'Devon Patel',
      username: 'devon.dev',
      email: 'devon@chatter.app',
      emailVerified: true,
      tokenVersion: 1,
      blockedUserIds: [],
      bio: 'Distributed protocols, trail running, and pour-over coffee.',
      statusText: 'Shipping sync engine',
      role: 'Systems Engineer',
      appRole: 'member',
      isSuspended: false,
      location: 'Seattle, WA',
      avatarUrl: '/src/assets/images/avatar_devon_patel_1797434704334.jpg',
      accentColor: '#EA580C',
      showActiveStatus: true,
      lastSeenAt: now - 28 * min,
    },
    {
      id: 'u_soren',
      name: 'Soren Lindqvist',
      username: 'soren.l',
      email: 'soren@chatter.app',
      emailVerified: true,
      tokenVersion: 1,
      blockedUserIds: [],
      bio: 'Field recordings, analog synths, and quiet mornings.',
      statusText: 'Mixing studio stems',
      role: 'Sound Designer',
      appRole: 'member',
      isSuspended: false,
      location: 'Portland, OR',
      avatarUrl: '',
      accentColor: '#7C3AED',
      showActiveStatus: false,
      lastSeenAt: now - 3 * hour,
    },
  ];

  const conversations: Conversation[] = [
    {
      id: 'c_maya_marcus',
      type: 'direct',
      participantIds: ['u_maya', 'u_marcus'],
      themeColor: '#0084FF',
      mutedBy: [],
      updatedAt: now - 4 * min,
    },
    {
      id: 'c_weekend_trip',
      type: 'group',
      title: 'Weekend Coastal Trip',
      participantIds: ['u_maya', 'u_elena', 'u_marcus', 'u_devon'],
      themeColor: '#0D9488',
      mutedBy: [],
      updatedAt: now - 22 * min,
    },
    {
      id: 'c_maya_elena',
      type: 'direct',
      participantIds: ['u_maya', 'u_elena'],
      themeColor: '#7C3AED',
      mutedBy: [],
      updatedAt: now - 2 * hour,
    },
    {
      id: 'c_maya_devon',
      type: 'direct',
      participantIds: ['u_maya', 'u_devon'],
      themeColor: '#0084FF',
      mutedBy: [],
      updatedAt: now - 6 * hour,
    },
  ];

  const messages: Message[] = [
    {
      id: 'm_101',
      conversationId: 'c_maya_marcus',
      senderId: 'u_maya',
      text: 'Morning! Did you get a chance to review the courtyard skylight dimensions?',
      createdAt: now - 45 * min,
      reactions: [{ userId: 'u_marcus', emoji: '👍' }],
      readBy: ['u_maya', 'u_marcus'],
    },
    {
      id: 'm_102',
      conversationId: 'c_maya_marcus',
      senderId: 'u_marcus',
      text: 'Just finished sketching out two options over coffee with Sam.',
      createdAt: now - 25 * min,
      reactions: [],
      readBy: ['u_marcus', 'u_maya'],
    },
    {
      id: 'm_103',
      conversationId: 'c_maya_marcus',
      senderId: 'u_marcus',
      text: '',
      imageUrl: '/src/assets/images/shared_coffee_studio_1797434705912.jpg',
      imageCaption: 'Notebook elevation notes from this morning',
      createdAt: now - 24 * min,
      reactions: [{ userId: 'u_maya', emoji: '❤️' }],
      readBy: ['u_marcus', 'u_maya'],
    },
    {
      id: 'm_104',
      conversationId: 'c_maya_marcus',
      senderId: 'u_maya',
      text: 'Love the proportions on the right-hand section! Looks way lighter.',
      createdAt: now - 10 * min,
      reactions: [],
      readBy: ['u_maya', 'u_marcus'],
    },
    {
      id: 'm_105',
      conversationId: 'c_maya_marcus',
      senderId: 'u_marcus',
      text: 'Right? I can bring the full blueprint PDF to our 3 PM sync if you want to compare.',
      createdAt: now - 4 * min,
      reactions: [],
      readBy: ['u_marcus'],
    },

    {
      id: 'm_201',
      conversationId: 'c_weekend_trip',
      senderId: 'u_elena',
      text: 'Scouted the headlands loop yesterday afternoon — the light around 5 PM is unreal.',
      createdAt: now - 95 * min,
      reactions: [{ userId: 'u_devon', emoji: '🙌' }],
      readBy: ['u_elena', 'u_maya', 'u_marcus', 'u_devon'],
    },
    {
      id: 'm_202',
      conversationId: 'c_weekend_trip',
      senderId: 'u_elena',
      text: '',
      imageUrl: '/src/assets/images/shared_coastal_hike_1797434705668.jpg',
      imageCaption: 'South ridge overlook, about 2 miles in',
      createdAt: now - 94 * min,
      reactions: [
        { userId: 'u_maya', emoji: '😍' },
        { userId: 'u_marcus', emoji: '🔥' },
      ],
      readBy: ['u_elena', 'u_maya', 'u_marcus', 'u_devon'],
    },
    {
      id: 'm_203',
      conversationId: 'c_weekend_trip',
      senderId: 'u_devon',
      text: 'Count me in! Should we leave Saturday at 8 AM to beat highway traffic?',
      createdAt: now - 35 * min,
      reactions: [{ userId: 'u_maya', emoji: '👍' }],
      readBy: ['u_devon', 'u_maya', 'u_elena'],
    },
    {
      id: 'm_204',
      conversationId: 'c_weekend_trip',
      senderId: 'u_marcus',
      text: '8 AM works great for me. I will bring thermoses and snacks for the overlook.',
      createdAt: now - 22 * min,
      reactions: [{ userId: 'u_elena', emoji: '❤️' }],
      readBy: ['u_marcus'],
    },

    {
      id: 'm_301',
      conversationId: 'c_maya_elena',
      senderId: 'u_elena',
      text: 'Sent over the updated color palette tokens for the autumn editorial.',
      createdAt: now - 3 * hour,
      reactions: [{ userId: 'u_maya', emoji: '🙌' }],
      readBy: ['u_elena', 'u_maya'],
    },
    {
      id: 'm_302',
      conversationId: 'c_maya_elena',
      senderId: 'u_maya',
      text: 'Checking them now! The slate gray balance feels super crisp.',
      createdAt: now - 2 * hour,
      reactions: [],
      readBy: ['u_maya', 'u_elena'],
    },

    {
      id: 'm_401',
      conversationId: 'c_maya_devon',
      senderId: 'u_devon',
      text: 'WebSocket presence sync is live on staging — ping me if you spot any edge cases!',
      createdAt: now - 6 * hour,
      reactions: [{ userId: 'u_maya', emoji: '🎉' }],
      readBy: ['u_devon', 'u_maya'],
    },
  ];

  return {
    users,
    conversations,
    messages,
    feedPosts: createSeedFeedPosts(now),
    notifications: [
      {
        id: 'n_seed_1',
        recipientId: 'u_maya',
        actorId: 'u_marcus',
        type: 'message',
        targetType: 'conversation',
        targetId: 'c_maya_marcus',
        previewText: 'Right? I can bring the full blueprint PDF to our 3 PM sync.',
        createdAt: now - 4 * min,
        read: false,
      },
      {
        id: 'n_seed_2',
        recipientId: 'u_maya',
        actorId: 'u_elena',
        type: 'like',
        targetType: 'post',
        targetId: 'p_201',
        previewText: 'Elena Rostova shared a coastal trail update in News Feed.',
        createdAt: now - 40 * min,
        read: true,
      },
    ],
    reports: [],
    auditLogs: [
      {
        id: 'log_seed_1',
        actorId: 'u_maya',
        action: 'workspace:initialized',
        targetLabel: 'Chatter Workspace',
        details: 'Initial workspace configuration and moderation audit trail enabled.',
        createdAt: now - 6 * hour,
      },
    ],
  };
}
