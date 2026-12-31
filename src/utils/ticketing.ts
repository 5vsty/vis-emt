import { getEventBus } from '@fsdev/eventbus/eventBus.js';
import { store } from '@fsdev/pluginapi';
import type { ErrorSummary } from '@/types';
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

const joined = (separator: string, ...parts: (string | undefined)[]) => parts.filter((part) => part).join(separator);

/** The text of the ticket, for the technician: what is wrong (with the number of the error), where, then the description of the error. The rest is in the error itself (feedback 2026-12-31). */
export function ticketText(error: Partial<ErrorSummary>, description?: string): string {
  const head = joined(' ', error.CodeTitle, error.ErrorNumber && `(${error.ErrorNumber})`);
  const place = joined(' · ', error.WorkstationName || error.WorkstationCode, error.LocationPath);
  return joined('\n', head, place, description);
}

/** The longer text of the tickets created before 2026-12-31. */
function earlierTicketText(error: Partial<ErrorSummary>, description?: string): string {
  return joined(
    '\n',
    joined(' · ', error.ErrorNumber, error.CodeTitle, error.ErrorCode),
    joined(' · ', error.WorkstationCode, error.WorkstationName),
    error.LocationPath,
    joined(', ', error.ReporterName, error.ReportedAt ? formatDateTime(error.ReportedAt) : ''),
    description,
  );
}

/** What a person added to the text of the ticket: the text without the lines EMT wrote itself; empty when nobody added anything. */
export function addedTicketText(text: string, error: Partial<ErrorSummary>, description?: string): string {
  const lines = (value: string) => value.split(/\r?\n/);
  const own = new Set([...lines(ticketText(error, description)), ...lines(earlierTicketText(error, description))].map((line) => line.trim()));
  return lines(text)
    .filter((line) => line.trim() === '' || !own.has(line.trim()))
    .join('\n')
    .trim();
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
