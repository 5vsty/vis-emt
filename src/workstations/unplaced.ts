import type { PositionValidity } from './position';
import type { WorkstationPosition, WorkstationSummary } from './types';

/**
 * Pure logic of the "Not placed" list in the Workstation mode (FR-22, BR-30, 05 ADR-015, RV-19): the
 * workstations of the store that have no position or a position that is invalid in the current build (by the
 * hall catalog), Inactive ones included and marked, with the reason, searchable by code or name. No entry to
 * create a workstation. No store, no DOM: the validity check is passed in.
 */

export type UnplacedReason = 'notPlaced' | 'invalidPosition';

export interface UnplacedEntry {
  id: string;
  code: string;
  name: string;
  active: boolean;
  reason: UnplacedReason;
}

export interface UnplacedList {
  /** Entries matching the search, sorted by code. */
  entries: UnplacedEntry[];
  /** Entries before the search; 0 ⇒ "every workstation has a valid position" (EX-47, AC-96). */
  total: number;
}

/** Search text compared with code and name, case-insensitive, trimmed; empty matches everything. */
export function matchesUnplacedQuery(entry: Pick<UnplacedEntry, 'code' | 'name'>, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (needle === '') {
    return true;
  }
  return entry.code.toLocaleLowerCase().includes(needle) || entry.name.toLocaleLowerCase().includes(needle);
}

/**
 * The list from the current store data (A-47: the list follows the store, so a workstation that got a position
 * or was deleted leaves it). `validity` judges a stored position against the hall catalog; 'unknown' (no
 * usable catalog yet) does not list a placed workstation, because it cannot be told invalid.
 */
export function buildUnplacedList(workstations: WorkstationSummary[], validity: (position: WorkstationPosition) => PositionValidity, query = ''): UnplacedList {
  const all: UnplacedEntry[] = [];
  for (const ws of workstations) {
    let reason: UnplacedReason | null = null;
    if (ws.Position === null || ws.Position === undefined) {
      reason = 'notPlaced';
    } else if (validity(ws.Position) === 'invalid') {
      reason = 'invalidPosition';
    }
    if (reason !== null) {
      all.push({ id: ws.Id, code: ws.Code, name: ws.Name, active: ws.Active === true, reason });
    }
  }
  all.sort((a, b) => a.code.localeCompare(b.code, undefined, { sensitivity: 'base', numeric: true }));
  return { entries: all.filter((entry) => matchesUnplacedQuery(entry, query)), total: all.length };
}

/** Banner subject of a chosen workstation (07 §5.4 `subject.label`): "code · name". */
export function unplacedSubjectLabel(entry: Pick<UnplacedEntry, 'code' | 'name'>): string {
  const name = entry.name.trim();
  return name === '' ? entry.code : `${entry.code} · ${name}`;
}
