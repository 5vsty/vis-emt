import type { ChatConversation, ChatMessage, ChatSide, ChatTopic, ChatValidationError, QuickMessage } from './types';

/** Requests and their fields besides ID and the token (the value of the func key). */
export interface ChatRequests {
  funcGetChatConversations: { Skip?: number };
  funcGetChatMessages: { TopicId: string; BeforeSeq?: number };
  funcSendChatMessage: { TopicId: string; ClientMessageId: string; Text: string };
  funcMarkChatRead: { TopicId: string; Seq: number };
  funcGetChatQuickMessages: Record<string, never>;
  funcSaveChatQuickMessages: { Items: QuickMessage[]; ExpectedVersion: number };
}

export interface ChatResponses {
  funcGetChatConversations: { UserId: string; Conversations: ChatConversation[]; HasMore: boolean; TotalUnread: number };
  funcGetChatMessages: { Topic: ChatTopic; Side: ChatSide; UserId: string; Messages: ChatMessage[]; HasMore: boolean; ReadSeq: number; CanSend: boolean };
  funcSendChatMessage: { Message: ChatMessage; Duplicate: boolean };
  funcMarkChatRead: { TotalUnread: number };
  funcGetChatQuickMessages: { Items: QuickMessage[]; Version: number };
  funcSaveChatQuickMessages: { Items: QuickMessage[]; Version: number };
}

export type ChatRequestKey = keyof ChatRequests;

export type ChatFailure<K extends ChatRequestKey> = { Successful: false; Reason: string; ValidationErrors?: ChatValidationError[] } & Partial<ChatResponses[K]>;
export type ChatResponse<K extends ChatRequestKey> = ({ Successful: true } & ChatResponses[K]) | ChatFailure<K>;

/* ---------------- pushes ---------------- */

export interface ChatMessageAdded {
  /** The TopicId. */
  funcChatMessageAdded: string;
  Topic: ChatTopic;
  Message: ChatMessage;
}

export interface ChatConversationChanged {
  funcChatConversationChanged: string;
  TopicId: string;
  ChangeType: 'Read' | 'Deleted';
}

export interface ChatQuickMessagesChanged {
  funcChatQuickMessagesChanged: number;
  Version: number;
}

export interface OpenChat {
  funcOpenChat: string;
  TopicId: string;
}

const has = (msg: unknown, key: string): boolean => typeof msg === 'object' && msg !== null && key in msg;

export const isChatMessageAdded = (msg: unknown): msg is ChatMessageAdded => has(msg, 'funcChatMessageAdded');
export const isChatConversationChanged = (msg: unknown): msg is ChatConversationChanged => has(msg, 'funcChatConversationChanged');
export const isChatQuickMessagesChanged = (msg: unknown): msg is ChatQuickMessagesChanged => has(msg, 'funcChatQuickMessagesChanged');
export const isOpenChat = (msg: unknown): msg is OpenChat => has(msg, 'funcOpenChat');
