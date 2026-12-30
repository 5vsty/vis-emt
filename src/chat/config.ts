import { store } from '@fsdev/pluginapi';
import type { ChatStoreState } from './store';

/** What the application gives to the chat; the chat itself knows nothing about the application. */
export interface ChatHost {
  /** ID of the messages. */
  messageId: string;
  storeKey: string;
  /** Id of the adaptive window that shows ChatWindow. */
  windowId: string;
  /** Id of the adaptive window that shows QuickMessageEditor. */
  quickMessageWindowId: string;
  /** Whether the current user may chat at all (reactive). */
  hasAccess: () => boolean;
}

let host: ChatHost | null = null;

export function setChatHost(value: ChatHost) {
  host = value;
}

export function getChatHost(): ChatHost {
  if (host === null) {
    throw new Error('[Chat] used before it was registered');
  }
  return host;
}

export function chatState(): ChatStoreState {
  return store.state[getChatHost().storeKey] as ChatStoreState;
}

export function chatCommit(mutation: string, payload?: unknown) {
  store.commit(`${getChatHost().storeKey}/${mutation}`, payload);
}
