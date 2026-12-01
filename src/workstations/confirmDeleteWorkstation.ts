import { closeOverlay, failedResponse, showOverlay } from '@fsdev/overlay';
import ConfirmDeleteFooter from '@/components/ConfirmDeleteFooter.vue';
import { WORKSTATION_MESSAGE_ID } from './constants';
import { sendWorkstationRequest } from './requests';
import type { IFuncResponseDeleteWorkstation } from './messages';

/**
 * Delete with explicit confirmation (FR-07, BR-08), same overlay and footer as the EMT deletes in
 * `utils/confirmDelete.ts`. That file is EMT-typed and shared with FEATURE-2026-001, so the
 * workstation variant lives here and only reuses its footer component.
 */
export function confirmDeleteWorkstation(workstationId: string, code: string, onDeleted?: () => void) {
  async function remove() {
    const response = await sendWorkstationRequest<IFuncResponseDeleteWorkstation>({ ID: WORKSTATION_MESSAGE_ID, funcDeleteWorkstation: '', WorkstationId: workstationId });
    if (response.Successful === true) {
      onDeleted?.();
      return;
    }
    failedResponse('WORKSTATION_DELETE_FAILED', 'WORKSTATION_REASON_' + (response.Reason ?? 'Internal'));
  }

  showOverlay({
    title: 'WORKSTATION_DELETE_TITLE',
    description: 'WORKSTATION_CONFIRM_DELETE',
    descriptionParams: { code },
    footer: ConfirmDeleteFooter,
    footerProps: { confirm: () => void remove() },
    onMainAction: () => {
      void remove();
      closeOverlay();
    },
  });
}
