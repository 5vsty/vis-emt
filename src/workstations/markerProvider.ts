import { store } from '@fsdev/pluginapi';
import { getEventBus } from '@fsdev/eventbus/eventBus.js';
import { MARKER_LAYER_EVENTS, WORKSTATION_MARKER_COALESCE_MS, WORKSTATION_MARKER_LAYER_ID, WORKSTATION_PERMISSIONS, WORKSTATION_STORE_KEY } from './constants';
import { buildMarkerLayer, initialMarkerLayerState, reduceMarkerLayer, toMarkers, withPendingMarker, type MarkerLayerEvent, type MarkerLayerState, type PendingMarker } from './markerLayerState';
import { hasWorkstationPermission } from './useWorkstationPermission';
import type { SnapshotState } from './store';
import type { HallCatalog, WorkstationSummary } from './types';

/**
 * Provider side of the marker layer contract with Visualization gen-1 (07 §5.1, §5.2), over the shared
 * `@fsdev/eventbus` instance (ADR-016): markers come from the store (snapshot + push), are sent only while
 * Standard is shown on the map (`setMarkerMode`, driven by the mode controller from the map context), changes
 * are coalesced for 250 ms. The layer is not interactive: markers cannot be clicked (workstations are created
 * and changed from Settings). The rules live in the pure `markerLayerState.ts`.
 */

const LOG_PREFIX = '[Emt][Workstations][Markers]';

let started = false;
let layerState: MarkerLayerState = initialMarkerLayerState();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
/** Point picked for the open form on the map, not saved yet (drawn as an extra marker). */
let pendingMarker: PendingMarker | null = null;
/** The form that set `pendingMarker`; only it can clear it. */
let pendingOwner: object | null = null;

function getWorkstations(): WorkstationSummary[] {
  return (store.getters[`${WORKSTATION_STORE_KEY}/getWorkstations`] as WorkstationSummary[] | undefined) ?? [];
}

function isDataUnavailable(): boolean {
  const snapshotState = store.getters[`${WORKSTATION_STORE_KEY}/getSnapshotState`] as SnapshotState | undefined;
  return snapshotState === 'unavailable' || snapshotState === 'forbidden';
}

function canRead(): boolean {
  return hasWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.READ);
}

function emitSet(withMarkers: boolean) {
  const markers = withMarkers ? withPendingMarker(toMarkers(getWorkstations()), pendingMarker) : [];
  getEventBus().emit(MARKER_LAYER_EVENTS.SET, buildMarkerLayer({ withMarkers, dataUnavailable: isDataUnavailable(), markers }));
}

function clearFlushTimer() {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
}

function dispatch(event: MarkerLayerEvent) {
  try {
    const result = reduceMarkerLayer(layerState, event);
    layerState = result.state;
    for (const effect of result.effects) {
      switch (effect.type) {
        case 'set':
          emitSet(effect.withMarkers);
          break;
        case 'remove':
          getEventBus().emit(MARKER_LAYER_EVENTS.REMOVE, { layerId: WORKSTATION_MARKER_LAYER_ID });
          break;
        case 'schedule':
          clearFlushTimer();
          flushTimer = setTimeout(() => {
            flushTimer = null;
            dispatch({ type: 'flush' });
          }, WORKSTATION_MARKER_COALESCE_MS);
          break;
        case 'cancelSchedule':
          clearFlushTimer();
          break;
      }
    }
  } catch (error) {
    console.error(`${LOG_PREFIX} layer update failed`, error);
  }
}

/** Called by the mode controller from the map context: true while LocationOverview is active in Standard. */
export function setMarkerMode(inMode: boolean) {
  dispatch({ type: 'mode', inMode });
}

/**
 * The form on the map shows its picked, not yet saved point (null: none). Sent at once while Standard is
 * shown (a REQUEST answer = SET with the current markers); otherwise nothing is sent.
 */
export function setPendingMarker(pending: PendingMarker | null, owner: object) {
  if (pending === null && pendingOwner !== owner) {
    return; // a replaced form unmounting after the new one has set its point
  }
  const next = pending === null ? null : { ...pending, position: { ...pending.position } };
  pendingOwner = next === null ? null : owner;
  if (JSON.stringify(next) === JSON.stringify(pendingMarker)) {
    return;
  }
  pendingMarker = next;
  if (layerState.inMode) {
    dispatch({ type: 'request' });
  }
}

function onLayerRequest() {
  dispatch({ type: 'request' });
}

function onHallCatalog(payload: HallCatalog | undefined) {
  if (payload === undefined || payload === null || typeof payload !== 'object') {
    return;
  }
  store.commit(`${WORKSTATION_STORE_KEY}/setCatalog`, payload);
}

export function startMarkerProvider() {
  if (started) {
    return;
  }
  started = true;

  const bus = getEventBus();
  bus.on(MARKER_LAYER_EVENTS.REQUEST, onLayerRequest);
  bus.on(MARKER_LAYER_EVENTS.HALL_CATALOG, onHallCatalog as (payload: never) => void);

  store.watch(
    () => canRead(),
    (allowed: boolean) => dispatch({ type: 'access', canRead: allowed }),
    { immediate: true },
  );

  // Every snapshot and push changes the getter's array or the snapshot state (realtime in Standard, ADR-016).
  store.watch(
    () => [store.getters[`${WORKSTATION_STORE_KEY}/getWorkstations`], store.getters[`${WORKSTATION_STORE_KEY}/getSnapshotState`]],
    () => dispatch({ type: 'dataChanged' }),
  );
  // No hall catalog request at start-up: the mode controller asks for it when the map shows Standard.
}
