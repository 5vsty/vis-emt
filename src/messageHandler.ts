import { store } from '@fsdev/pluginapi';
import { MESSAGE_ID as CONSTANT_MESSAGE_ID, STORE_KEY } from './constants';
import { isFuncCreateTicket, isFuncErrorChanged, isFuncErrorCodesChanged, isFuncOpenError, type IFuncResponseGetErrorDetail, type backendToFrontendMessage } from './messages/backendToFrontend';
import { openErrorFromNotification } from './utils/errorTable';
import { resolveRequest, sendRequest } from './utils/requests';
import { canCreateTicket, createTicketForError } from './utils/ticketing';

export const MESSAGE_ID = {
  EMT: '33d46b35-cf3a-4ab4-aa07-d3f58cfe5d7f',
};

export function handleMessageReceived(msgJson: { ID?: string }[]) {
  if (!Array.isArray(msgJson)) {
    return;
  }

  for (const msg of msgJson as backendToFrontendMessage[]) {
    // Messages are recognised by their unique func keys, not by ID: the host may replace the ID of
    // messages that look like records (they carry an ErrorId), see VIS/device-manager.
    if (msg === null || typeof msg !== 'object') {
      continue;
    }

    if (isFuncErrorChanged(msg)) {
      store.commit(`${STORE_KEY}/errorChanged`, msg);
    } else if (isFuncOpenError(msg)) {
      openErrorFromNotification(msg.ErrorId);
    } else if (isFuncCreateTicket(msg)) {
      void createTicketFromNotification(msg.ErrorId);
    } else if (isFuncErrorCodesChanged(msg)) {
      store.commit(`${STORE_KEY}/codesChanged`);
    } else {
      resolveRequest(msg);
    }
  }
}

/**
 * The "Create ticket" button of a notification (FEATURE-2026-008, 1.6): the same ticket draft as the button of the error detail. The detail is asked for first, so the
 * backend decides as there whether the user may create the ticket (AllowedActions: a manager, an active error without a ticket); the ticketing module must allow it too.
 * Otherwise (a ticket exists already, the error ended, no permission, no ticketing module) the error detail opens like with "Open", which shows why.
 */
async function createTicketFromNotification(errorId: string) {
  const response = await sendRequest<IFuncResponseGetErrorDetail>({ ID: CONSTANT_MESSAGE_ID.EMT, funcGetErrorDetail: '', ErrorId: errorId });
  if (response.Successful === true && response.Error !== undefined && (response.AllowedActions ?? []).includes('CreateTicket') && canCreateTicket()) {
    createTicketForError(response.Error, response.CodeDescription);
    return;
  }
  openErrorFromNotification(errorId);
}
