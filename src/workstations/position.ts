import type { HallCatalog, PlacementCurrent, PlacementPosition, WorkstationModuleConfig, WorkstationPosition } from './types';

/**
 * Position helpers (05 ADR-004, 07 §3.5, §5.3). The backend does not check geometry; the frontend
 * compares a stored position with the hall catalog of the current build (BR-12).
 */

export type PositionValidity = 'valid' | 'invalid' | 'unknown';

/** True if the catalog can be used to judge positions (received, build has halls, loaded). */
export function isCatalogUsable(catalog: HallCatalog | null | undefined): catalog is HallCatalog {
  return catalog !== null && catalog !== undefined && catalog.available === true && catalog.loaded === true && Array.isArray(catalog.halls);
}

const SVG_NS = 'http://www.w3.org/2000/svg';
let hitTestSvg: SVGSVGElement | null = null;
const hitTestPaths = new Map<string, SVGPathElement>();

/**
 * Point-in-outline test with the browser's own SVG geometry (`isPointInFill`, nonzero rule like paper.js),
 * so no paper.js dependency is needed in vis-emt. The helper SVG is hidden and kept for reuse.
 */
function pathContains(pathData: string, x: number, y: number): boolean | undefined {
  if (typeof document === 'undefined') {
    return undefined;
  }
  try {
    if (hitTestSvg === null || !hitTestSvg.isConnected) {
      hitTestSvg = document.createElementNS(SVG_NS, 'svg');
      hitTestSvg.setAttribute('aria-hidden', 'true');
      hitTestSvg.setAttribute('width', '0');
      hitTestSvg.setAttribute('height', '0');
      hitTestSvg.style.position = 'absolute';
      hitTestSvg.style.visibility = 'hidden';
      hitTestSvg.style.pointerEvents = 'none';
      document.body.appendChild(hitTestSvg);
      hitTestPaths.clear();
    }
    let path = hitTestPaths.get(pathData);
    if (path === undefined) {
      path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', pathData);
      hitTestSvg.appendChild(path);
      hitTestPaths.set(pathData, path);
    }
    if (typeof path.isPointInFill !== 'function') {
      return undefined;
    }
    return path.isPointInFill({ x, y });
  } catch (error) {
    console.warn('[Emt][Workstations] hall outline hit test failed', error);
    return undefined;
  }
}

/**
 * Valid in the current build ⇔ hall exists, (origin + (x, y)) lies in its outline and the band `Floor`
 * exists with min ≤ Z ≤ (max ?? ∞) (07 §5.3). 'unknown' when there is no usable catalog.
 */
export function getPositionValidity(position: WorkstationPosition | null | undefined, catalog: HallCatalog | null | undefined): PositionValidity {
  if (position === null || position === undefined) {
    return 'valid';
  }
  if (!isCatalogUsable(catalog)) {
    return 'unknown';
  }
  const hall = catalog.halls.find((entry) => entry.name === position.Hall);
  if (hall === undefined) {
    return 'invalid';
  }
  const band = hall.bands.find((entry) => entry.index === position.Floor);
  if (band === undefined || position.Z < band.min || (band.max !== null && position.Z > band.max)) {
    return 'invalid';
  }
  const inside = pathContains(hall.path, (catalog.origin?.x ?? 0) + position.X, (catalog.origin?.y ?? 0) + position.Y);
  if (inside === undefined) {
    return 'unknown';
  }
  return inside ? 'valid' : 'invalid';
}

/**
 * Hall / floor label as the backend builds it (07 §3.5, `WorkstationConfig.GetHallLabel/GetFloorLabel`), for a position
 * that is not saved yet (BR-25). Like the backend, an empty label counts as missing, hence `||` and not `??`.
 */
export function buildLocationLabels(position: WorkstationPosition, config: WorkstationModuleConfig | undefined): { hallLabel: string; floorLabel: string } {
  const hallLabel = config?.HallLabels?.[position.Hall] || position.Hall;
  const floorLabel = config?.FloorLabels?.[position.Hall]?.[String(position.Floor)] || position.FloorRange;
  return { hallLabel, floorLabel };
}

export function formatLocation(hallLabel: string, floorLabel: string): string {
  if (hallLabel === '' && floorLabel === '') {
    return '';
  }
  return `${hallLabel} / ${floorLabel}`;
}

export function samePosition(a: WorkstationPosition | null | undefined, b: WorkstationPosition | null | undefined): boolean {
  if (a === null || a === undefined || b === null || b === undefined) {
    return (a ?? null) === (b ?? null);
  }
  return a.X === b.X && a.Y === b.Y && a.Z === b.Z && a.Hall === b.Hall && a.Floor === b.Floor && a.FloorRange === b.FloorRange;
}

/** Message position (PascalCase) -> `PlacementRequest.current` (camelCase, 07 §5.4); null when not placed. */
export function toPlacementCurrent(position: WorkstationPosition | null | undefined): PlacementCurrent | null {
  if (position === null || position === undefined) {
    return null;
  }
  return { x: position.X, y: position.Y, z: position.Z, hall: position.Hall, floor: position.Floor };
}

/** Placement result (camelCase, 07 §5.4 `PlacementPosition`) -> message position (PascalCase, 07 §3.2). */
export function fromPickedPosition(picked: PlacementPosition | null | undefined): WorkstationPosition | null {
  if (picked === null || picked === undefined) {
    return null;
  }
  return { X: picked.x, Y: picked.y, Z: picked.z, Hall: picked.hall, Floor: picked.floor, FloorRange: picked.floorRange };
}

/** Table row (hidden columns PosHall, PosFloor, PosX, PosY, PosZ, 07 §4) -> position; null when not placed. */
export function positionFromRow(row: Record<string, unknown> | undefined): WorkstationPosition | null {
  // Placed is the string "False" in the table rows (07 §4); `false` is kept for rows that were not built by the backend table
  if (row === undefined || row.Placed === false || row.Placed === 'False' || row.PosHall === undefined || row.PosHall === null || row.PosHall === '') {
    return null;
  }
  const x = Number(row.PosX);
  const y = Number(row.PosY);
  const z = Number(row.PosZ);
  const floor = Number(row.PosFloor);
  if (![x, y, z, floor].every(Number.isFinite)) {
    return null;
  }
  return { X: x, Y: y, Z: z, Hall: String(row.PosHall), Floor: floor, FloorRange: '' };
}
