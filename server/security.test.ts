import assert from 'node:assert/strict';
import test from 'node:test';
import type { Conversation, Message } from '../src/shared/types.ts';
import { getUserConversationData, isConversationParticipant } from './security.ts';

const conversation = (id: string, participantIds: string[]): Conversation => ({
  id,
  type: 'direct',
  participantIds,
  themeColor: '#0084FF',
  mutedBy: [],
  updatedAt: 1,
});

const message = (id: string, conversationId: string): Message => ({
  id,
  conversationId,
  senderId: 'alice',
  text: 'private',
  createdAt: 1,
  reactions: [],
  readBy: ['alice'],
});

test('conversation access requires explicit membership', () => {
  assert.equal(isConversationParticipant(conversation('c1', ['alice', 'bob']), 'alice'), true);
  assert.equal(isConversationParticipant(conversation('c1', ['alice', 'bob']), 'mallory'), false);
  assert.equal(isConversationParticipant(undefined, 'alice'), false);
});

test('bootstrap data includes only conversations and messages for the signed-in user', () => {
  const conversations = [
    conversation('alice-bob', ['alice', 'bob']),
    conversation('alice-carol', ['alice', 'carol']),
    conversation('bob-carol', ['bob', 'carol']),
  ];
  const messages = [
    message('m1', 'alice-bob'),
    message('m2', 'alice-carol'),
    message('m3', 'bob-carol'),
  ];
  const visible = getUserConversationData(conversations, messages, 'alice');
  assert.deepEqual(visible.conversations.map((item) => item.id), ['alice-bob', 'alice-carol']);
  assert.deepEqual(visible.messages.map((item) => item.id), ['m1', 'm2']);
});
