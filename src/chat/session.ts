import { store } from '@fsdev/pluginapi';
import { getEventBus } from '@fsdev/eventbus/eventBus.js';
import { v4 as uuidv4 } from 'uuid';
import { chatCommit, chatState, getChatHost } from './config';
import { CHAT_HOST_EVENTS, CHAT_REFRESH_DELAY_MS } from './constants';
import { sendChatRequest } from './requests';
import type { ChatConversation, OutgoingMessage } from './types';

/**
 * Everything that talks to the backend. The list is always read as a whole (as far as it was open): the backend alone decides what is
 * unread, e.g. an answer of one agent counts for all of them.
 */

/** Reasons that say that the conversation does not exist any more. */
const GONE = ['TopicClosed', 'NotFound'];

let listSerial = 0;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;

/** Reads the list until at least `count` entries are there (or no more exist). */
export async function loadConversations(count = chatState().conversations.length): Promise<void> {
  if (!getChatHost().hasAccess()) {
    return;
  }
  const serial = ++listSerial;
  chatCommit('listLoading');
  const conversations: ChatConversation[] = [];
  for (;;) {
    const response = await sendChatRequest('funcGetChatConversations', { Skip: conversations.length });
    if (serial !== listSerial) {
      return; // a newer request is on its way
    }
    if (!response.Successful) {
      chatCommit('listFailed', response.Reason);
      return;
    }
    conversations.push(...response.Conversations);
    if (!response.HasMore || response.Conversations.length === 0 || conversations.length >= count) {
      // an entry can move to the next page while the pages are read
      const unique = [...new Map(conversations.map((entry) => [entry.Topic.TopicId, entry])).values()];
      chatCommit('listLoaded', { userId: response.UserId, conversations: unique, hasMore: response.HasMore, totalUnread: response.TotalUnread });
      return;
    }
  }
}

export function loadMoreConversations(): Promise<void> {
  return loadConversations(chatState().conversations.length + 1);
}

/** Reads the list again soon; several calls in a row are one. */
export function refreshConversations() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => void loadConversations(), CHAT_REFRESH_DELAY_MS);
}

/** Reads the newest messages of a conversation, or the ones before `beforeSeq`. Returns the reason of a failure, '' when it worked. */
export async function loadMessages(topicId: string, beforeSeq?: number): Promise<string> {
  const response = await sendChatRequest('funcGetChatMessages', { TopicId: topicId, ...(beforeSeq === undefined ? {} : { BeforeSeq: beforeSeq }) });
  if (response.Successful) {
    chatCommit('threadLoaded', { topic: response.Topic, side: response.Side, userId: response.UserId, messages: response.Messages, readSeq: response.ReadSeq, canSend: response.CanSend });
    return '';
  }
  closeWhenGone(topicId, response.Reason);
  return response.Reason;
}

function closeWhenGone(topicId: string, reason: string) {
  if (GONE.includes(reason)) {
    chatCommit('topicClosed', topicId);
  }
}

export function sendMessage(topicId: string, text: string) {
  void transmit(topicId, { id: uuidv4(), text, state: 'sending', reason: '' });
}

/** The same id again: when only the answer was lost, the backend returns the message it already has. */
export function retryMessage(topicId: string, message: OutgoingMessage) {
  void transmit(topicId, { ...message, state: 'sending', reason: '' });
}

async function transmit(topicId: string, message: OutgoingMessage) {
  chatCommit('setOutgoing', { topicId, message });
  const response = await sendChatRequest('funcSendChatMessage', { TopicId: topicId, ClientMessageId: message.id, Text: message.text });
  if (response.Successful) {
    chatCommit('messageAdded', { topicId, message: response.Message });
    chatCommit('removeOutgoing', { topicId, id: message.id });
    return;
  }
  closeWhenGone(topicId, response.Reason);
  // the push of the message can be faster than a lost answer: then it is there already
  if (chatState().threads[topicId]?.messages.some((sent) => sent.Id === message.id) !== true) {
    chatCommit('setOutgoing', { topicId, message: { ...message, state: 'failed', reason: response.Reason } });
  }
}

const readRequests = new Set<string>();

export async function markRead(topicId: string, seq: number): Promise<void> {
  if (readRequests.has(topicId)) {
    return;
  }
  readRequests.add(topicId);
  const response = await sendChatRequest('funcMarkChatRead', { TopicId: topicId, Seq: seq });
  readRequests.delete(topicId);
  if (response.Successful) {
    chatCommit('markedRead', { topicId, seq });
    refreshConversations();
  } else {
    closeWhenGone(topicId, response.Reason);
  }
}

export async function loadQuickMessages(): Promise<void> {
  chatCommit('quickLoading');
  const response = await sendChatRequest('funcGetChatQuickMessages', {});
  if (response.Successful) {
    chatCommit('quickLoaded', { items: response.Items, version: response.Version });
  } else {
    chatCommit('quickFailed', response.Reason);
  }
}

/** Only for those who have them on the screen or had them before. */
export function refreshQuickMessages() {
  if (chatState().quickState !== 'idle') {
    void loadQuickMessages();
  }
}

/** Opens a conversation, or the list without a topic. A chat window that is on the screen switches to it instead of opening a second one. */
export function openChat(topicId = '') {
  if (chatState().windowShown) {
    chatCommit('requestTopic', topicId);
    return;
  }
  getEventBus().emit(CHAT_HOST_EVENTS.EVENT_ADAPTIVE_WINDOW, {
    PageType: 'adaptive',
    Id: getChatHost().windowId,
    Options: { topicId, headerTitle: 'CHAT_TITLE' },
    Position: 'right',
    Size: 'small',
  });
}

/** The window that writes one quick message; without an id it writes a new one. */
export function openQuickMessageEditor(quickMessageId = '') {
  getEventBus().emit(CHAT_HOST_EVENTS.EVENT_ADAPTIVE_WINDOW, {
    PageType: 'adaptive',
    Id: getChatHost().quickMessageWindowId,
    Options: { quickMessageId, headerTitle: quickMessageId === '' ? 'CHAT_QUICK_CREATE_TITLE' : 'CHAT_QUICK_EDIT_TITLE' },
    Position: 'right',
    Size: 'small',
  });
}

export function closeQuickMessageEditor() {
  getEventBus().emit(CHAT_HOST_EVENTS.EVENT_CLOSE_ALL_ADAPTIVE_WINDOWS, { Position: 'right' });
}

function onConnectionState(connectionState: unknown) {
  if (connectionState === CHAT_HOST_EVENTS.CONNECTED) {
    chatCommit('connected');
    void loadConversations();
    refreshQuickMessages();
  }
}

/** Call once. The permissions arrive after the login, and they can change. */
export function startChatSession() {
  store.watch(
    () => getChatHost().hasAccess(),
    (hasAccess: boolean) => {
      if (hasAccess) {
        void loadConversations();
      } else {
        listSerial++;
        clearTimeout(refreshTimer);
        chatCommit('clear');
      }
    },
    { immediate: true },
  );
  getEventBus().on(CHAT_HOST_EVENTS.CONFIGURATOR_CONNECTION_STATE_EVENT, onConnectionState as (payload: never) => void);
}
