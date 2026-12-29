import { getCurrentInstance } from 'vue';
import type { ChatTopic } from './types';

export type Translate = (key: string, values?: Record<string, string | number>) => string;

/** The global `$translate` of the WebApplication for `<script setup>`; `{name}` in a text is replaced by the value. */
export function useChatTranslate(): Translate {
  const instance = getCurrentInstance();
  return (key, values = {}) => {
    const translate = instance?.appContext.config.globalProperties.$translate as ((k: string) => string) | undefined;
    const text = typeof translate === 'function' ? translate(key) : key;
    return Object.entries(values).reduce((result, [name, value]) => result.split(`{${name}}`).join(String(value)), text);
  };
}

const KNOWN_REASONS = ['Forbidden', 'NotFound', 'TopicClosed', 'LimitReached', 'ValidationFailed', 'Conflict', 'Unavailable'];

/** The text key of a reason of the backend. */
export function reasonKey(reason: string): string {
  return `CHAT_REASON_${KNOWN_REASONS.includes(reason) ? reason : 'Unavailable'}`;
}

export function topicTitle(topic: ChatTopic): string {
  return [topic.Reference, topic.Title].filter((part) => part !== '').join(' · ');
}

/** The time only for today, otherwise with the date: 05.12.2026, 14:03. */
export function formatChatTime(epochMs: number): string {
  const date = new Date(epochMs);
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return date.toDateString() === new Date().toDateString() ? time : `${date.toLocaleDateString('en-GB').replace(/\//g, '.')}, ${time}`;
}

/** The number on a badge. */
export function unreadText(count: number): string {
  return count > 99 ? '99+' : String(count);
}
