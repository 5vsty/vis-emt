import { store } from '@fsdev/pluginapi';
import { getEventBus } from '@fsdev/eventbus/eventBus.js';
import { v4 as uuidv4 } from 'uuid';
import { PLACEMENT_EVENTS, WORKSTATION_PERMISSIONS, WORKSTATION_PLACEMENT_CONFIRM_LABEL, WORKSTATION_PLACEMENT_PROVIDER_ID, WORKSTATION_STORE_KEY, WORKSTATION_VIEW_MODE, type WorkstationPermission } from '../constants';
import { getWorkstationConfig } from '../config';
import { hasWorkstationPermission } from '../useWorkstationPermission';
import { initialPlacementClientState, needsPlacementTimer, reducePlacementClient, type PlacementClientEffect, type PlacementClientEvent, type PlacementClientState, type PlacementOutcome } from './placementClientState';
import type { PlacementCurrent, PlacementDraft, PlacementEntry, PlacementPosition, WorkstationFormState } from '../types';

export type { PlacementOutcome } from './placementClientState';

/**
 * Provider side of the placement step in the Workstation mode (07 §5.4 v0.7, 05 ADR-014): correlation by
 * `sessionId`, START, STARTED/REJECTED (5 s guard), CONFIRMED (once), ENDED, CANCEL. The rules live in the
 * pure `placementClientState.ts`; this file wires them to the shared eventbus, a timer and the permissions.
 * Nothing is sent to the backend during the step (BR-14 (d), RV-18). The flows (add / move / unplaced) are in
 * the mode controller; the "Change position" draft helpers are here because the window uses them too.
 */

const LOG_PREFIX = '[Emt][Workstations][Placement]';

export interface PlacementSessionHandlers {
  /** First CONFIRMED of the session. */
  onConfirmed?: (position: PlacementPosition, sessionId: string) => void;
  /** Exactly once per session, whatever way it ended. */
  onEnded?: (outcome: PlacementOutcome) => void;
}

export interface BeginPlacementOptions extends PlacementSessionHandlers {
  /** Default: a new UUID. */
  sessionId?: string;
  entry: PlacementEntry;
  subject: { id: string | null; label: string };
  current: PlacementCurrent | null;
  /**
   * Permission the entry needs besides Read (add: Create; move/unplaced: Edit, move of a new form: Create).
   * Checked when beginning and while the session runs (lost ⇒ CANCEL). FR-15.
   */
  requiredPermission: WorkstationPermission;
}

let started = false;
let state: PlacementClientState = initialPlacementClientState();
let handlers: PlacementSessionHandlers = {};
let requiredPermission: WorkstationPermission | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

export function newPlacementId(): string {
  return uuidv4();
}

/** `sessionId` of the running session, null when none. */
export function getActivePlacementSessionId(): string | null {
  return state.session?.sessionId ?? null;
}

function canContinue(): boolean {
  return requiredPermission !== null && hasWorkstationPermission(requiredPermission);
}

function callHandler(name: string, call: () => void) {
  try {
    call();
  } catch (error) {
    console.error(`${LOG_PREFIX} ${name} handler failed`, error);
  }
}

function updateTimer() {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  const deadline = state.session?.startDeadline;
  if (needsPlacementTimer(state) && deadline !== null && deadline !== undefined) {
    timer = setTimeout(
      () => {
        timer = null;
        dispatch({ type: 'tick', now: Date.now() });
      },
      Math.max(0, deadline - Date.now()),
    );
  }
}

function dispatch(event: PlacementClientEvent) {
  let effects: PlacementClientEffect[];
  try {
    const result = reducePlacementClient(state, event);
    state = result.state;
    effects = result.effects;
  } catch (error) {
    console.error(`${LOG_PREFIX} ${event.type} failed`, error);
    return;
  }
  updateTimer();
  // Handlers of the session that produced the effects (a finished session clears them below).
  const current = handlers;
  for (const effect of effects) {
    switch (effect.type) {
      case 'emit':
        getEventBus().emit(effect.event, effect.payload);
        break;
      case 'confirmed':
        callHandler('onConfirmed', () => current.onConfirmed?.(effect.position, effect.sessionId));
        break;
      case 'finished':
        handlers = {};
        requiredPermission = null;
        console.info(`${LOG_PREFIX} session ${effect.outcome.sessionId} ended: ${effect.outcome.reason}${effect.outcome.rejectReason !== null ? ` (${effect.outcome.rejectReason})` : ''}`);
        callHandler('onEnded', () => current.onEnded?.(effect.outcome));
        break;
      case 'log':
        console.warn(`${LOG_PREFIX} ${effect.message}`);
        break;
    }
  }
}

function ensureStarted() {
  if (started) {
    return;
  }
  started = true;
  const bus = getEventBus();
  bus.on(PLACEMENT_EVENTS.STARTED, ((payload: unknown) => dispatch({ type: 'started', payload })) as (payload: never) => void);
  bus.on(PLACEMENT_EVENTS.REJECTED, ((payload: unknown) => dispatch({ type: 'rejected', payload })) as (payload: never) => void);
  bus.on(PLACEMENT_EVENTS.CONFIRMED, ((payload: unknown) => dispatch({ type: 'confirmed', payload })) as (payload: never) => void);
  bus.on(PLACEMENT_EVENTS.ENDED, ((payload: unknown) => dispatch({ type: 'ended', payload })) as (payload: never) => void);

  // Permission lost while a session runs ⇒ the provider cancels it (07 §5.4 CANCEL, FR-17).
  store.watch(
    () => [WORKSTATION_PERMISSIONS.PERMISSIONS.READ, WORKSTATION_PERMISSIONS.PERMISSIONS.CREATE, WORKSTATION_PERMISSIONS.PERMISSIONS.EDIT].map((perm) => hasWorkstationPermission(perm)).join(','),
    () => {
      if (state.session !== null && !canContinue()) {
        dispatch({ type: 'cancel', sessionId: state.session.sessionId });
      }
    },
  );
}

/**
 * Begins a session: START right away (the mode controller only calls this in the mode). Returns the
 * `sessionId`, or null if a session is already running (one at a time, BR-28) or the permission is missing (FR-15).
 */
export function beginPlacement(options: BeginPlacementOptions): string | null {
  ensureStarted();
  if (state.session !== null) {
    console.warn(`${LOG_PREFIX} a session is already running`);
    return null;
  }
  if (!hasWorkstationPermission(options.requiredPermission)) {
    return null;
  }
  const config = getWorkstationConfig();
  const sessionId = options.sessionId ?? newPlacementId();
  handlers = { onConfirmed: options.onConfirmed, onEnded: options.onEnded };
  requiredPermission = options.requiredPermission;
  dispatch({
    type: 'begin',
    now: Date.now(),
    request: {
      sessionId,
      providerId: WORKSTATION_PLACEMENT_PROVIDER_ID,
      viewMode: WORKSTATION_VIEW_MODE,
      entry: options.entry,
      subject: { id: options.subject.id, label: options.subject.label },
      current: options.current,
      confirmLabel: WORKSTATION_PLACEMENT_CONFIRM_LABEL,
      hallLabels: config?.HallLabels ?? {},
      floorLabels: config?.FloorLabels ?? {},
    },
  });
  // `dispatch` replaced the module state (TS still narrows it to null from the check above).
  if (getActivePlacementSessionId() !== sessionId) {
    handlers = {};
    requiredPermission = null;
    return null;
  }
  return sessionId;
}

/** The provider gives up the session (07 §5.4 CANCEL). Without id: whatever session runs. */
export function cancelPlacement(sessionId?: string) {
  dispatch({ type: 'cancel', sessionId });
}

/* ---------------- "Change position" draft (07 §8, ADR-015) ---------------- */

export function cloneForm(form: WorkstationFormState): WorkstationFormState {
  return { ...form, Position: form.Position === null ? null : { ...form.Position } };
}

/** The draft, if any (read only; the form takes it with `takePlacementDraft`). */
export function getPlacementDraft(): PlacementDraft | null {
  return (store.getters[`${WORKSTATION_STORE_KEY}/getPlacementDraft`] as PlacementDraft | null | undefined) ?? null;
}

/**
 * For the form opened with `draftId`: returns a copy of the draft and removes it from the store, or null
 * if the id does not match (e.g. reload, other draft) or its session is still running.
 */
export function takePlacementDraft(draftId: string): PlacementDraft | null {
  const draft = getPlacementDraft();
  if (draft === null || draft.draftId !== draftId || draft.sessionId === getActivePlacementSessionId()) {
    return null;
  }
  const copy: PlacementDraft = { ...draft, form: cloneForm(draft.form), detail: draft.detail === null ? null : { ...draft.detail } };
  store.commit(`${WORKSTATION_STORE_KEY}/clearPlacementDraft`, draftId);
  return copy;
}
