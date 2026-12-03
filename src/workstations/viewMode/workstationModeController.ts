import { readonly, ref } from 'vue';
import { store } from '@fsdev/pluginapi';
import { getEventBus } from '@fsdev/eventbus/eventBus.js';
import { failedResponse } from '@fsdev/overlay';
import { MAP_CONTEXT_EVENTS, WORKSTATION_ACTION_BUTTONS, WORKSTATION_PERMISSIONS, WORKSTATION_STORE_KEY, WORKSTATION_VIEW_MODE } from '../constants';
import { closeWorkstationWindows, emitChangeMode, openWorkstationWindow, requestHallCatalog, requestMapContext, requestMapFocus, switchToVisualizationPage } from '../hostEvents';
import { onMarkerClicked, setMarkerMode } from '../markerProvider';
import { beginPlacement, cancelPlacement, getActivePlacementSessionId, newPlacementId } from '../placement/placementClient';
import { fromPickedPosition } from '../position';
import { hasWorkstationPermission } from '../useWorkstationPermission';
import { initialWorkstationModeState, reduceWorkstationMode, type ModePermissions, type WorkstationModeEffect, type WorkstationModeEvent, type WorkstationModeState } from './workstationModeState';
import { applyActionButtons, buildActionButtons, buildWorkstationViewMode, readRouteViewMode, registerWorkstationViewMode, type WorkstationViewMode } from './workstationViewMode';
import type { IFuncWorkstationChanged } from '../messages';
import type { SnapshotState } from '../store';
import type { MapContext, WorkstationPosition, WorkstationSummary } from '../types';

/**
 * Wires the Workstation mode (05 ADR-012, ADR-014, ADR-015) to the eventbus, the store and the shell: map
 * context (07 §5.3), view mode registration and action buttons (§5.6), marker clicks (§5.1), placement step
 * (§5.4), form = adaptive window (§5.7). The rules are in the pure `workstationModeState.ts`.
 * A failure here is logged and must not take EMT down.
 */

const LOG_PREFIX = '[Emt][Workstations][ViewMode]';

let started = false;
let state: WorkstationModeState = initialWorkstationModeState(null);
let registeredViewMode: WorkstationViewMode | undefined;
let processing = false;
const queue: WorkstationModeEvent[] = [];
/** Reactive copy of `state.picking !== null` for the form. */
const picking = ref(false);

function readPermissions(): ModePermissions {
  return {
    read: hasWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.READ),
    create: hasWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.CREATE),
    edit: hasWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.EDIT),
  };
}

function isDataAvailable(): boolean {
  const snapshotState = store.getters[`${WORKSTATION_STORE_KEY}/getSnapshotState`] as SnapshotState | undefined;
  return snapshotState !== 'unavailable' && snapshotState !== 'forbidden';
}

/** 07 §5.3 payload check; anything else is ignored with a log line. */
export function toMapContext(payload: unknown): MapContext | null {
  if (payload === null || typeof payload !== 'object') {
    return null;
  }
  const value = payload as Record<string, unknown>;
  if (typeof value.active !== 'boolean' || typeof value.statusMode !== 'string' || typeof value.available !== 'boolean' || typeof value.canChangeViewMode !== 'boolean') {
    return null;
  }
  return { active: value.active, statusMode: value.statusMode, available: value.available, canChangeViewMode: value.canChangeViewMode };
}

/** One event at a time: effects may call back synchronously (e.g. `callbackOnClose` while closing windows). */
function dispatch(event: WorkstationModeEvent) {
  queue.push(event);
  if (processing) {
    return;
  }
  processing = true;
  try {
    while (queue.length > 0) {
      const next = queue.shift() as WorkstationModeEvent;
      let effects: WorkstationModeEffect[] = [];
      try {
        const result = reduceWorkstationMode(state, next);
        state = result.state;
        picking.value = state.picking !== null;
        effects = result.effects;
      } catch (error) {
        console.error(`${LOG_PREFIX} ${next.type} failed`, error);
        continue;
      }
      for (const effect of effects) {
        try {
          runEffect(effect);
        } catch (error) {
          console.error(`${LOG_PREFIX} effect ${effect.type} failed`, error);
        }
      }
    }
  } finally {
    processing = false;
  }
}

function onActionButton(name: string) {
  if (name === WORKSTATION_ACTION_BUTTONS.ADD.name) {
    dispatch({ type: 'addClicked', sessionId: newPlacementId() });
  }
}

/** Existing workstation without a banner label (update on the map): the code from the store. */
function resolveSubject(subject: { id: string | null; label: string }): { id: string | null; label: string } {
  if (subject.id === null || subject.label !== '') {
    return subject;
  }
  const workstations = (store.getters[`${WORKSTATION_STORE_KEY}/getWorkstations`] as WorkstationSummary[] | undefined) ?? [];
  const summary = workstations.find((ws) => ws.Id === subject.id);
  return summary === undefined ? subject : { id: subject.id, label: summary.Code };
}

function startPicking(effect: Extract<WorkstationModeEffect, { type: 'startPicking' }>) {
  const begun = beginPlacement({
    sessionId: effect.sessionId,
    entry: effect.entry,
    subject: resolveSubject(effect.subject),
    requiredPermission: effect.requires === 'create' ? WORKSTATION_PERMISSIONS.PERMISSIONS.CREATE : WORKSTATION_PERMISSIONS.PERMISSIONS.EDIT,
    onEnded: (outcome) => dispatch({ type: 'pickingEnded', sessionId: outcome.sessionId, reason: outcome.reason, rejectReason: outcome.rejectReason, position: fromPickedPosition(outcome.position), nextSessionId: newPlacementId() }),
  });
  if (begun === null) {
    const busy = getActivePlacementSessionId() !== null;
    dispatch({ type: 'pickingEnded', sessionId: effect.sessionId, reason: busy ? 'rejected' : 'forbidden', rejectReason: busy ? 'busy' : null, position: null, nextSessionId: newPlacementId() });
  }
}

/** The open form of the mode listens for the points clicked on the map. */
type FormPositionListener = (position: WorkstationPosition) => void;
let formPositionListener: FormPositionListener | null = null;

export function onFormPositionPicked(listener: FormPositionListener): () => void {
  formPositionListener = listener;
  return () => {
    if (formPositionListener === listener) {
      formPositionListener = null;
    }
  };
}

function runEffect(effect: WorkstationModeEffect) {
  switch (effect.type) {
    case 'register':
      registeredViewMode = registerWorkstationViewMode(buildWorkstationViewMode({ getContext: () => state.ctx, canRead: () => state.permissions.read }));
      console.info(`${LOG_PREFIX} view mode ${WORKSTATION_VIEW_MODE} registered`);
      break;
    case 'changeMode':
      emitChangeMode(effect.mode);
      break;
    case 'syncActionButtons':
      applyActionButtons(registeredViewMode, buildActionButtons(effect.buttons, onActionButton));
      break;
    case 'markerMode':
      setMarkerMode(effect.inMode);
      break;
    case 'closeWindows':
      closeWorkstationWindows();
      break;
    case 'requestCatalog':
      requestHallCatalog();
      break;
    case 'openForm': {
      const formId = effect.formId;
      openWorkstationWindow(effect.workstationId, {
        context: 'map',
        position: effect.position,
        onClose: () => dispatch({ type: 'formClosed', formId }),
      });
      break;
    }
    case 'startPicking':
      startPicking(effect);
      break;
    case 'cancelPicking':
      cancelPlacement(effect.sessionId);
      break;
    case 'repositionForm':
      formPositionListener?.({ ...effect.position });
      break;
    case 'focusWorkstation': {
      const workstations = (store.getters[`${WORKSTATION_STORE_KEY}/getWorkstations`] as WorkstationSummary[] | undefined) ?? [];
      const position = workstations.find((ws) => ws.Id === effect.workstationId)?.Position ?? null;
      if (position !== null) {
        requestMapFocus(position);
      }
      break;
    }
    case 'notify':
      failedResponse('WORKSTATION_VIEW_MODE', effect.key);
      break;
  }
}

/* ---------------- API for the form ---------------- */

/** True while a placement step runs, i.e. a click on the map takes a point. */
export const isPickingPosition = readonly(picking);

/** "Change position" of the open form of an existing workstation: from now on a click on the map moves its point. */
export function changePosition(workstationId: string) {
  dispatch({ type: 'changePositionClicked', workstationId, sessionId: newPlacementId() });
}

/**
 * Settings "Open in Visualization": closes the window, switches to the Visualization page and enters the
 * Workstation mode as soon as the map is active (`CHANGE_MODE`, once). `startAdd` (Settings "Create"): then
 * starts "Add workstation" right away. `editWorkstationId` (window of an existing workstation): then opens its
 * form on the map, as a click on its marker would.
 */
export function openWorkstationModeOnMap(options: { startAdd?: boolean; editWorkstationId?: string } = {}) {
  dispatch({ type: 'enterModeRequested', addSessionId: options.startAdd === true ? newPlacementId() : undefined, editWorkstationId: options.editWorkstationId });
  closeWorkstationWindows();
  switchToVisualizationPage();
}

/* ---------------- start-up ---------------- */

/**
 * Starts the mode controller once (from `registerWorkstations`, i.e. only with `Workstation.Enabled`). `search`
 * is the URL query at plugin start: its `viewMode` is applied again right after the registration (ADR-012 (6)).
 */
export function startWorkstationModeController(search: string) {
  if (started) {
    return;
  }
  started = true;
  state = initialWorkstationModeState(readRouteViewMode(search), readPermissions(), isDataAvailable());

  onMarkerClicked((workstationId) => dispatch({ type: 'markerClicked', workstationId }));

  getEventBus().on(MAP_CONTEXT_EVENTS.CONTEXT, ((payload: unknown) => {
    const ctx = toMapContext(payload);
    if (ctx === null) {
      console.warn(`${LOG_PREFIX} invalid map context ignored`, payload);
      return;
    }
    dispatch({ type: 'mapContext', ctx });
  }) as (payload: never) => void);

  store.watch(
    () => {
      const permissions = readPermissions();
      return `${permissions.read},${permissions.create},${permissions.edit}`;
    },
    () => dispatch({ type: 'permissions', permissions: readPermissions() }),
  );

  store.watch(
    () => isDataAvailable(),
    (available: boolean) => dispatch({ type: 'dataAvailability', available }),
  );

  store.watch(
    () => store.getters[`${WORKSTATION_STORE_KEY}/getLastChanged`] as IFuncWorkstationChanged | null,
    (change: IFuncWorkstationChanged | null) => {
      if (change !== null && change.ChangeType === 'Deleted') {
        dispatch({ type: 'subjectDeleted', workstationId: change.funcWorkstationChanged });
      }
    },
  );

  // Visualization answers while LocationOverview exists; otherwise its next activation sends the context.
  requestMapContext();
}
