import { readonly, ref } from 'vue';
import { store } from '@fsdev/pluginapi';
import { getEventBus } from '@fsdev/eventbus/eventBus.js';
import { failedResponse } from '@fsdev/overlay';
import { MAP_CONTEXT_EVENTS, WORKSTATION_HOST_EVENTS, WORKSTATION_MARKER_LAYER_LABEL, WORKSTATION_MESSAGE_ID, WORKSTATION_PERMISSIONS, WORKSTATION_STORE_KEY } from '../constants';
import { closeWorkstationWindows, emitChangeMode, openWorkstationWindow, requestHallCatalog, requestMapContext, requestMapFocus, switchToVisualizationPage } from '../hostEvents';
import { setMarkerMode, setPendingMarker } from '../markerProvider';
import { beginPlacement, cancelPlacement, getActivePlacementSessionId, newPlacementId } from '../placement/placementClient';
import { fromPickedPosition } from '../position';
import { newWorkstationToken, sendWorkstationRequest } from '../requests';
import { hasWorkstationPermission } from '../useWorkstationPermission';
import { initialWorkstationModeState, reduceWorkstationMode, type ModePermissions, type WorkstationModeEffect, type WorkstationModeEvent, type WorkstationModeState } from './workstationModeState';
import type { IFuncResponseGetWorkstation, IFuncResponseUpdateWorkstation, IFuncWorkstationChanged } from '../messages';
import type { SnapshotState } from '../store';
import type { MapContext, WorkstationPosition, WorkstationReason, WorkstationSummary } from '../types';

/**
 * Wires the workstations on the map (05 ADR-014, ADR-015) to the eventbus, the store and the shell: map context
 * (07 §5.3), markers in Standard (§5.1), placement step (§5.4), form = adaptive window (§5.7). No own view mode,
 * no button on the map, markers not clickable: creating and changing start in Settings > Workstations. The rules
 * are in the pure `workstationModeState.ts`. A failure here is logged and must not take EMT down.
 */

const LOG_PREFIX = '[Emt][Workstations][ViewMode]';

let started = false;
let state: WorkstationModeState = initialWorkstationModeState();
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
    canSave: effect.canSave,
    positionPicked: effect.positionPicked,
    onEnded: (outcome) => dispatch({ type: 'pickingEnded', sessionId: outcome.sessionId, reason: outcome.reason, rejectReason: outcome.rejectReason, position: fromPickedPosition(outcome.position), nextSessionId: newPlacementId() }),
  });
  if (begun === null) {
    const busy = getActivePlacementSessionId() !== null;
    dispatch({ type: 'pickingEnded', sessionId: effect.sessionId, reason: busy ? 'rejected' : 'forbidden', rejectReason: busy ? 'busy' : null, position: null, nextSessionId: newPlacementId() });
  }
}

/** Notice when the point chosen with "Open in Visualization" could not be saved. */
function positionNotSavedKey(reason: WorkstationReason | undefined): string {
  switch (reason) {
    case 'NotFound':
      return 'WORKSTATION_NOT_AVAILABLE';
    case 'Forbidden':
      return 'WORKSTATION_REASON_Forbidden';
    default:
      return 'WORKSTATION_POSITION_NOT_SAVED';
  }
}

/**
 * Settings "Open in Visualization" (no form): saves the picked point as the position of the workstation. The other
 * fields and the version come from the backend right before the save (as the error code window does), so nothing
 * saved in between is overwritten; CurrentUserId is left out (the backend keeps it). Success shows itself: the store
 * takes the saved workstation and its marker moves.
 */
async function saveWorkstationPosition(workstationId: string, position: WorkstationPosition) {
  try {
    const current = await sendWorkstationRequest<IFuncResponseGetWorkstation>({ ID: WORKSTATION_MESSAGE_ID, funcGetWorkstation: '' }, workstationId);
    if (current.Successful !== true || current.Workstation === undefined) {
      failedResponse(WORKSTATION_MARKER_LAYER_LABEL, positionNotSavedKey(current.Reason));
      return;
    }
    const detail = current.Workstation;
    const response = await sendWorkstationRequest<IFuncResponseUpdateWorkstation>(
      {
        ID: WORKSTATION_MESSAGE_ID,
        funcUpdateWorkstation: '',
        WorkstationId: workstationId,
        ExpectedVersion: detail.Version,
        Name: detail.Name ?? '',
        Active: detail.Active,
        Position: { ...position },
        Description: detail.Description ?? '',
        ErrorCodeIds: [...detail.ErrorCodeIds],
        // the stored location goes back unchanged (also an id that left the GroupManager catalog)
        LocationId: detail.LocationId ?? null,
      },
      newWorkstationToken(),
    );
    if (response.Successful === true) {
      if (response.Workstation !== undefined) {
        store.commit(`${WORKSTATION_STORE_KEY}/upsertWorkstation`, response.Workstation);
      }
      getEventBus().emit(WORKSTATION_HOST_EVENTS.EVENT_SHOW_TOAST, { variant: 'success', title: 'WORKSTATION_POSITION_SAVED' });
      return;
    }
    failedResponse(WORKSTATION_MARKER_LAYER_LABEL, positionNotSavedKey(response.Reason));
  } catch (error) {
    console.error(`${LOG_PREFIX} saving the position failed`, error);
    failedResponse(WORKSTATION_MARKER_LAYER_LABEL, positionNotSavedKey(undefined));
  }
}

/**
 * Settings "Open in Visualization": the picked, not yet saved point is drawn like the one of an open form (pending marker
 * instead of the stored one). It stays until the save is done; a newer point (next step already running) is kept.
 */
const unsavedOwner = {};
let unsavedRevision = 0;

function showUnsavedPosition(workstationId: string, position: WorkstationPosition | null) {
  unsavedRevision += 1;
  setPendingMarker(position === null ? null : { workstationId, position, label: '' }, unsavedOwner);
}

async function savePickedPosition(workstationId: string, position: WorkstationPosition) {
  const revision = unsavedRevision;
  await saveWorkstationPosition(workstationId, position);
  if (revision === unsavedRevision) {
    showUnsavedPosition(workstationId, null);
  }
}

/** The open form on the map listens for the points clicked on the map. */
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
    case 'changeMode':
      emitChangeMode(effect.mode);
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
      // the position the Settings window loaded comes first: the store may not hold the snapshot (yet)
      const workstations = (store.getters[`${WORKSTATION_STORE_KEY}/getWorkstations`] as WorkstationSummary[] | undefined) ?? [];
      const position = effect.position ?? workstations.find((ws) => ws.Id === effect.workstationId)?.Position ?? null;
      if (position !== null) {
        requestMapFocus(position);
      }
      break;
    }
    case 'savePosition':
      void savePickedPosition(effect.workstationId, effect.position);
      break;
    case 'unsavedPosition':
      showUnsavedPosition(effect.workstationId, effect.position);
      break;
    case 'notify':
      failedResponse(WORKSTATION_MARKER_LAYER_LABEL, effect.key);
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
 * Settings "Open in Visualization": closes the window, switches to the Visualization page and, when another mode
 * is shown, goes back to Standard as soon as the map is active (`CHANGE_MODE`, once). `startAdd` (Settings
 * "Create"): then starts the placement step of a new workstation right away. `moveWorkstationId` (window of an
 * existing workstation): then brings its position into view and starts its placement step, without a form;
 * each click moves its marker, "Save" in the banner saves it, Escape keeps the old position. `position`: its stored
 * position as the window loaded it (brought into view; without it the one in the store is used).
 */
export function openWorkstationModeOnMap(options: { startAdd?: boolean; moveWorkstationId?: string; position?: WorkstationPosition | null } = {}) {
  const moveWorkstationId = options.moveWorkstationId !== undefined && options.moveWorkstationId !== '' ? options.moveWorkstationId : undefined;
  dispatch({
    type: 'enterModeRequested',
    addSessionId: options.startAdd === true ? newPlacementId() : undefined,
    moveWorkstationId,
    moveSessionId: moveWorkstationId !== undefined ? newPlacementId() : undefined,
    movePosition: moveWorkstationId !== undefined ? (options.position ?? null) : undefined,
  });
  closeWorkstationWindows();
  switchToVisualizationPage();
}

/* ---------------- start-up ---------------- */

/**
 * Starts the mode controller once (from `registerWorkstations`, i.e. only with `Workstation.Enabled`).
 */
export function startWorkstationModeController() {
  if (started) {
    return;
  }
  started = true;
  state = initialWorkstationModeState(readPermissions(), isDataAvailable());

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
