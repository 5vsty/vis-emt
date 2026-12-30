/** Owner: whose topic it is. Agent: whoever answers. The backend decides it for each conversation. */
export type ChatSide = 'Owner' | 'Agent';

/** What a conversation is about; the chat does not know what is behind it. */
export interface ChatTopic {
  TopicId: string;
  Title: string;
  Reference: string;
  Context: string;
  OwnerName: string;
  /** When the topic started (Unix time in ms). */
  CreatedAt: number;
}

export interface ChatMessage {
  /** 1, 2, 3, ... without gaps within a conversation. */
  Seq: number;
  /** The ClientMessageId of the sender. */
  Id: string;
  UserId: string;
  UserName: string;
  Side: ChatSide;
  At: number;
  Text: string;
}

export interface ChatConversation {
  Topic: ChatTopic;
  Side: ChatSide;
  /** null: nobody has written yet. */
  LastMessage: ChatMessage | null;
  Unread: number;
}

export interface QuickMessage {
  Id: string;
  Text: string;
}

export interface ChatValidationError {
  Field: string;
  MessageKey: string;
}

/** An open conversation with the messages read so far. */
export interface ChatThread {
  topic: ChatTopic;
  side: ChatSide;
  userId: string;
  /** Ascending by Seq and without gaps; older ones are missing as long as the first Seq is above 1. */
  messages: ChatMessage[];
  readSeq: number;
  canSend: boolean;
}

/** A message on its way: it stays until the backend has it, so nothing typed is ever lost. */
export interface OutgoingMessage {
  /** Reused by every retry, so the backend stores the message once. */
  id: string;
  text: string;
  state: 'sending' | 'failed';
  /** Why it failed (reason of the backend). */
  reason: string;
}
