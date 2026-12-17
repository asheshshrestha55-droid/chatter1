import type { Conversation, Message } from '../src/shared/types.ts';

export function isConversationParticipant(
  conversation: Pick<Conversation, 'participantIds'> | undefined,
  userId: string
): boolean {
  return Boolean(conversation?.participantIds.includes(userId));
}

export function getUserConversationData(
  conversations: Conversation[],
  messages: Message[],
  userId: string
): { conversations: Conversation[]; messages: Message[] } {
  const visibleConversations = conversations.filter((conversation) =>
    isConversationParticipant(conversation, userId)
  );
  const visibleIds = new Set(visibleConversations.map((conversation) => conversation.id));
  return {
    conversations: visibleConversations,
    messages: messages.filter((message) => visibleIds.has(message.conversationId)),
  };
}
