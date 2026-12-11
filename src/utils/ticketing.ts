import { getEventBus } from '@fsdev/eventbus/eventBus.js';
import { store } from '@fsdev/pluginapi';
import { FINAL_STATUSES, MESSAGE_ID } from '@/constants';
import type { IFuncResponseGetErrorDetail } from '@/messages/backendToFrontend';
import type { ErrorSummary } from '@/types';
import { sendRequest } from '@/utils/requests';
import { formatDateTime } from '@/utils/format';

/**
 * The link to the ticketing module (docs/TICKETING-INTEGRATION-PLAN.md, option A): "Create ticket" opens the draft of the ticketing module,
 * pre-filled from the error. The modules only talk over the global event bus, so EMT works unchanged when ticketing is not installed.
 */

/** Event of the ticketing module (VIS/MOD/ticketing/src/events.ts); the global event bus is shared between the bundles. */
const TICKETING_CREATE_WITH_PREFILL = 'HZT_TICKET_CREATE_WITH_PREFILL';

/** Vuex namespace of the ticketing store; it exists only when the module is loaded and its capabilities say whether the user may create. */
const TICKETING_STORE = 'plugins.ticketing.v4.ticketStore';

/** What the ticketing module reads from the event (the prefill of the local patch of the module). */
interface TicketPrefill {
  /** The error id is a UUID, the ticketing backend accepts only that as reference. */
  sourceReferenceId: string;
  /** The location of the error; the ticketing module resolves it (and the facility) in its own catalog and leaves the field empty when it is unknown. */
  locationIdentifier?: string;
  fieldValues: Record<string, string>;
}

/** True when the ticketing module is loaded and the user may create tickets there (reactive: the store state is). */
export function canCreateTicket(): boolean {
  const state = store.state as Record<string, { capabilities?: { Create?: boolean } } | undefined>;
  return state[TICKETING_STORE]?.capabilities?.Create === true;
}

/** The text of the ticket: number, title and code, the workstation and the place, who reported it when; then the description of the error. */
export function ticketText(error: Partial<ErrorSummary>, description?: string): string {
  const head = [error.ErrorNumber, error.CodeTitle, error.ErrorCode].filter((part) => part).join(' · ');
  const reported = [error.ReporterName, error.ReportedAt ? formatDateTime(error.ReportedAt) : ''].filter((part) => part).join(', ');
  const workstation = [error.WorkstationCode, error.WorkstationName].filter((part) => part).join(' · ');
  return [head, workstation, error.LocationPath, reported, description].filter((part) => part).join('\n');
}

/** Opens the pre-filled ticket draft of the ticketing module for an error; the manager chooses the assignee there. */
export function createTicketForError(error: Partial<ErrorSummary>, description?: string) {
  if (!error.ErrorId) {
    return;
  }
  const prefill: TicketPrefill = {
    sourceReferenceId: error.ErrorId,
    locationIdentifier: error.LocationId || undefined,
    fieldValues: { Description: ticketText(error, description ?? error.Description) },
  };
  getEventBus().emit(TICKETING_CREATE_WITH_PREFILL, prefill);
}

/** The error list has only the columns of the table (no location id, no description): the detail of the error is asked for first. */
export async function createTicketForErrorId(errorId: string) {
  const response = await sendRequest<IFuncResponseGetErrorDetail>({ ID: MESSAGE_ID.EMT, funcGetErrorDetail: '', ErrorId: errorId });
  if (response.Successful === true && response.Error !== undefined) {
    createTicketForError(response.Error, response.CodeDescription);
  }
}

/** The list rows of the backend show "no value" as a dash; the detail data is raw. Both count as empty. */
function isEmptyValue(value: unknown): boolean {
  return value === undefined || value === null || value === '' || value === '-';
}

/**
 * Whether "Create ticket" is offered for an error: it has no ticket yet, or its ticket was archived or removed and the error is not resolved
 * (a resolved error would not follow a new ticket, it is reopened first); never for a final error. Same rule for the list rows and the detail window.
 */
export function canOfferTicket(error: { Status?: unknown; TicketNumber?: unknown; TicketStatus?: unknown } | undefined): boolean {
  if (error === undefined || (FINAL_STATUSES as readonly string[]).includes(String(error.Status))) {
    return false;
  }
  return isEmptyValue(error.TicketNumber) || (error.TicketStatus === 'Archived' && error.Status !== 'RESOLVED');
}
