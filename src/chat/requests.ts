import { store } from '@fsdev/pluginapi';
import { v4 as uuidv4 } from 'uuid';
import { getChatHost } from './config';
import { CHAT_REQUEST_TIMEOUT_MS } from './constants';
import type { ChatRequestKey, ChatRequests, ChatResponse } from './messages';

interface Waiter {
  responseKey: string;
  resolve: (msg: unknown) => void;
  timer: ReturnType<typeof setTimeout>;
}

const pending = new Map<string, Waiter>();

/** Called by the message handler. Returns true if a request was waiting for this response. */
export function resolveChatRequest(msg: unknown): boolean {
  if (typeof msg !== 'object' || msg === null) {
    return false;
  }
  for (const [key, value] of Object.entries(msg)) {
    const waiter = key.startsWith('funcResponse') ? pending.get(String(value)) : undefined;
    if (waiter?.responseKey === key) {
      pending.delete(String(value));
      clearTimeout(waiter.timer);
      waiter.resolve(msg);
      return true;
    }
  }
  return false;
}

/** Sends a request and resolves with its response; without an answer in time it is a failure with the reason Unavailable. It never rejects. */
export function sendChatRequest<K extends ChatRequestKey>(request: K, fields: ChatRequests[K]): Promise<ChatResponse<K>> {
  const token = uuidv4();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(token);
      resolve({ Successful: false, Reason: 'Unavailable' } as ChatResponse<K>);
    }, CHAT_REQUEST_TIMEOUT_MS);
    pending.set(token, { responseKey: request.replace('func', 'funcResponse'), resolve: resolve as (msg: unknown) => void, timer });
    // addMessage lives in the objectStore module of the WebApplication
    store.commit('objectStore/addMessage', [{ ID: getChatHost().messageId, ...fields, [request]: token }]);
  });
}
