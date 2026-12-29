import type { ErrorCodeOption, ErrorEvent, ErrorSummary } from '@/types';

/**
 * The codes the tablet grid shows: the backend sends at most 8 codes plus "Other" (FEATURE-2026-007), already in the order of their codes (numbers inside a code
 * compare as numbers). The order of the backend is kept as it is, so that the page shows exactly the codes the backend picked in the same order (critic round 2);
 * "Other" is always the last tile.
 */
export function gridCodes(codes: readonly ErrorCodeOption[]): ErrorCodeOption[] {
  return [...codes.filter((code) => !code.IsOther), ...codes.filter((code) => code.IsOther)];
}

/**
 * The fixed layout of the grid: always 3 tiles in a row (feedback 2026-12-21: 4 tiles were shown 2x2), the rows depend only on the number of tiles
 * (1-3: 1 row, 4-6: 2 rows, 7-9: 3 rows). A tile keeps the same width whatever the number of tiles.
 */
export const GRID_COLUMNS = 3;

export function gridLayout(tileCount: number): { columns: number; rows: number } {
  return { columns: GRID_COLUMNS, rows: Math.max(1, Math.ceil(tileCount / GRID_COLUMNS)) };
}

/** The state of a tile (design 4.1), derived only from the ButtonState of the newest error of the code, never stored. */
export type TileState = 'Normal' | 'Reported' | 'TicketCreated' | 'InProgress';

/** The ButtonState values of the backend that put a tile into a state other than Normal. */
const TILE_STATE_BY_BUTTON_STATE: Record<string, TileState> = {
  REPORTED: 'Reported',
  TICKET_CREATED: 'TicketCreated',
  IN_PROGRESS: 'InProgress',
};

/**
 * The status of the StatusColors config whose tone a tile state takes (Reported -> NEW, InProgress -> IN_PROGRESS). The reporter sees three looks only
 * (FEATURE-2026-010, E-03): TicketCreated looks like Reported (a ticket nobody works on yet), so it takes the tone of NEW. The state itself is not merged
 * into Reported: ReportPage uses it to tell that the reporter can no longer cancel the error.
 */
export const TILE_STATE_TONE_STATUS: Record<Exclude<TileState, 'Normal'>, string> = {
  Reported: 'NEW',
  TicketCreated: 'NEW',
  InProgress: 'IN_PROGRESS',
};

/** The translation key of the text of a tile state; TicketCreated reads as Reported (E-03, see TILE_STATE_TONE_STATUS). */
export const TILE_STATE_LABEL_KEY: Record<Exclude<TileState, 'Normal'>, string> = {
  Reported: 'EMT_BTN_REPORTED',
  TicketCreated: 'EMT_BTN_REPORTED',
  InProgress: 'EMT_BTN_IN_PROGRESS',
};

/** Normal when there is no error with a button state (no Active error of the code at the workstation). */
export function tileState(error: Pick<ErrorSummary, 'ButtonState'> | undefined): TileState {
  return (error === undefined ? undefined : TILE_STATE_BY_BUTTON_STATE[error.ButtonState]) ?? 'Normal';
}

/**
 * True when the error is of another workstation than the one given (null = no filter).
 * With a workstation, an own error without any workstation (reported before FEATURE-2026-006 or while the user was at none) still counts, so an open
 * problem stays highlighted after the update and is not reported a second time.
 */
function isOtherPlace(error: ErrorSummary, workstationId: string | null): boolean {
  if (workstationId === null) {
    return false;
  }
  const errorWorkstationId = error.WorkstationId ?? '';
  return errorWorkstationId !== '' && errorWorkstationId !== workstationId;
}

/**
 * True when the error was reported at the workstation the user is at (null = the user is at none, then: reported without a workstation). Stricter than the
 * tiles (isOtherPlace): the same rule as "Acknowledge all" of the backend, which only closes what was provably reported here (FEATURE-2026-009, FR-04).
 */
export function isReportedAt(error: Pick<ErrorSummary, 'WorkstationId'>, workstationId: string | null): boolean {
  return (error.WorkstationId ?? '') === (workstationId ?? '');
}

/** The newest own error with a button state per error code (the one a tile shows); errors without a button state are finished and not on the grid. */
export function latestErrorByCode(errors: readonly ErrorSummary[], workstationId: string | null = null): Map<string, ErrorSummary> {
  const newest = new Map<string, ErrorSummary>();
  for (const error of errors) {
    if (tileState(error) === 'Normal' || isOtherPlace(error, workstationId)) {
      continue;
    }
    const existing = newest.get(error.ErrorCodeId);
    if (existing === undefined || error.Number > existing.Number) {
      newest.set(error.ErrorCodeId, error);
    }
  }
  return newest;
}

/** Replaces %Name% placeholders of a translated text. */
/** A span of time in whole days, hours (0–23) and minutes (0–59), for the "waiting since" text of a tile; a negative span (clock skew) is 0. */
export function elapsedParts(spanMs: number): { days: number; hours: number; minutes: number } {
  const totalMinutes = Math.max(0, Math.floor(spanMs / 60_000));
  return { days: Math.floor(totalMinutes / 1440), hours: Math.floor(totalMinutes / 60) % 24, minutes: totalMinutes % 60 };
}

/**
 * How long an error has been waiting, e.g. "25 min", "2 h 5 min", "3 d"; empty under a minute (the caller then says "just now").
 * The units are the texts of the tile (EMT_TILE_*).
 */
export function elapsedText(spanMs: number, translate: (key: string) => string): string {
  const parts = elapsedParts(spanMs);
  if (parts.days > 0) {
    return translate('EMT_TILE_DAYS').replace('%N%', String(parts.days));
  }
  if (parts.hours > 0) {
    return translate('EMT_TILE_HOURS').replace('%H%', String(parts.hours)).replace('%M%', String(parts.minutes));
  }
  return parts.minutes > 0 ? translate('EMT_TILE_MINUTES').replace('%N%', String(parts.minutes)) : '';
}

/**
 * The remarks of the handling side that the reporter may read, newest first: a note, or the text of a status action (resolve, reject, ...).
 * What the reporter wrote himself (the text of a cancel) is no remark. Same rule as ErrorRecord.GetLatestNote of the backend.
 */
export function reporterRemarks(events: readonly ErrorEvent[]): ErrorEvent[] {
  return events
    .filter((event) => (event.Text ?? '').trim() !== '' && (event.EventType === 'NoteAdded' || (event.EventType === 'StatusChanged' && event.Action !== 'Cancel')))
    .sort((a, b) => b.Seq - a.Seq);
}

export function fillPlaceholders(template: string, values: Record<string, string>): string {
  return Object.entries(values).reduce((text, [name, value]) => text.split(`%${name}%`).join(value), template);
}
