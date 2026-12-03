import { computed, onDeactivated, ref } from 'vue';
import { failedResponse } from '@fsdev/overlay';
import { MESSAGE_ID } from '@/constants';
import { sendRequest } from '@/utils/requests';
import { useTranslate } from '@/utils/format';
import type { backendToFrontendMessage } from '@/messages/backendToFrontend';
import type { frontendToBackendMessage } from '@/messages/frontendToBackend';

interface PendingDelete {
  /** Translation key of the question in the dialog. */
  description: string;
  /** Translation key of the title of the overlay shown when the backend refuses. */
  failedTitle: string;
  request: frontendToBackendMessage;
  onDeleted?: () => void;
}

/**
 * State of the confirmation before something is deleted. The screen puts one `<FlexModal as-confirm confirm-variant="error">` in its template
 * (a modal is not wrapped in another component) and binds `open`, `message`, `confirm` and `cancel` to it.
 * Confirming closes the dialog at once and sends one request; a refusal of the backend is shown in an overlay (failedResponse).
 */
export function useConfirmDelete() {
  const translate = useTranslate();
  const pending = ref<PendingDelete | null>(null);

  const open = computed(() => pending.value !== null);
  /** The question of the dialog (translated); empty while the dialog is closed. */
  const message = computed(() => (pending.value === null ? '' : translate(pending.value.description)));

  function cancel() {
    pending.value = null;
  }

  async function confirm() {
    const current = pending.value;
    // closed before the request goes out: a second tap on the button finds nothing to confirm, so only one request is sent
    pending.value = null;
    if (current === null) {
      return;
    }

    const response = (await sendRequest<backendToFrontendMessage>(current.request)) as { Successful?: boolean; Reason?: string };
    if (response.Successful === true) {
      current.onDeleted?.();
      return;
    }
    failedResponse(current.failedTitle, 'EMT_REASON_' + (response.Reason ?? 'Internal'));
  }

  /** Removes the error with its history for good; only error managers may do this. */
  function askDeleteError(errorId: string, onDeleted?: () => void) {
    pending.value = {
      description: 'EMT_CONFIRM_DELETE_ERROR',
      failedTitle: 'EMT_DELETE_ERROR_FAILED',
      request: { ID: MESSAGE_ID.EMT, funcDeleteError: '', ErrorId: errorId },
      onDeleted,
    };
  }

  /** The backend refuses codes in use and "Other". */
  function askDeleteErrorCode(errorCodeId: string, onDeleted?: () => void) {
    pending.value = {
      description: 'EMT_CONFIRM_DELETE_CODE',
      failedTitle: 'EMT_DELETE_CODE_FAILED',
      request: { ID: MESSAGE_ID.EMT, funcDeleteErrorCode: '', ErrorCodeId: errorCodeId },
      onDeleted,
    };
  }

  // The dialog sits in the body (teleport) and would stay open when the shell keeps the screen alive and shows another one.
  onDeactivated(cancel);

  return { pending, open, message, askDeleteError, askDeleteErrorCode, confirm, cancel };
}
