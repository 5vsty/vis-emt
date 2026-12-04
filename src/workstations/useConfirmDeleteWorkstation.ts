import { computed, onDeactivated, ref } from 'vue';
import { failedResponse } from '@fsdev/overlay';
import { useTranslate } from '@/utils/format';
import { WORKSTATION_MESSAGE_ID } from './constants';
import { sendWorkstationRequest } from './requests';
import type { IFuncResponseDeleteWorkstation } from './messages';

interface PendingDelete {
  workstationId: string;
  code: string;
  onDeleted?: () => void;
}

/**
 * Delete with explicit confirmation (FR-07, BR-08), the same dialog as the EMT deletes (`composables/useConfirmDelete.ts`).
 * That one is EMT-typed (EMT requests, EMT_REASON_ texts), so the workstation variant lives here.
 * The screen puts one `<FlexModal as-confirm confirm-variant="error">` in its template and binds `open`, `message`, `confirm` and `cancel` to it.
 * Confirming closes the dialog at once and sends one request; a refusal of the backend is shown in an overlay (failedResponse).
 */
export function useConfirmDeleteWorkstation() {
  const translate = useTranslate();
  const pending = ref<PendingDelete | null>(null);

  const open = computed(() => pending.value !== null);
  /** The question of the dialog (translated, with the code); empty while the dialog is closed. */
  const message = computed(() => (pending.value === null ? '' : translate('WORKSTATION_CONFIRM_DELETE').replace('%code%', pending.value.code)));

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

    const response = await sendWorkstationRequest<IFuncResponseDeleteWorkstation>({ ID: WORKSTATION_MESSAGE_ID, funcDeleteWorkstation: '', WorkstationId: current.workstationId });
    if (response.Successful === true) {
      current.onDeleted?.();
      return;
    }
    failedResponse('WORKSTATION_DELETE_FAILED', 'WORKSTATION_REASON_' + (response.Reason ?? 'Internal'));
  }

  function ask(workstationId: string, code: string, onDeleted?: () => void) {
    pending.value = { workstationId, code, onDeleted };
  }

  // The dialog sits in the body (teleport) and would stay open when the shell keeps the screen alive and shows another one.
  onDeactivated(cancel);

  return { open, message, ask, confirm, cancel };
}
