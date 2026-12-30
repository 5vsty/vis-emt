import type { ChatConversation, ChatMessage, ChatThread, OutgoingMessage, QuickMessage } from './types';

export type ChatLoadState = 'idle' | 'loading' | 'ready' | 'failed';

export interface ChatStoreState {
  /** As the backend sorted them. */
  conversations: ChatConversation[];
  hasMore: boolean;
  /** Of all conversations, also of those not read yet. */
  totalUnread: number;
  listState: ChatLoadState;
  listReason: string;
  threads: Record<string, ChatThread>;
  /** The current user, whose drafts and unsent messages these are; '' = nothing was read yet. */
  userId: string;
  /** What was typed and not sent, per topic: it survives closing the window. */
  drafts: Record<string, string>;
  outbox: Record<string, OutgoingMessage[]>;
  /** Topics that ended: their conversation is gone for good. */
  closed: Record<string, true>;
  quickMessages: QuickMessage[];
  quickVersion: number;
  quickState: ChatLoadState;
  quickReason: string;
  /** Counts the connections; an open conversation reads again what it missed. */
  connections: number;
  /** A chat window is on the screen (not hidden behind another window). */
  windowShown: boolean;
  /** The conversation the shown window should switch to. */
  requested: { topicId: string; serial: number };
}

const createState = (): ChatStoreState => ({
  conversations: [],
  hasMore: false,
  totalUnread: 0,
  listState: 'idle',
  listReason: '',
  threads: {},
  userId: '',
  drafts: {},
  outbox: {},
  closed: {},
  quickMessages: [],
  quickVersion: 0,
  quickState: 'idle',
  quickReason: '',
  connections: 0,
  windowShown: false,
  requested: { topicId: '', serial: 0 },
});

/**
 * Puts a page into the messages read so far. A gap between them (messages missed while offline) drops the old part: it is read again
 * when somebody scrolls up, and the list never pretends to be complete.
 */
export function mergeMessages(current: ChatMessage[], page: ChatMessage[]): ChatMessage[] {
  if (current.length === 0 || page.length === 0) {
    return page.length === 0 ? current : page;
  }
  if (page[0].Seq > current[current.length - 1].Seq + 1) {
    return page;
  }
  const bySeq = new Map([...current, ...page].map((message) => [message.Seq, message]));
  return [...bySeq.values()].sort((a, b) => a.Seq - b.Seq);
}

function removeOutgoing(state: ChatStoreState, topicId: string, id: string) {
  const rest = (state.outbox[topicId] ?? []).filter((message) => message.id !== id);
  if (rest.length === 0) {
    delete state.outbox[topicId];
  } else {
    state.outbox[topicId] = rest;
  }
}

function setUser(state: ChatStoreState, userId: string) {
  if (state.userId !== '' && state.userId !== userId) {
    // somebody else signed in on this device
    state.drafts = {};
    state.outbox = {};
  }
  state.userId = userId;
}

const mutations = {
  listLoading(state: ChatStoreState) {
    // a list that is shown already stays while it is read again
    if (state.listState !== 'ready') {
      state.listState = 'loading';
    }
  },
  listLoaded(state: ChatStoreState, payload: { userId: string; conversations: ChatConversation[]; hasMore: boolean; totalUnread: number }) {
    setUser(state, payload.userId);
    state.conversations = payload.conversations.filter((entry) => state.closed[entry.Topic.TopicId] === undefined);
    state.hasMore = payload.hasMore;
    state.totalUnread = payload.totalUnread;
    state.listState = 'ready';
    state.listReason = '';
  },
  listFailed(state: ChatStoreState, reason: string) {
    if (state.listState !== 'ready') {
      state.listState = 'failed';
      state.listReason = reason;
    }
  },
  /** The newest or an older page of a conversation. */
  threadLoaded(state: ChatStoreState, thread: ChatThread) {
    const topicId = thread.topic.TopicId;
    if (state.closed[topicId] !== undefined) {
      return;
    }
    setUser(state, thread.userId);
    const current = state.threads[topicId];
    state.threads[topicId] = {
      ...thread,
      messages: mergeMessages(current?.messages ?? [], thread.messages),
      readSeq: Math.max(current?.readSeq ?? 0, thread.readSeq),
    };
  },
  messageAdded(state: ChatStoreState, { topicId, message }: { topicId: string; message: ChatMessage }) {
    const thread = state.threads[topicId];
    if (thread !== undefined) {
      if (thread.userId === message.UserId) {
        removeOutgoing(state, topicId, message.Id);
        thread.readSeq = Math.max(thread.readSeq, message.Seq);
      }
      thread.messages = mergeMessages(thread.messages, [message]);
    }
  },
  /** Shown as read at once; the list read afterwards has the last word. */
  markedRead(state: ChatStoreState, { topicId, seq }: { topicId: string; seq: number }) {
    const thread = state.threads[topicId];
    if (thread !== undefined) {
      thread.readSeq = Math.max(thread.readSeq, seq);
    }
    const entry = state.conversations.find((conversation) => conversation.Topic.TopicId === topicId);
    if (entry !== undefined && (entry.LastMessage?.Seq ?? 0) <= seq) {
      state.totalUnread = Math.max(0, state.totalUnread - entry.Unread);
      entry.Unread = 0;
    }
  },
  topicClosed(state: ChatStoreState, topicId: string) {
    const entry = state.conversations.find((conversation) => conversation.Topic.TopicId === topicId);
    if (entry !== undefined) {
      state.totalUnread = Math.max(0, state.totalUnread - entry.Unread);
      state.conversations = state.conversations.filter((conversation) => conversation !== entry);
    }
    state.closed[topicId] = true;
    delete state.threads[topicId];
    delete state.drafts[topicId];
    delete state.outbox[topicId];
  },
  setDraft(state: ChatStoreState, { topicId, text }: { topicId: string; text: string }) {
    if (text === '') {
      delete state.drafts[topicId];
    } else {
      state.drafts[topicId] = text;
    }
  },
  /** Adds the message, or replaces the one with the same id (retry, failure). */
  setOutgoing(state: ChatStoreState, { topicId, message }: { topicId: string; message: OutgoingMessage }) {
    if (state.closed[topicId] !== undefined) {
      return;
    }
    const list = state.outbox[topicId] ?? [];
    state.outbox[topicId] = list.some((entry) => entry.id === message.id) ? list.map((entry) => (entry.id === message.id ? message : entry)) : [...list, message];
  },
  removeOutgoing(state: ChatStoreState, { topicId, id }: { topicId: string; id: string }) {
    removeOutgoing(state, topicId, id);
  },
  quickLoading(state: ChatStoreState) {
    if (state.quickState !== 'ready') {
      state.quickState = 'loading';
    }
  },
  quickLoaded(state: ChatStoreState, payload: { items: QuickMessage[]; version: number }) {
    state.quickMessages = payload.items;
    state.quickVersion = payload.version;
    state.quickState = 'ready';
    state.quickReason = '';
  },
  quickFailed(state: ChatStoreState, reason: string) {
    if (state.quickState !== 'ready') {
      state.quickState = 'failed';
      state.quickReason = reason;
    }
  },
  connected(state: ChatStoreState) {
    state.connections += 1;
  },
  setWindowShown(state: ChatStoreState, shown: boolean) {
    state.windowShown = shown;
  },
  requestTopic(state: ChatStoreState, topicId: string) {
    state.requested = { topicId, serial: state.requested.serial + 1 };
  },
  /**
   * The permission is gone, maybe only for the moment of a reconnect: nothing of the conversations stays. What was typed is kept, but it is
   * only shown again to the same user (see setUser).
   */
  clear(state: ChatStoreState) {
    const { userId, drafts, outbox, connections, windowShown, requested } = state;
    Object.assign(state, createState(), { userId, drafts, outbox, connections, windowShown, requested });
  },
};

/** One store module; the application registers it under its own name. */
export const chatStore = {
  namespaced: true,
  state: createState,
  getters: {},
  actions: {},
  mutations,
};
