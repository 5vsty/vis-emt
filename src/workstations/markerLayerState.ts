import { WORKSTATION_MARKER_LAYER_ID, WORKSTATION_MARKER_LAYER_KEYS, WORKSTATION_PENDING_MARKER_COLOR, WORKSTATION_PENDING_MARKER_ID, WORKSTATION_STATUS_COLORS, WORKSTATION_VIEW_MODE } from './constants';
import type { Marker, MarkerLayer, WorkstationPosition, WorkstationTypeConfig, WorkstationSummary } from './types';

/** Point picked for the open form of the mode and not saved yet. */
export interface PendingMarker {
  /** '' = new workstation; otherwise its stored marker is hidden while the pending one is shown. */
  workstationId: string;
  position: WorkstationPosition;
  /** Code typed in the form ('' allowed). */
  label: string;
}

/** Markers with the pending point of the open form: replaces the stored marker of that workstation (if any). */
export function withPendingMarker(markers: Marker[], pending: PendingMarker | null): Marker[] {
  if (pending === null) {
    return markers;
  }
  const others = pending.workstationId === '' ? markers : markers.filter((marker) => marker.id !== pending.workstationId);
  const stored = pending.workstationId === '' ? undefined : markers.find((marker) => marker.id === pending.workstationId);
  const marker: Marker = {
    id: WORKSTATION_PENDING_MARKER_ID,
    x: pending.position.X,
    y: pending.position.Y,
    z: pending.position.Z,
    hall: pending.position.Hall,
    floor: pending.position.Floor,
    label: pending.label !== '' ? pending.label : (stored?.label ?? ''),
    color: WORKSTATION_PENDING_MARKER_COLOR,
  };
  if (stored?.title !== undefined) {
    marker.title = stored.title;
  }
  if (stored?.icon !== undefined) {
    marker.icon = stored.icon;
  }
  return [...others, marker];
}

/**
 * Pure logic of the marker provider (07 §5.1 "Quy tắc P" v0.7, ADR-016, RV-09). No store, no eventbus, no
 * timer: `reduceMarkerLayer` takes the state and one event and returns the new state plus the effects.
 *
 * - Markers are sent only while the map context says `active ∧ statusMode === WORKSTATION_VIEW_MODE`:
 *   entering the mode ⇒ SET at once; a store change (push, snapshot) in the mode ⇒ SET after 250 ms (several
 *   changes in that time give one SET); leaving the mode ⇒ SET with `markers: []`.
 * - A REQUEST is answered with SET (markers only in the mode, otherwise `[]`).
 * - Without Read-Workstations nothing is sent; losing it after a SET ⇒ REMOVE.
 * - Which markers and the "data unavailable" notice are decided when the SET is built (`buildMarkerLayer`).
 */

export interface MarkerLayerState {
  /** Map context: LocationOverview active and in the Workstation mode. */
  inMode: boolean;
  /** Read-Workstations. */
  canRead: boolean;
  /** A SET was emitted since the last REMOVE (only then a REMOVE makes sense). */
  published: boolean;
  /** A coalesced SET is scheduled. */
  flushPending: boolean;
}

export type MarkerLayerEvent =
  /** From the map context (07 §5.3); repeated values are ignored. */
  | { type: 'mode'; inMode: boolean }
  /** Workstations or snapshot state in the store changed. */
  | { type: 'dataChanged' }
  /** The coalescing timer fired. */
  | { type: 'flush' }
  /** `VISUALIZATION_MARKER_LAYER_REQUEST`. */
  | { type: 'request' }
  /** Read-Workstations granted / lost. */
  | { type: 'access'; canRead: boolean };

export type MarkerLayerEffect =
  /** Emit SET; `withMarkers: false` sends `markers: []`. */
  | { type: 'set'; withMarkers: boolean }
  | { type: 'remove' }
  /** Start the 250 ms timer. */
  | { type: 'schedule' }
  /** Stop the timer. */
  | { type: 'cancelSchedule' };

export interface MarkerLayerResult {
  state: MarkerLayerState;
  effects: MarkerLayerEffect[];
}

export function initialMarkerLayerState(): MarkerLayerState {
  return { inMode: false, canRead: false, published: false, flushPending: false };
}

function cancelPending(state: MarkerLayerState, effects: MarkerLayerEffect[]): MarkerLayerState {
  if (!state.flushPending) {
    return state;
  }
  effects.push({ type: 'cancelSchedule' });
  return { ...state, flushPending: false };
}

export function reduceMarkerLayer(state: MarkerLayerState, event: MarkerLayerEvent): MarkerLayerResult {
  const effects: MarkerLayerEffect[] = [];
  switch (event.type) {
    case 'mode': {
      if (event.inMode === state.inMode) {
        return { state, effects }; // MAP_CONTEXT may come twice (first mount) or for another reason
      }
      let next = cancelPending({ ...state, inMode: event.inMode }, effects);
      if (next.canRead) {
        // Entering: current markers at once (FR-11). Leaving: empty layer, so Standard draws nothing (BR-06).
        effects.push({ type: 'set', withMarkers: event.inMode });
        next = { ...next, published: true };
      }
      return { state: next, effects };
    }
    case 'dataChanged': {
      if (!state.inMode || !state.canRead || state.flushPending) {
        return { state, effects }; // outside the mode nothing is sent (NFR-04 (1)); a pending SET carries this change too
      }
      effects.push({ type: 'schedule' });
      return { state: { ...state, flushPending: true }, effects };
    }
    case 'flush': {
      const next = { ...state, flushPending: false };
      if (!next.inMode || !next.canRead) {
        return { state: next, effects };
      }
      effects.push({ type: 'set', withMarkers: true });
      return { state: { ...next, published: true }, effects };
    }
    case 'request': {
      if (!state.canRead) {
        return { state, effects };
      }
      const next = cancelPending(state, effects);
      effects.push({ type: 'set', withMarkers: next.inMode });
      return { state: { ...next, published: true }, effects };
    }
    case 'access': {
      if (event.canRead === state.canRead) {
        return { state, effects };
      }
      if (!event.canRead) {
        let next = cancelPending({ ...state, canRead: false }, effects);
        if (next.published) {
          effects.push({ type: 'remove' });
          next = { ...next, published: false };
        }
        return { state: next, effects };
      }
      // Permission arrived (UserManager answers late): in the mode the markers are sent now.
      if (state.inMode) {
        effects.push({ type: 'set', withMarkers: true });
        return { state: { ...state, canRead: true, published: true }, effects };
      }
      return { state: { ...state, canRead: true }, effects };
    }
    default:
      return { state, effects };
  }
}

export interface MarkerLayerInput {
  withMarkers: boolean;
  /** Snapshot state 'unavailable' / 'forbidden' (NFR-06). */
  dataUnavailable: boolean;
  markers: Marker[];
}

/** SET payload (07 §5.1): interactive layer of the Workstation mode; no markers but a notice when the data is unavailable. */
export function buildMarkerLayer(input: MarkerLayerInput): MarkerLayer {
  const unavailable = input.withMarkers && input.dataUnavailable;
  return {
    layerId: WORKSTATION_MARKER_LAYER_ID,
    label: WORKSTATION_MARKER_LAYER_KEYS.LABEL,
    viewMode: WORKSTATION_VIEW_MODE,
    interactive: true,
    hints: { zoomIn: WORKSTATION_MARKER_LAYER_KEYS.ZOOM_HINT },
    notice: unavailable ? WORKSTATION_MARKER_LAYER_KEYS.DATA_UNAVAILABLE : null,
    markers: input.withMarkers && !unavailable ? input.markers.map((marker) => ({ ...marker })) : [],
  };
}

/** Active workstations with a position, as markers (07 §5.1; BR-06 (5)(6), A-50): colour by status, icon by type, label = code, title = name. */
export function toMarkers(workstations: WorkstationSummary[], types: WorkstationTypeConfig[] | undefined): Marker[] {
  return workstations
    .filter((ws) => ws.Active === true && ws.Position !== null && ws.Position !== undefined)
    .map((ws) => {
      const position = ws.Position as NonNullable<WorkstationSummary['Position']>;
      const marker: Marker = {
        id: ws.Id,
        x: position.X,
        y: position.Y,
        z: position.Z,
        hall: position.Hall,
        floor: position.Floor,
        label: ws.Code,
        title: ws.Name,
        color: WORKSTATION_STATUS_COLORS[ws.Status] ?? WORKSTATION_STATUS_COLORS.Running,
      };
      const icon = types?.find((type) => type.Id === ws.TypeId)?.Icon;
      if (icon !== undefined && icon !== '') {
        marker.icon = icon;
      }
      return marker;
    });
}
