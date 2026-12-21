import { WORKSTATION_MAP_VIEW_MODE, WORKSTATION_NEW_SUBJECT_KEY } from '../constants';
import type { MapContext, PlacementClientEndReason, PlacementEntry, PlacementRejectReason, WorkstationPosition } from '../types';

/**
 * Pure state of the workstations on the map, provider side (07 §8 `WorkstationModeState`, 05 ADR-014, ADR-015,
 * RV-09 style). No store, no eventbus, no shell: `reduceWorkstationMode` takes the state and one event and returns
 * the new state plus the effects the controller carries out.
 *
 * Since 2026-12-11 there is no own view mode "Workstation": the workstations are shown in Standard
 * (`WORKSTATION_MAP_VIEW_MODE`), the map has no "Add workstation" button and markers cannot be clicked. Creating
 * and changing a workstation start in Settings > Workstations; the flows themselves are unchanged:
 * - Settings "Create" ⇒ map page in Standard ⇒ placement step ⇒ form with the picked point.
 * - Settings "Open in Visualization" of a workstation ⇒ map page in Standard ⇒ its position in view and a placement
 *   step for it right away, no form: each click moves its marker (not saved yet), "Save" in the banner saves it; Escape keeps the old position.
 * - Standard shown (`inMode`): markers on, catalog request. Left (other mode, map page left): cancel the placement
 *   step, close the form, markers off.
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
  /** Step from Settings "Open in Visualization": the point picked so far, not saved yet (drawn as the pending marker). */
  unsavedPosition: WorkstationPosition | null;
}

export interface WorkstationModeState {
  ctx: MapContext | null;
  /** The map shows Standard on LocationOverview (active). */
  inMode: boolean;
  picking: ModePicking | null;
  /** A form opened on the map is open (tracked by `callbackOnClose`). */
  formOpen: boolean;
  permissions: ModePermissions;
  /** Snapshot not 'unavailable'/'forbidden'. */
  dataAvailable: boolean;
  /** Id of the last form opened on the map; a `callbackOnClose` of an older one is ignored. */
  formId: number;
  /** R-W4 fallback: the map page was left with a form open ⇒ close the right windows again when it comes back. */
  closeOnReturn: boolean;
  /** Settings asked to open the map: `CHANGE_MODE` to Standard once LocationOverview is active (when another mode is shown). */
  enterModeOnActive: boolean;
  /**
   * Settings "Create": start the placement step of a new workstation as soon as the map shows Standard (`sessionId`
   * of that step). `changeSent`: `CHANGE_MODE` was sent for it; dropped when the map page is left or another mode is shown.
   */
  addOnEnter: { sessionId: string; changeSent: boolean } | null;
  /**
   * Settings "Open in Visualization" of an existing workstation: bring it into view and start its placement step
   * (`sessionId`) as soon as the map shows Standard. `position`: the stored one as the window loaded it (null = take
   * it from the store). Same life cycle as `addOnEnter`.
   */
  moveOnEnter: { workstationId: string; sessionId: string; position: WorkstationPosition | null; changeSent: boolean } | null;
}

export type WorkstationModeEvent =
  | { type: 'mapContext'; ctx: MapContext }
  | { type: 'permissions'; permissions: ModePermissions }
  | { type: 'dataAvailability'; available: boolean }
  /** "Change position" in the open form of an existing workstation; `sessionId`: for the placement step. */
  | { type: 'changePositionClicked'; workstationId: string; sessionId: string }
  /** `nextSessionId`: fresh id for a step that may start right after this one (reposition of a new workstation). */
  | { type: 'pickingEnded'; sessionId: string; reason: PlacementClientEndReason; rejectReason: PlacementRejectReason | null; position: WorkstationPosition | null; nextSessionId: string }
  | { type: 'formClosed'; formId: number }
  /**
   * Settings: "Open in Visualization" / "Create" (the page switch itself is done by the controller). `addSessionId`: also start
   * the placement step of a new workstation; `moveWorkstationId` + `moveSessionId`: also bring that workstation into view
   * and start its placement step (saved with "Save" in the banner); `movePosition`: its stored position as the window has it.
   */
  | { type: 'enterModeRequested'; addSessionId?: string; moveWorkstationId?: string; moveSessionId?: string; movePosition?: WorkstationPosition | null }
  /** Push `Deleted` (BR-31 (c), AC-95 (ii)). */
  | { type: 'subjectDeleted'; workstationId: string };

export type WorkstationModeEffect =
  | { type: 'changeMode'; mode: string }
  | { type: 'markerMode'; inMode: boolean }
  | { type: 'closeWindows' }
  | { type: 'requestCatalog' }
  | { type: 'openForm'; formId: number; workstationId: string; position: WorkstationPosition | null }
  /** `canSave` set: the banner has a "Save" button, enabled when true. `positionPicked`: an existing workstation has a picked, unsaved point (banner text). */
  | { type: 'startPicking'; sessionId: string; entry: PlacementEntry; subject: { id: string | null; label: string }; requires: 'create' | 'edit'; canSave?: boolean; positionPicked: boolean }
  | { type: 'cancelPicking'; sessionId: string }
  /** The open form of a new workstation takes this point (not saved yet). */
  | { type: 'repositionForm'; formId: number; position: WorkstationPosition }
  /** Bring the stored position of this workstation into view (`position`, or the one in the store when null; nothing when it has none). */
  | { type: 'focusWorkstation'; workstationId: string; position: WorkstationPosition | null }
  /** Show this not yet saved point instead of the stored marker of the workstation (null: the stored one again). */
  | { type: 'unsavedPosition'; workstationId: string; position: WorkstationPosition | null }
  /** Save this point as the position of the workstation (placement step from Settings, no form). */
  | { type: 'savePosition'; workstationId: string; position: WorkstationPosition }
  /** Translation key of a short notice to the user. */
  | { type: 'notify'; key: string };

export interface WorkstationModeResult {
  state: WorkstationModeState;
  effects: WorkstationModeEffect[];
}

export function initialWorkstationModeState(permissions: ModePermissions = { read: false, create: false, edit: false }, dataAvailable = true): WorkstationModeState {
  return {
    ctx: null,
    inMode: false,
    picking: null,
    formOpen: false,
    permissions,
    dataAvailable,
    formId: 0,
    closeOnReturn: false,
    enterModeOnActive: false,
    addOnEnter: null,
    moveOnEnter: null,
  };
}

/** Map context ⇒ "the user sees Standard on LocationOverview" (07 §5.1 "Quy tắc P"). */
export function isInWorkstationMode(ctx: MapContext | null): boolean {
  return ctx !== null && ctx.active === true && ctx.statusMode === WORKSTATION_MAP_VIEW_MODE;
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
      // confirmed, cancelled (EX-38), save, cancelledByProvider, modeLeft, left, unmounted, connectionLost (A-52): no notice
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

/** Requests from Settings, after every change. */
function settle(state: WorkstationModeState, effects: WorkstationModeEffect[]): WorkstationModeState {
  let next = state;
  const ctx = next.ctx;
  if (next.enterModeOnActive && ctx !== null && ctx.active) {
    // Settings opened the map: once, as soon as the map page is shown; another mode ⇒ back to Standard (the shell
    // checks the permission too).
    next = { ...next, enterModeOnActive: false };
    if (ctx.statusMode !== WORKSTATION_MAP_VIEW_MODE) {
      if (next.permissions.read && ctx.canChangeViewMode === true) {
        effects.push({ type: 'changeMode', mode: WORKSTATION_MAP_VIEW_MODE });
        if (next.addOnEnter !== null) {
          next = { ...next, addOnEnter: { ...next.addOnEnter, changeSent: true } };
        }
        if (next.moveOnEnter !== null) {
          next = { ...next, moveOnEnter: { ...next.moveOnEnter, changeSent: true } };
        }
      } else {
        next = { ...next, addOnEnter: null, moveOnEnter: null };
      }
    }
  }
  if (next.addOnEnter !== null && !next.enterModeOnActive && next.inMode) {
    // Settings "Create": the map now shows Standard ⇒ placement step of the new workstation (once).
    const sessionId = next.addOnEnter.sessionId;
    next = startAdd({ ...next, addOnEnter: null }, effects, sessionId);
  }
  if (next.moveOnEnter !== null && !next.enterModeOnActive && next.inMode) {
    // Settings "Open in Visualization" of a workstation: the map now shows Standard ⇒ its position in view, then its
    // placement step (once; no form). Focus first: Visualization ignores MAP_FOCUS while a placement step runs.
    const { workstationId, sessionId, position } = next.moveOnEnter;
    next = { ...next, moveOnEnter: null };
    if (next.picking === null && next.permissions.read) {
      next = closeEverything(next, effects);
      effects.push({ type: 'focusWorkstation', workstationId, position });
      next = startMove(next, effects, sessionId, workstationId);
    }
  }
  return next;
}

function onMapContext(state: WorkstationModeState, ctx: MapContext, effects: WorkstationModeEffect[]): WorkstationModeState {
  const wasInMode = state.inMode;
  const inMode = isInWorkstationMode(ctx);
  let next: WorkstationModeState = { ...state, ctx, inMode };

  if (next.addOnEnter !== null && next.addOnEnter.changeSent && (!ctx.active || (!inMode && ctx.statusMode !== state.ctx?.statusMode))) {
    // Settings "Create" waited for Standard, but the map page was left or another mode is shown.
    next = { ...next, addOnEnter: null };
  }
  if (next.moveOnEnter !== null && next.moveOnEnter.changeSent && (!ctx.active || (!inMode && ctx.statusMode !== state.ctx?.statusMode))) {
    // Same for the placement step of a workstation asked for from Settings.
    next = { ...next, moveOnEnter: null };
  }

  if (ctx.active && next.closeOnReturn) {
    next = { ...next, closeOnReturn: false };
    effects.push({ type: 'closeWindows' });
  }

  if (inMode && !wasInMode) {
    // Markers now, hall catalog (ADR-016). Windows stay open: Standard behaves as before.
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

/** Placement step for a new workstation (Standard shown, no step running, Create, data available). */
function startAdd(state: WorkstationModeState, effects: WorkstationModeEffect[], sessionId: string): WorkstationModeState {
  if (!state.inMode || state.picking !== null || !state.permissions.read || !state.permissions.create || !state.dataAvailable) {
    return state;
  }
  const next = closeEverything(state, effects);
  effects.push({ type: 'startPicking', sessionId, entry: 'add', subject: { id: null, label: WORKSTATION_NEW_SUBJECT_KEY }, requires: 'create', positionPicked: false });
  return { ...next, picking: { sessionId, entry: 'add', workstationId: null, repositionFormId: null, unsavedPosition: null } };
}

/**
 * Placement step of an existing workstation without a form (Settings "Open in Visualization", Edit). As with a new
 * workstation each click ends the step with a point and the next step starts (`unsavedPosition`: the point so far);
 * "Save" in the banner saves it (`savePosition`), Escape drops it. The controller fills in the banner label.
 */
function startMove(state: WorkstationModeState, effects: WorkstationModeEffect[], sessionId: string, workstationId: string, unsavedPosition: WorkstationPosition | null = null): WorkstationModeState {
  if (!state.inMode || state.picking !== null || !state.permissions.read || !state.permissions.edit || !state.dataAvailable) {
    return state;
  }
  effects.push({ type: 'startPicking', sessionId, entry: 'move', subject: { id: workstationId, label: '' }, requires: 'edit', canSave: unsavedPosition !== null, positionPicked: unsavedPosition !== null });
  return { ...state, picking: { sessionId, entry: 'move', workstationId, repositionFormId: null, unsavedPosition } };
}

/**
 * Placement step bound to the open form (state.formId) of a new workstation (`workstationId` null, Create) or of
 * an existing one (Edit): each point moves the form's point; nothing is saved before the form's Save. For an
 * existing workstation the controller fills in the banner label and the current position.
 */
function startReposition(state: WorkstationModeState, effects: WorkstationModeEffect[], sessionId: string, workstationId: string | null, positionPicked = false): WorkstationModeState {
  const isNew = workstationId === null;
  if (!state.permissions.read || !(isNew ? state.permissions.create : state.permissions.edit) || (!isNew && !state.dataAvailable)) {
    return state;
  }
  const entry: PlacementEntry = isNew ? 'add' : 'move';
  effects.push({ type: 'startPicking', sessionId, entry, subject: { id: workstationId, label: isNew ? WORKSTATION_NEW_SUBJECT_KEY : '' }, requires: isNew ? 'create' : 'edit', positionPicked: !isNew && positionPicked });
  return { ...state, picking: { sessionId, entry, workstationId, repositionFormId: state.formId, unsavedPosition: null } };
}

function onPickingEnded(state: WorkstationModeState, event: Extract<WorkstationModeEvent, { type: 'pickingEnded' }>, effects: WorkstationModeEffect[]): WorkstationModeState {
  const picking = state.picking;
  if (picking === null || picking.sessionId !== event.sessionId) {
    return state; // an old session, or one already ended by leaving Standard / deletion
  }
  let next: WorkstationModeState = { ...state, picking: null };
  const confirmed = event.reason === 'confirmed' && event.position !== null;

  if (picking.repositionFormId !== null) {
    // Form open (new or existing workstation): the point goes into it and clicking goes on; Escape / an error stops it.
    if (confirmed && next.inMode && next.formOpen && next.formId === picking.repositionFormId) {
      effects.push({ type: 'repositionForm', formId: picking.repositionFormId, position: event.position as WorkstationPosition });
      next = startReposition(next, effects, event.nextSessionId, picking.workstationId, true);
    }
  } else if (picking.workstationId !== null) {
    // Existing workstation from Settings "Open in Visualization" (no form): a click moves the point and clicking goes on; "Save" saves it.
    if (confirmed) {
      next = startMove(next, effects, event.nextSessionId, picking.workstationId, event.position);
    } else if (event.reason === 'save' && picking.unsavedPosition !== null) {
      effects.push({ type: 'savePosition', workstationId: picking.workstationId, position: picking.unsavedPosition });
    }
  } else if (confirmed && next.inMode) {
    // New workstation: form with the picked position (not saved yet).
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

    case 'changePositionClicked':
      if (!state.inMode || !state.formOpen || state.picking !== null) {
        break;
      }
      next = startReposition(state, effects, event.sessionId, event.workstationId);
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
        moveOnEnter:
          event.moveWorkstationId !== undefined && event.moveWorkstationId !== '' && event.moveSessionId !== undefined
            ? { workstationId: event.moveWorkstationId, sessionId: event.moveSessionId, position: event.movePosition ? { ...event.movePosition } : null, changeSent: false }
            : null,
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

  const before = state.picking;
  const after = next.picking;
  if (after !== null && after.workstationId !== null && after.unsavedPosition !== null && after.unsavedPosition !== before?.unsavedPosition) {
    effects.push({ type: 'unsavedPosition', workstationId: after.workstationId, position: after.unsavedPosition });
  } else if (before !== null && before.workstationId !== null && before.unsavedPosition !== null && (after === null || after.unsavedPosition === null) && !effects.some((effect) => effect.type === 'savePosition')) {
    // dropped in whatever way (Escape, Standard left, deleted, ...); after "Save" the controller clears it when the save is done
    effects.push({ type: 'unsavedPosition', workstationId: before.workstationId, position: null });
  }
  return { state: next, effects };
}
