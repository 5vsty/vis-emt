import { getEventBus } from '@fsdev/eventbus/eventBus.js';
import { store } from '@fsdev/pluginapi';
import { ADAPTIVE_WINDOW, EMT_PERMISSIONS, WEBAPPLICATION_EVENTS } from '@/constants';
import type { HasAccessFn } from '@/types';

/**
 * Opens the error detail window; readOnly is the reporter's view (no actions).
 * The shell shows `headerTitle` in the header of the right sheet (translated there; a text that is no key stays as it is) and cannot change it
 * after the window is open, so the title is what the caller knows now: the name of the problem, or else "Error".
 */
export function openErrorDetail(errorId: string, readOnly = false, title = '') {
  getEventBus().emit(WEBAPPLICATION_EVENTS.EVENT_ADAPTIVE_WINDOW, {
    PageType: 'adaptive',
    Id: ADAPTIVE_WINDOW.ERROR_DETAIL,
    Options: { errorId, readOnly, headerTitle: title || 'EMT_DETAIL' },
    Position: 'right',
    Size: 'small',
  });
}

/**
 * The "Open" button of a notification: opens the error. Somebody who may manage errors gets the full detail, everybody else (the reporter)
 * the read only one; what a user may see is decided by the backend when the detail is asked for.
 */
export function openErrorFromNotification(errorId: string) {
  const hasAccess = store.getters['accessControl/hasAccess'] as HasAccessFn | undefined;
  const canManage = typeof hasAccess === 'function' && hasAccess('customizable', EMT_PERMISSIONS.MODULE_ID, EMT_PERMISSIONS.SCOPE_ID, EMT_PERMISSIONS.PERMISSIONS.MANAGE_ERRORS);
  openErrorDetail(errorId, !canManage);
}
