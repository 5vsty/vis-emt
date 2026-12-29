import { computed } from 'vue';
import { store } from '@fsdev/pluginapi';
import { EMT_PERMISSIONS } from '@/constants';
import type { ErrorStatus, HasAccessFn } from '@/types';
import { chatState } from '../config';
import { openChat } from '../session';

/**
 * The chat of the errors: the id of a conversation is the ErrorId. This folder is the only place where the chat and EMT know each other.
 */

/** The backend deletes the conversation when an error gets one of these; an ended error never opens again. */
const ENDED: readonly ErrorStatus[] = ['RESOLVED', 'CLOSED', 'REJECTED', 'CANCELLED'];

let enabled = false;

export function enableErrorChat() {
  enabled = true;
}

export function hasChatPermission(...permissions: string[]): boolean {
  const hasAccess = store.getters['accessControl/hasAccess'] as HasAccessFn | undefined;
  return typeof hasAccess === 'function' && permissions.some((permission) => hasAccess('customizable', EMT_PERMISSIONS.MODULE_ID, EMT_PERMISSIONS.SCOPE_ID, permission) === true);
}

/** Somebody who reports or manages errors. */
export function canChat(): boolean {
  return enabled && hasChatPermission(EMT_PERMISSIONS.PERMISSIONS.REPORT_ERRORS, EMT_PERMISSIONS.PERMISSIONS.MANAGE_ERRORS);
}

/** false when the chat is off in the module config or the user has no permission: then nothing of it is shown. */
export function useChatAvailable() {
  return computed(canChat);
}

export function isErrorOpen(status: ErrorStatus): boolean {
  return !ENDED.includes(status);
}

/** Opens the conversation of an error, or the list without one. */
export function openErrorChat(errorId = '') {
  openChat(errorId);
}

/** The unread messages per ErrorId; empty while the chat is off. */
export function useUnreadByError() {
  return computed<ReadonlyMap<string, number>>(() => new Map(canChat() ? chatState().conversations.map((entry) => [entry.Topic.TopicId, entry.Unread]) : []));
}
