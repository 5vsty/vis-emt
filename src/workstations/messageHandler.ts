import { store } from '@fsdev/pluginapi';
import { WORKSTATION_STORE_KEY } from './constants';
import { isFuncWorkstationChanged, isWorkstationResponse } from './messages';
import { resolveWorkstationRequest } from './requests';
import { resolveUserManagerAnswer } from './account/workstationAccount';

/**
 * Handles the workstation messages of an incoming batch (07 §3). Like the EMT handler, messages are
 * recognised by their func keys (all contain "Workstation"), not by ID. Other messages are left alone,
 * except the answer of UserManager to the account of a new workstation (FEATURE-2026-006).
 */
export function handleWorkstationMessages(msgJson: unknown) {
  if (!Array.isArray(msgJson)) {
    return;
  }

  for (const msg of msgJson as unknown[]) {
    if (isFuncWorkstationChanged(msg)) {
      store.commit(`${WORKSTATION_STORE_KEY}/workstationChanged`, msg);
    } else if (isWorkstationResponse(msg)) {
      resolveWorkstationRequest(msg);
    } else {
      resolveUserManagerAnswer(msg);
    }
  }
}

/**
 * Wraps the EMT message handler so the workstation messages are handled too (ADR-007 touch point in
 * `src/index.ts`). The EMT handler ignores the workstation keys: it only resolves its own pending requests.
 */
export function withWorkstationMessages(emtHandler: (msgJson: { ID?: string }[]) => void) {
  return (msgJson: { ID?: string }[]) => {
    try {
      handleWorkstationMessages(msgJson);
    } catch (error) {
      console.error('[Emt][Workstations] message handling failed', error);
    }
    emtHandler(msgJson);
  };
}
