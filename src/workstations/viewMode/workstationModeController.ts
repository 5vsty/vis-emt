import { store } from '@fsdev/pluginapi';
import { getEventBus } from '@fsdev/eventbus/eventBus.js';
import { closeOverlay, failedResponse, showOverlay } from '@fsdev/overlay';
import { MAP_CONTEXT_EVENTS, WORKSTATION_ACTION_BUTTONS, WORKSTATION_PERMISSIONS, WORKSTATION_STORE_KEY, WORKSTATION_VIEW_MODE } from '../constants';
import { closeWorkstationWindows, emitChangeMode, openWorkstationWindow, requestHallCatalog, requestMapContext, switchToVisualizationPage } from '../hostEvents';
import { onMarkerClicked, setMarkerMode } from '../markerProvider';
import { beginPlacement, cancelPlacement, cloneForm, getActivePlacementSessionId, newPlacementId } from '../placement/placementClient';
import { fromPickedPosition, toPlacementCurrent } from '../position';
import { hasWorkstationPermission } from '../useWorkstationPermission';
import UnplacedWorkstationList from '../components/UnplacedWorkstationList.vue';
import { canRequestMove, initialWorkstationModeState, reduceWorkstationMode, type ModePermissions, type WorkstationModeEffect, type WorkstationModeEvent, type WorkstationModeState } from './workstationModeState';
import { applyActionButtons, buildActionButtons, buildWorkstationViewMode, readRouteViewMode, registerWorkstationViewMode, type WorkstationViewMode } from './workstationViewMode';
import type { IFuncWorkstationChanged } from '../messages';
import type { SnapshotState } from '../store';
import type { MapContext, PlacementCurrent, PlacementDraft, WorkstationDetail, WorkstationFormState, WorkstationPosition, WorkstationSummary } from '../types';

/**
 * Wires the Workstation mode (05 ADR-012, ADR-014, ADR-015) to the eventbus, the store and the shell: map
 * context (07 §5.3), view mode registration and action buttons (§5.6), marker clicks (§5.1), placement step
 * (§5.4), form = adaptive window (§5.7), "Not placed" overlay. The rules are in the pure `workstationModeState.ts`.
 * A failure here is logged and must not take EMT down.
 */

const LOG_PREFIX = '[Emt][Workstations][ViewMode]';

let started = false;
let state: WorkstationModeState = initialWorkstationModeState(null);
let registeredViewMode: WorkstationViewMode | undefined;
let processing = false;
const queue: WorkstationModeEvent[] = [];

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

/** Called by the "Not placed" list when the user picks a workstation. */
function chooseUnplaced(workstationId: string, label: string) {
  dispatch({ type: 'unplacedChosen', sessionId: newPlacementId(), workstationId, label });
}

/** Called by the "Not placed" list when it unmounts (overlay closed by button, Escape or `closeOverlay`). */
function unplacedClosed() {
  dispatch({ type: 'unplacedClosed' });
}

/** Existing workstation without a banner label (update on the map): "code · name" from the store. */
function resolveSubject(effect: Extract<WorkstationModeEffect, { type: 'startPicking' }>): { subject: { id: string | null; label: string }; current: PlacementCurrent | null } {
  if (effect.subject.id === null || effect.subject.label !== '') {
    return { subject: effect.subject, current: effect.current };
  }
  const workstations = (store.getters[`${WORKSTATION_STORE_KEY}/getWorkstations`] as WorkstationSummary[] | undefined) ?? [];
  const summary = workstations.find((ws) => ws.Id === effect.subject.id);
  if (summary === undefined) {
    return { subject: effect.subject, current: effect.current };
  }
  const name = summary.Name.trim();
  // No `current`: Visualization would bring its hall into view (zoom/pan) at every step start.
  return { subject: { id: effect.subject.id, label: name === '' ? summary.Code : `${summary.Code} · ${name}` }, current: effect.current };
}

function startPicking(effect: Extract<WorkstationModeEffect, { type: 'startPicking' }>) {
  const { subject, current } = resolveSubject(effect);
  const begun = beginPlacement({
    sessionId: effect.sessionId,
    entry: effect.entry,
    subject,
    current,
    requiredPermission: effect.requires === 'create' ? WORKSTATION_PERMISSIONS.PERMISSIONS.CREATE : WORKSTATION_PERMISSIONS.PERMISSIONS.EDIT,
    onEnded: (outcome) => dispatch({ type: 'pickingEnded', sessionId: outcome.sessionId, reason: outcome.reason, rejectReason: outcome.rejectReason, position: fromPickedPosition(outcome.position), nextSessionId: newPlacementId() }),
  });
  if (begun === null) {
    const busy = getActivePlacementSessionId() !== null;
    dispatch({ type: 'pickingEnded', sessionId: effect.sessionId, reason: busy ? 'rejected' : 'forbidden', rejectReason: busy ? 'busy' : null, position: null, nextSessionId: newPlacementId() });
  }
}

/** The open form of a new workstation listens for points clicked on the map while it is open. */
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
        draftId: effect.draftId ?? undefined,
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
    case 'openUnplaced':
      showOverlay({
        title: 'WORKSTATION_UNPLACED_TITLE',
        description: 'WORKSTATION_UNPLACED_DESCRIPTION',
        content: UnplacedWorkstationList,
        contentProps: { chooseHandler: chooseUnplaced, closedHandler: unplacedClosed },
      });
      break;
    case 'closeUnplaced':
      closeOverlay();
      break;
    case 'dropDraft':
      store.commit(`${WORKSTATION_STORE_KEY}/clearPlacementDraft`);
      break;
    case 'applyDraftPosition':
      store.commit(`${WORKSTATION_STORE_KEY}/setPlacementDraftPosition`, { draftId: effect.draftId, position: effect.position });
      break;
    case 'repositionForm':
      formPositionListener?.({ ...effect.position });
      break;
    case 'notify':
      failedResponse('WORKSTATION_VIEW_MODE', effect.key);
      break;
  }
}

/* ---------------- API for the form ---------------- */

export interface MoveRequestInput {
  /** '' = new workstation. */
  workstationId: string;
  form: WorkstationFormState;
  detail: WorkstationDetail | null;
  saveToken: string | null;
  saveSignature: string;
  dirty: boolean;
  /** Banner subject: "code · name", or the text for a new workstation. */
  subjectLabel: string;
}

/** True while the form in the mode can offer "Change position" (in the mode, no step running, permission). */
export function canChangePositionNow(isNew: boolean): boolean {
  return canRequestMove(state, isNew);
}

/**
 * "Change position" (ADR-015): the form content goes into the store as draft, the form closes, the placement
 * step starts; afterwards the form is opened again from the draft. Nothing is sent to the backend (RV-18).
 * Returns false when not possible now (another step running, not in the mode, permission).
 */
export function requestMovePosition(input: MoveRequestInput): boolean {
  if (!canRequestMove(state, input.workstationId === '')) {
    return false;
  }
  const sessionId = newPlacementId();
  const draft: PlacementDraft = {
    draftId: newPlacementId(),
    sessionId,
    workstationId: input.workstationId,
    form: cloneForm(input.form),
    detail: input.detail === null ? null : { ...input.detail, Position: input.detail.Position === null ? null : { ...input.detail.Position } },
    saveToken: input.saveToken,
    saveSignature: input.saveSignature,
    dirty: input.dirty,
  };
  store.commit(`${WORKSTATION_STORE_KEY}/setPlacementDraft`, draft);
  dispatch({ type: 'moveRequested', sessionId, draftId: draft.draftId, workstationId: input.workstationId, label: input.subjectLabel, current: toPlacementCurrent(input.form.Position) });
  return true;
}

/**
 * Settings "Open in Visualization": closes the window, switches to the Visualization page and enters the
 * Workstation mode as soon as the map is active (`CHANGE_MODE`, once). `startAdd` (Settings "Create"): then
 * starts "Add workstation" right away.
 */
export function openWorkstationModeOnMap(options: { startAdd?: boolean } = {}) {
  dispatch({ type: 'enterModeRequested', addSessionId: options.startAdd === true ? newPlacementId() : undefined });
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

  onMarkerClicked((workstationId) => dispatch({ type: 'markerClicked', workstationId, sessionId: newPlacementId() }));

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
