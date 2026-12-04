import { getEventBus } from '@fsdev/eventbus/eventBus.js';
import { MAP_CONTEXT_EVENTS, MAP_FOCUS_EVENTS, MARKER_LAYER_EVENTS, WORKSTATION_ADAPTIVE_WINDOW, WORKSTATION_HOST_EVENTS, WORKSTATION_VISUALIZATION_PAGE_KEY } from './constants';
import type { WorkstationPosition, WorkstationWindowContext } from './types';

/** Options of the adaptive window = props of `WorkstationWindow.vue` (07 §5.7 `Options`). */
export interface WorkstationWindowOptions {
  /** '' = new workstation. */
  workstationId: string;
  context: WorkstationWindowContext;
  /** Map only: position picked in the placement step ("Add workstation"); not saved yet. */
  position?: WorkstationPosition;
  /** Title in the header of the right sheet; the shell translates the key and cannot change it after the window is open. */
  headerTitle: string;
}

export interface OpenWorkstationWindowOptions {
  context?: WorkstationWindowContext;
  position?: WorkstationPosition | null;
  /** Passed as `callbackOnClose`; the shell calls it when the window is closed (or covered by a new one). */
  onClose?: () => void;
}

/**
 * Opens the workstation window (FR-03): from the table in Settings (`context: 'settings'`), or as form on the
 * map in the mode (`context: 'map'`, ADR-015). No id creates a new workstation. Opening another adaptive
 * window stacks it, so the mode controller closes an open form first (05 F11).
 */
export function openWorkstationWindow(workstationId?: string, options: OpenWorkstationWindowOptions = {}) {
  const id = workstationId ?? '';
  const windowOptions: WorkstationWindowOptions = { workstationId: id, context: options.context ?? 'settings', headerTitle: id === '' ? 'WORKSTATION_NEW' : 'WORKSTATION_TITLE' };
  if (options.position !== undefined && options.position !== null) {
    windowOptions.position = { ...options.position };
  }
  const event: Record<string, unknown> = {
    PageType: 'adaptive',
    Id: WORKSTATION_ADAPTIVE_WINDOW,
    Options: windowOptions,
    Position: 'right',
    Size: 'middle',
  };
  if (options.onClose !== undefined) {
    event.callbackOnClose = options.onClose;
  }
  getEventBus().emit(WORKSTATION_HOST_EVENTS.EVENT_ADAPTIVE_WINDOW, event);
}

/** Closes every adaptive window on the right (07 §5.7); the shell calls their `callbackOnClose`. */
export function closeWorkstationWindows() {
  getEventBus().emit(WORKSTATION_HOST_EVENTS.EVENT_CLOSE_ALL_ADAPTIVE_WINDOWS, { Position: 'right' });
}

/** Asks Visualization for its hall catalog (07 §5.2; only from Settings > Workstations and when entering the mode). */
export function requestHallCatalog() {
  getEventBus().emit(MARKER_LAYER_EVENTS.HALL_CATALOG_REQUEST, {});
}

/** Asks Visualization for its map context (07 §5.3); answered while LocationOverview exists. */
export function requestMapContext() {
  getEventBus().emit(MAP_CONTEXT_EVENTS.REQUEST, {});
}

/** Asks Visualization to bring a stored position into view (its hall fills the map, the point is centred). */
export function requestMapFocus(position: WorkstationPosition) {
  getEventBus().emit(MAP_FOCUS_EVENTS.FOCUS, {
    position: { x: position.X, y: position.Y, z: position.Z, hall: position.Hall, floor: position.Floor },
  });
}

/** Switches the shell to the Visualization page (`EVENT_PAGE_SWITCH`), keeping its pan/zoom. */
export function switchToVisualizationPage() {
  getEventBus().emit(WORKSTATION_HOST_EVENTS.EVENT_PAGE_SWITCH, {
    PageType: 'primary',
    key: WORKSTATION_VISUALIZATION_PAGE_KEY,
    options: { preservePanZoom: true },
  });
}

/** `CHANGE_MODE` of the shell (07 §5.7): reapply the mode from the URL, or back to Standard when the conditions are lost. */
export function emitChangeMode(mode: string) {
  getEventBus().emit(WORKSTATION_HOST_EVENTS.CHANGE_MODE, mode);
}
