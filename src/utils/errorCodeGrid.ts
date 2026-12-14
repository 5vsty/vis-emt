import type { ErrorCodeOption, ErrorSummary } from '@/types';

/**
 * The codes the tablet grid shows: the backend sends at most 8 codes plus "Other" (FEATURE-2026-007), already in the order of their codes (numbers inside a code
 * compare as numbers). The order of the backend is kept as it is, so that the page shows exactly the codes the backend picked in the same order (critic round 2);
 * "Other" is always the last tile.
 */
export function gridCodes(codes: readonly ErrorCodeOption[]): ErrorCodeOption[] {
  return [...codes.filter((code) => !code.IsOther), ...codes.filter((code) => code.IsOther)];
}

/** The fixed layout of the grid: columns and rows depend only on the number of tiles (<= 4: 2x2, <= 6: 3x2, <= 9: 3x3). */
export function gridLayout(tileCount: number): { columns: number; rows: number } {
  if (tileCount <= 4) {
    return { columns: 2, rows: 2 };
  }
  if (tileCount <= 6) {
    return { columns: 3, rows: 2 };
  }
  return { columns: 3, rows: Math.ceil(tileCount / 3) };
}

/** The state of a tile (design 4.1), derived only from the ButtonState of the newest error of the code, never stored. */
export type TileState = 'Normal' | 'Reported' | 'TicketCreated' | 'InProgress';

/** The ButtonState values of the backend that put a tile into a state other than Normal. */
const TILE_STATE_BY_BUTTON_STATE: Record<string, TileState> = {
  REPORTED: 'Reported',
  TICKET_CREATED: 'TicketCreated',
  IN_PROGRESS: 'InProgress',
};

/** The status of the StatusColors config whose tone a tile state takes (Reported -> NEW, TicketCreated -> ACKNOWLEDGED, InProgress -> IN_PROGRESS). */
export const TILE_STATE_TONE_STATUS: Record<Exclude<TileState, 'Normal'>, string> = {
  Reported: 'NEW',
  TicketCreated: 'ACKNOWLEDGED',
  InProgress: 'IN_PROGRESS',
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

export function fillPlaceholders(template: string, values: Record<string, string>): string {
  return Object.entries(values).reduce((text, [name, value]) => text.split(`%${name}%`).join(value), template);
}
