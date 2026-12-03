import { WORKSTATION_DEFAULT_VIEW_MODE, WORKSTATION_NEW_SUBJECT_KEY, WORKSTATION_VIEW_MODE } from '../constants';
import type { MapContext, PlacementClientEndReason, PlacementEntry, PlacementRejectReason, WorkstationPosition } from '../types';

/**
 * Pure state of the Workstation mode on the provider side (07 §8 `WorkstationModeState`, 05 ADR-012, ADR-014,
 * ADR-015, RV-09 style). No store, no eventbus, no shell: `reduceWorkstationMode` takes the state and one
 * event and returns the new state plus the effects the controller carries out.
 *
 * - Registration (ADR-012 (2)): once per page load, when Read-Workstations ∧ `MAP_CONTEXT.canChangeViewMode`
 *   (the feature switch is checked before: without `Workstation.Enabled` nothing of this runs). Right after it,
 *   the mode of the URL at plugin start is applied once with `CHANGE_MODE` (ADR-012 (6)).
 * - Conditions lost while in the mode ⇒ back to Standard with `CHANGE_MODE('DEFAULT')` (ADR-012 (7)).
 * - Entering the mode: close the right windows (object window left from Standard), markers on, catalog request.
 *   Leaving: cancel the placement step, close the form, markers off.
 * - Marker click ⇒ form; "Add workstation" ⇒ placement step ⇒ form; an open
 *   form is replaced without asking (OQ-W8). At most one form (05 F11: the controller closes before opening).
 * - The point of an existing workstation moves only after "Change position" of its form: then a click on the map
 *   moves it, until the form closes or the user cancels the step.
 * - The action button follows Read + Create, is removed during the placement step (BR-28) and while
 *   the data is unavailable (NFR-06).
 */

export interface ModePermissions {
  read: boolean;
  create: boolean;
  edit: boolean;
}

export interface ModePicking {
  sessionId: string;
  entry: PlacementEntry;
  /** null = new workstation. */
  workstationId: string | null;
  /**
   * Set while the form of a new workstation is open (`formId`): every click on the map moves its point; the step
   * starts again after each point and ends when that form closes. null = an ordinary step (opens a form at the end).
   */
  repositionFormId: number | null;
}

export interface ActionButtonFlags {
  add: boolean;
}

export interface WorkstationModeState {
  ctx: MapContext | null;
  registered: boolean;
  inMode: boolean;
  picking: ModePicking | null;
  /** A form opened by the mode is open (tracked by `callbackOnClose`). */
  formOpen: boolean;
  initialRouteViewMode: string | null;
  routeReapplied: boolean;
  /* Additions to 07 §8 (internal). */
  permissions: ModePermissions;
  /** Snapshot not 'unavailable'/'forbidden'. */
  dataAvailable: boolean;
  /** Id of the last form opened by the mode; a `callbackOnClose` of an older one is ignored. */
  formId: number;
  /** R-W4 fallback: the map page was left with a form open ⇒ close the right windows again when it comes back. */
  closeOnReturn: boolean;
  /** `CHANGE_MODE('DEFAULT')` was sent for the current stay in the mode. */
  defaultRequested: boolean;
  /** Action buttons last applied to the registered view mode. */
  buttons: ActionButtonFlags;
  /** Settings asked to open the map in the Workstation mode: `CHANGE_MODE` once LocationOverview is active. */
  enterModeOnActive: boolean;
  /**
   * Settings "Create": start "Add workstation" as soon as the map is in the Workstation mode (`sessionId` of that
   * step). `changeSent`: `CHANGE_MODE` was sent for it; dropped when the map page is left or another mode is shown.
   */
  addOnEnter: { sessionId: string; changeSent: boolean } | null;
  /**
   * Settings "Open in Visualization" of an existing workstation: open its form (as a marker click) as soon as the map
   * is in the Workstation mode. Same life cycle as `addOnEnter`.
   */
  editOnEnter: { workstationId: string; changeSent: boolean } | null;
}

export type WorkstationModeEvent =
  | { type: 'mapContext'; ctx: MapContext }
  | { type: 'permissions'; permissions: ModePermissions }
  | { type: 'dataAvailability'; available: boolean }
  | { type: 'markerClicked'; workstationId: string }
  /** "Change position" in the open form of an existing workstation; `sessionId`: for the placement step. */
  | { type: 'changePositionClicked'; workstationId: string; sessionId: string }
  | { type: 'addClicked'; sessionId: string }
  /** `nextSessionId`: fresh id for a step that may start right after this one (reposition of a new workstation). */
  | { type: 'pickingEnded'; sessionId: string; reason: PlacementClientEndReason; rejectReason: PlacementRejectReason | null; position: WorkstationPosition | null; nextSessionId: string }
  | { type: 'formClosed'; formId: number }
  /**
   * Settings: "Open in Visualization" / "Create" (the page switch itself is done by the controller). `addSessionId`: also start
   * "Add workstation"; `editWorkstationId`: also open the form of that workstation.
   */
  | { type: 'enterModeRequested'; addSessionId?: string; editWorkstationId?: string }
  /** Push `Deleted` (BR-31 (c), AC-95 (ii)). */
  | { type: 'subjectDeleted'; workstationId: string };

export type WorkstationModeEffect =
  | { type: 'register' }
  | { type: 'changeMode'; mode: string }
  | { type: 'syncActionButtons'; buttons: ActionButtonFlags }
  | { type: 'markerMode'; inMode: boolean }
  | { type: 'closeWindows' }
  | { type: 'requestCatalog' }
  | { type: 'openForm'; formId: number; workstationId: string; position: WorkstationPosition | null }
  | { type: 'startPicking'; sessionId: string; entry: PlacementEntry; subject: { id: string | null; label: string }; requires: 'create' | 'edit' }
  | { type: 'cancelPicking'; sessionId: string }
  /** The open form of a new workstation takes this point (not saved yet). */
  | { type: 'repositionForm'; formId: number; position: WorkstationPosition }
  /** Bring the stored position of this workstation into view (nothing when it has none). */
  | { type: 'focusWorkstation'; workstationId: string }
  /** Translation key of a short notice to the user. */
  | { type: 'notify'; key: string };

export interface WorkstationModeResult {
  state: WorkstationModeState;
  effects: WorkstationModeEffect[];
}

export function initialWorkstationModeState(initialRouteViewMode: string | null, permissions: ModePermissions = { read: false, create: false, edit: false }, dataAvailable = true): WorkstationModeState {
  return {
    ctx: null,
    registered: false,
    inMode: false,
    picking: null,
    formOpen: false,
    initialRouteViewMode,
    routeReapplied: false,
    permissions,
    dataAvailable,
    formId: 0,
    closeOnReturn: false,
    defaultRequested: false,
    buttons: { add: false },
    enterModeOnActive: false,
    addOnEnter: null,
    editOnEnter: null,
  };
}

/** Map context ⇒ "the user sees the Workstation mode on LocationOverview" (07 §5.1 "Quy tắc P"). */
export function isInWorkstationMode(ctx: MapContext | null): boolean {
  return ctx !== null && ctx.active === true && ctx.statusMode === WORKSTATION_VIEW_MODE;
}

/** Action buttons for the state (07 §5.6 table). */
export function computeActionButtons(state: Pick<WorkstationModeState, 'registered' | 'permissions' | 'picking' | 'dataAvailable'>): ActionButtonFlags {
  const base = state.registered && state.permissions.read && state.picking === null && state.dataAvailable;
  return { add: base && state.permissions.create };
}

/** Notice after a placement step that did not end with a point (null: nothing to say). */
export function placementNoticeKey(reason: PlacementClientEndReason, rejectReason: PlacementRejectReason | null): string | null {
  switch (reason) {
    case 'rejected':
      switch (rejectReason) {
        case 'busy':
          return 'WORKSTATION_PLACEMENT_REJECTED_BUSY';
        case 'noDrawing':
          return 'WORKSTATION_PLACEMENT_NO_DRAWING';
        case 'notActive':
          return 'WORKSTATION_PLACEMENT_MAP_NOT_READY';
        default:
          return 'WORKSTATION_PLACEMENT_FAILED';
      }
    case 'startTimeout':
      return 'WORKSTATION_PLACEMENT_MAP_NOT_READY';
    case 'forbidden':
      return 'WORKSTATION_REASON_Forbidden';
    case 'error':
      return 'WORKSTATION_PLACEMENT_FAILED';
    default:
      // confirmed, cancelled (EX-38), cancelledByProvider, modeLeft, left, unmounted, connectionLost (A-52): no notice
      return null;
  }
}

function closeEverything(state: WorkstationModeState, effects: WorkstationModeEffect[]): WorkstationModeState {
  // Always close: there is at most one form, and a window opened by something else would stack under it (05 F11).
  effects.push({ type: 'closeWindows' }); // OQ-W8: a replaced form loses its unsaved changes
  return { ...state, formOpen: false };
}

function openForm(state: WorkstationModeState, effects: WorkstationModeEffect[], workstationId: string, position: WorkstationPosition | null): WorkstationModeState {
  const formId = state.formId + 1;
  effects.push({ type: 'openForm', formId, workstationId, position });
  return { ...state, formId, formOpen: true };
}

/** Registration, URL mode, lost conditions and action buttons, after every change. */
function settle(state: WorkstationModeState, effects: WorkstationModeEffect[]): WorkstationModeState {
  let next = state;
  const ctx = next.ctx;
  if (!next.registered && next.permissions.read && ctx !== null && ctx.canChangeViewMode === true) {
    effects.push({ type: 'register' });
    next = { ...next, registered: true };
    if (!next.routeReapplied) {
      next = { ...next, routeReapplied: true };
      if (next.initialRouteViewMode === WORKSTATION_VIEW_MODE && ctx.statusMode !== WORKSTATION_VIEW_MODE) {
        effects.push({ type: 'changeMode', mode: WORKSTATION_VIEW_MODE });
      }
    }
  }
  if (next.enterModeOnActive && next.registered && ctx !== null && ctx.active) {
    // Settings "Open in Visualization": once, as soon as the map page is shown (the shell checks the permission too).
    next = { ...next, enterModeOnActive: false };
    if (ctx.statusMode !== WORKSTATION_VIEW_MODE && next.permissions.read && ctx.canChangeViewMode === true) {
      effects.push({ type: 'changeMode', mode: WORKSTATION_VIEW_MODE });
      if (next.addOnEnter !== null) {
        next = { ...next, addOnEnter: { ...next.addOnEnter, changeSent: true } };
      }
      if (next.editOnEnter !== null) {
        next = { ...next, editOnEnter: { ...next.editOnEnter, changeSent: true } };
      }
    } else if (ctx.statusMode !== WORKSTATION_VIEW_MODE) {
      next = { ...next, addOnEnter: null, editOnEnter: null };
    }
  }
  if (next.addOnEnter !== null && !next.enterModeOnActive && next.inMode) {
    // Settings "Create": the map now shows the Workstation mode ⇒ "Add workstation" (once).
    const sessionId = next.addOnEnter.sessionId;
    next = startAdd({ ...next, addOnEnter: null }, effects, sessionId);
  }
  if (next.editOnEnter !== null && !next.enterModeOnActive && next.inMode) {
    // Settings "Open in Visualization" of a workstation: the map now shows the Workstation mode ⇒ its form and its
    // position in view (once; the page switch keeps the pan/zoom of the map).
    const workstationId = next.editOnEnter.workstationId;
    next = { ...next, editOnEnter: null };
    if (next.picking === null && next.permissions.read) {
      next = openForm(closeEverything(next, effects), effects, workstationId, null);
      effects.push({ type: 'focusWorkstation', workstationId });
    }
  }
  if (ctx === null || ctx.statusMode !== WORKSTATION_VIEW_MODE) {
    if (next.defaultRequested) {
      next = { ...next, defaultRequested: false };
    }
  } else if (next.registered && !next.defaultRequested && (!next.permissions.read || ctx.canChangeViewMode === false)) {
    effects.push({ type: 'changeMode', mode: WORKSTATION_DEFAULT_VIEW_MODE });
    next = { ...next, defaultRequested: true };
  }
  const buttons = computeActionButtons(next);
  if (next.registered && buttons.add !== next.buttons.add) {
    effects.push({ type: 'syncActionButtons', buttons });
    next = { ...next, buttons };
  }
  return next;
}

function onMapContext(state: WorkstationModeState, ctx: MapContext, effects: WorkstationModeEffect[]): WorkstationModeState {
  const wasInMode = state.inMode;
  const inMode = isInWorkstationMode(ctx);
  let next: WorkstationModeState = { ...state, ctx, inMode };

  if (next.addOnEnter !== null && next.addOnEnter.changeSent && (!ctx.active || (!inMode && ctx.statusMode !== state.ctx?.statusMode))) {
    // Settings "Create" waited for the mode, but the map page was left or another mode is shown.
    next = { ...next, addOnEnter: null };
  }
  if (next.editOnEnter !== null && next.editOnEnter.changeSent && (!ctx.active || (!inMode && ctx.statusMode !== state.ctx?.statusMode))) {
    // Same for the form of a workstation asked for from Settings.
    next = { ...next, editOnEnter: null };
  }

  if (ctx.active && next.closeOnReturn) {
    next = { ...next, closeOnReturn: false };
    if (inMode === wasInMode) {
      effects.push({ type: 'closeWindows' }); // entering the mode closes them below anyway
    }
  }

  if (inMode && !wasInMode) {
    // Object window left from Standard (precedent D-26), markers now, hall catalog (ADR-016).
    effects.push({ type: 'closeWindows' });
    effects.push({ type: 'markerMode', inMode: true });
    effects.push({ type: 'requestCatalog' });
  } else if (!inMode && wasInMode) {
    if (next.picking !== null) {
      // V ends the step itself (modeLeft/left); the CANCEL only covers a V that does not. Its ENDED is then ignored.
      effects.push({ type: 'cancelPicking', sessionId: next.picking.sessionId });
      next = { ...next, picking: null };
    }
    if (next.formOpen) {
      effects.push({ type: 'closeWindows' });
      next = { ...next, formOpen: false, closeOnReturn: !ctx.active };
    }
    effects.push({ type: 'markerMode', inMode: false });
  }
  return next;
}

/** "Add workstation": placement step for a new workstation (in the mode, no step running, Create, data available). */
function startAdd(state: WorkstationModeState, effects: WorkstationModeEffect[], sessionId: string): WorkstationModeState {
  if (!state.inMode || state.picking !== null || !state.permissions.read || !state.permissions.create || !state.dataAvailable) {
    return state;
  }
  const next = closeEverything(state, effects);
  effects.push({ type: 'startPicking', sessionId, entry: 'add', subject: { id: null, label: WORKSTATION_NEW_SUBJECT_KEY }, requires: 'create' });
  return { ...next, picking: { sessionId, entry: 'add', workstationId: null, repositionFormId: null } };
}

/**
 * Placement step bound to the open form (state.formId) of a new workstation (`workstationId` null, Create) or of
 * an existing one (Edit): each point moves the form's point; nothing is saved before the form's Save. For an
 * existing workstation the controller fills in the banner label and the current position.
 */
function startReposition(state: WorkstationModeState, effects: WorkstationModeEffect[], sessionId: string, workstationId: string | null): WorkstationModeState {
  const isNew = workstationId === null;
  if (!state.permissions.read || !(isNew ? state.permissions.create : state.permissions.edit) || (!isNew && !state.dataAvailable)) {
    return state;
  }
  const entry: PlacementEntry = isNew ? 'add' : 'move';
  effects.push({ type: 'startPicking', sessionId, entry, subject: { id: workstationId, label: isNew ? WORKSTATION_NEW_SUBJECT_KEY : '' }, requires: isNew ? 'create' : 'edit' });
  return { ...state, picking: { sessionId, entry, workstationId, repositionFormId: state.formId } };
}

function onPickingEnded(state: WorkstationModeState, event: Extract<WorkstationModeEvent, { type: 'pickingEnded' }>, effects: WorkstationModeEffect[]): WorkstationModeState {
  const picking = state.picking;
  if (picking === null || picking.sessionId !== event.sessionId) {
    return state; // an old session, or one already ended by leaving the mode / deletion
  }
  let next: WorkstationModeState = { ...state, picking: null };
  const confirmed = event.reason === 'confirmed' && event.position !== null;

  if (picking.repositionFormId !== null) {
    // Form open (new or existing workstation): the point goes into it and clicking goes on; Escape / an error stops it.
    if (confirmed && next.inMode && next.formOpen && next.formId === picking.repositionFormId) {
      effects.push({ type: 'repositionForm', formId: picking.repositionFormId, position: event.position as WorkstationPosition });
      next = startReposition(next, effects, event.nextSessionId, picking.workstationId);
    }
  } else if (confirmed && next.inMode) {
    // "Add workstation": new form with the picked position (not saved yet).
    next = openForm(next, effects, '', event.position);
    // the user may click on the map again to move the point while the form is open
    next = startReposition(next, effects, event.nextSessionId, null);
  }

  const key = placementNoticeKey(event.reason, event.rejectReason);
  if (key !== null) {
    effects.push({ type: 'notify', key });
  }
  return next;
}

export function reduceWorkstationMode(state: WorkstationModeState, event: WorkstationModeEvent): WorkstationModeResult {
  const effects: WorkstationModeEffect[] = [];
  let next = state;

  switch (event.type) {
    case 'mapContext':
      next = onMapContext(state, event.ctx, effects);
      break;

    case 'permissions':
      next = { ...state, permissions: { ...event.permissions } };
      break;

    case 'dataAvailability':
      next = { ...state, dataAvailable: event.available };
      break;

    case 'markerClicked':
      if (!state.inMode || state.picking !== null || !state.permissions.read) {
        break; // in the step a click only takes a point (V does not send MARKER_CLICKED then)
      }
      next = closeEverything(state, effects);
      next = openForm(next, effects, event.workstationId, null);
      break;

    case 'changePositionClicked':
      if (!state.inMode || !state.formOpen || state.picking !== null) {
        break;
      }
      next = startReposition(state, effects, event.sessionId, event.workstationId);
      break;

    case 'addClicked':
      next = startAdd(state, effects, event.sessionId);
      break;

    case 'pickingEnded':
      next = onPickingEnded(state, event, effects);
      break;

    case 'formClosed':
      next = event.formId === state.formId && state.formOpen ? { ...state, formOpen: false } : state;
      if (next.picking !== null && next.picking.repositionFormId === event.formId) {
        // the form of the new workstation is gone (saved, closed, replaced): clicks no longer move its point
        effects.push({ type: 'cancelPicking', sessionId: next.picking.sessionId });
        next = { ...next, picking: null };
      }
      break;

    case 'enterModeRequested':
      if (!state.permissions.read) {
        break;
      }
      next = {
        ...state,
        enterModeOnActive: true,
        addOnEnter: event.addSessionId !== undefined && state.permissions.create ? { sessionId: event.addSessionId, changeSent: false } : null,
        editOnEnter: event.editWorkstationId !== undefined && event.editWorkstationId !== '' ? { workstationId: event.editWorkstationId, changeSent: false } : null,
      };
      break;

    case 'subjectDeleted': {
      const picking = state.picking;
      if (picking === null || picking.workstationId !== event.workstationId) {
        break;
      }
      effects.push({ type: 'cancelPicking', sessionId: picking.sessionId });
      effects.push({ type: 'notify', key: 'WORKSTATION_NOT_AVAILABLE' });
      next = { ...state, picking: null };
      break;
    }

    default:
      break;
  }

  next = settle(next, effects);
  return { state: next, effects };
}
