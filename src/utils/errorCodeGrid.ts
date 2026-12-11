import { OPEN_STATUSES } from '@/constants';
import type { ErrorCodeOption, ErrorSummary } from '@/types';

const STORED_LOCATION_KEY = 'emt.report.locationId';

/**
 * The codes the tablet grid shows. The MVP has no "Other" code and no free text (designer 2.2), so it is left out;
 * the order is by code (numbers inside a code compare as numbers) so that the tiles do not move between visits.
 */
export function gridCodes(codes: readonly ErrorCodeOption[]): ErrorCodeOption[] {
  return codes.filter((code) => !code.IsOther).sort((a, b) => a.Code.localeCompare(b.Code, undefined, { numeric: true, sensitivity: 'base' }));
}

/**
 * Statuses the operator sees (tiles and own table). RESOLVED and the final statuses leave the screen: the tile turns white again and
 * a tap on it reports a new error.
 */
export const TILE_STATUSES = ['NEW', 'ACKNOWLEDGED', 'IN_PROGRESS'] as const;

/** What a tile of the operator page can show (module config ReportPage.TileFields); the last three belong to the newest open error of the code. */
export const TILE_FIELDS = ['Title', 'Code', 'Status', 'ReportedAt', 'ErrorNumber'] as const;
export type TileField = (typeof TILE_FIELDS)[number];
export const DEFAULT_TILE_FIELDS: readonly TileField[] = ['Status', 'Title'];
/** A tile shows at most this many: the title must stay the big thing on it. */
export const MAX_TILE_FIELDS = 3;

/** The configured fields: known names only, each once, at most three; nothing usable gives the default. */
export function tileFields(configured: unknown): TileField[] {
  if (!Array.isArray(configured)) {
    return [...DEFAULT_TILE_FIELDS];
  }
  const fields = configured.filter((field, index): field is TileField => (TILE_FIELDS as readonly unknown[]).includes(field) && configured.indexOf(field) === index);
  return fields.length === 0 ? [...DEFAULT_TILE_FIELDS] : fields.slice(0, MAX_TILE_FIELDS);
}

/**
 * True when the error is of another place than the one given: the workstation counts when there is one, else the location (null = no filter).
 * With a workstation, an own error without any workstation (reported before FEATURE-2026-006 or while the user was at none) still counts, so an open
 * problem stays highlighted after the update and is not reported a second time.
 */
function isOtherPlace(error: ErrorSummary, locationId: string | null, workstationId: string | null): boolean {
  if (workstationId !== null) {
    const errorWorkstationId = error.WorkstationId ?? '';
    return errorWorkstationId !== '' && errorWorkstationId !== workstationId;
  }
  return locationId !== null && error.LocationId !== locationId;
}

/** The newest shown error per error code (own errors), the one a tile shows. */
export function latestErrorByCode(errors: readonly ErrorSummary[], locationId: string | null, workstationId: string | null = null): Map<string, ErrorSummary> {
  const newest = new Map<string, ErrorSummary>();
  for (const error of errors) {
    if (!(TILE_STATUSES as readonly string[]).includes(error.Status) || isOtherPlace(error, locationId, workstationId)) {
      continue;
    }
    const existing = newest.get(error.ErrorCodeId);
    if (existing === undefined || error.Number > existing.Number) {
      newest.set(error.ErrorCodeId, error);
    }
  }
  return newest;
}

export function isOpenStatus(status: string): boolean {
  return (OPEN_STATUSES as readonly string[]).includes(status);
}

/**
 * The newest not finished error per error code (own errors). With a workstation only the errors of that workstation count (it replaces the location),
 * else with a location only the errors of that location.
 * A tile of such a code is highlighted and a second tap does not report the same problem again.
 */
export function openErrorsByCode(errors: readonly ErrorSummary[], locationId: string | null, workstationId: string | null = null): Map<string, ErrorSummary> {
  const result = new Map<string, ErrorSummary>();
  for (const error of errors) {
    if (!isOpenStatus(error.Status) || isOtherPlace(error, locationId, workstationId)) {
      continue;
    }
    const existing = result.get(error.ErrorCodeId);
    if (existing === undefined || error.Number > existing.Number) {
      result.set(error.ErrorCodeId, error);
    }
  }
  return result;
}

/** Replaces %Name% placeholders of a translated text. */
export function fillPlaceholders(template: string, values: Record<string, string>): string {
  return Object.entries(values).reduce((text, [name, value]) => text.split(`%${name}%`).join(value), template);
}

/** The location chosen last time on this device; empty if there is none or the storage is not available. */
export function loadStoredLocation(): string {
  try {
    return localStorage.getItem(STORED_LOCATION_KEY) ?? '';
  } catch {
    return '';
  }
}

export function storeLocation(locationId: string): void {
  try {
    localStorage.setItem(STORED_LOCATION_KEY, locationId);
  } catch {
    // The storage can be blocked (private mode); the choice is then only kept until the page closes.
  }
}
