import { PLACEMENT_EVENTS, WORKSTATION_PLACEMENT_TIMING } from '../constants';
import type { PlacementClientEndReason, PlacementEndReason, PlacementPosition, PlacementRejectReason, PlacementRequest } from '../types';

/**
 * Pure logic of the provider side of the placement step (07 §5.4 "Quy tắc P" v0.7, RV-09 style like
 * `markerLayerState.ts`). No store, no eventbus, no timers: `reducePlacementClient` takes the state and one
 * event (time passed in as `now`) and returns the new state plus the effects to carry out.
 *
 * Session phases on the provider side:
 * - `starting`: START sent, waiting for STARTED or REJECTED; after 5 s treated as rejected ('startTimeout') and CANCEL is sent.
 * - `active`: V runs the placement step; CONFIRMED (once) and ENDED are expected.
 * Every event carrying a `sessionId` other than the current one is ignored (also after the end).
 * v0.7: no ready handshake (the map context of §5.3 replaces it), no save result or tool events (the form saves, A-46).
 */

export type PlacementClientPhase = 'starting' | 'active';

export interface PlacementClientSession {
  sessionId: string;
  request: PlacementRequest;
  phase: PlacementClientPhase;
  /** Epoch ms while `starting`; no STARTED/REJECTED until then ⇒ 'startTimeout'. */
  startDeadline: number | null;
  /** First valid CONFIRMED position; later CONFIRMED of the session are ignored. */
  confirmed: PlacementPosition | null;
}

export interface PlacementClientState {
  session: PlacementClientSession | null;
}

export type PlacementClientEvent =
  /** The provider starts a session (request carries the new `sessionId`). */
  | { type: 'begin'; request: PlacementRequest; now: number }
  /** Timer of the start guard. */
  | { type: 'tick'; now: number }
  | { type: 'started'; payload: unknown }
  | { type: 'rejected'; payload: unknown }
  | { type: 'confirmed'; payload: unknown }
  | { type: 'ended'; payload: unknown }
  /** The provider gives up (subject deleted, permission lost, mode left on P's side); without id: whatever session runs. */
  | { type: 'cancel'; sessionId?: string };

export type PlacementEventName = (typeof PLACEMENT_EVENTS)[keyof typeof PLACEMENT_EVENTS];

/** How a session ended, for the caller (mode controller). */
export interface PlacementOutcome {
  sessionId: string;
  reason: PlacementClientEndReason;
  /** Only with reason 'rejected'. */
  rejectReason: PlacementRejectReason | null;
  /** The confirmed position, if any (always with 'confirmed'). */
  position: PlacementPosition | null;
}

export type PlacementClientEffect =
  | { type: 'emit'; event: PlacementEventName; payload: object }
  /** First CONFIRMED of the session. */
  | { type: 'confirmed'; sessionId: string; position: PlacementPosition }
  | { type: 'finished'; outcome: PlacementOutcome }
  /** Something was ignored for a reason worth a console line. */
  | { type: 'log'; message: string };

export interface PlacementClientResult {
  state: PlacementClientState;
  effects: PlacementClientEffect[];
}

export const PLACEMENT_REJECT_REASONS: readonly PlacementRejectReason[] = ['busy', 'wrongMode', 'noDrawing', 'notActive', 'invalid'];

export const PLACEMENT_END_REASONS: readonly PlacementEndReason[] = ['confirmed', 'cancelled', 'save', 'cancelledByProvider', 'modeLeft', 'left', 'unmounted', 'connectionLost', 'error'];

export function initialPlacementClientState(): PlacementClientState {
  return { session: null };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function sessionIdOf(payload: unknown): string | undefined {
  return isRecord(payload) && typeof payload.sessionId === 'string' ? payload.sessionId : undefined;
}

/** A placement result as 07 §5.4/§5.5 defines it: finite x/y/z, hall name, integer floor, floorRange text. */
export function isPlacementPosition(value: unknown): value is PlacementPosition {
  return (
    isRecord(value) &&
    typeof value.x === 'number' &&
    Number.isFinite(value.x) &&
    typeof value.y === 'number' &&
    Number.isFinite(value.y) &&
    typeof value.z === 'number' &&
    Number.isFinite(value.z) &&
    typeof value.hall === 'string' &&
    value.hall !== '' &&
    typeof value.floor === 'number' &&
    Number.isInteger(value.floor) &&
    typeof value.floorRange === 'string'
  );
}

function copyPosition(position: PlacementPosition): PlacementPosition {
  return { x: position.x, y: position.y, z: position.z, hall: position.hall, floor: position.floor, floorRange: position.floorRange };
}

function finish(session: PlacementClientSession, reason: PlacementClientEndReason, rejectReason: PlacementRejectReason | null = null, extra: PlacementClientEffect[] = []): PlacementClientResult {
  return {
    state: { session: null },
    effects: [...extra, { type: 'finished', outcome: { sessionId: session.sessionId, reason, rejectReason, position: session.confirmed } }],
  };
}

function unchanged(state: PlacementClientState, effects: PlacementClientEffect[] = []): PlacementClientResult {
  return { state, effects };
}

/** The current session if `payload.sessionId` belongs to it, otherwise undefined (event to ignore). */
function matching(state: PlacementClientState, payload: unknown): PlacementClientSession | undefined {
  const session = state.session;
  if (session === null) {
    return undefined;
  }
  return sessionIdOf(payload) === session.sessionId ? session : undefined;
}

export function reducePlacementClient(state: PlacementClientState, event: PlacementClientEvent): PlacementClientResult {
  switch (event.type) {
    case 'begin': {
      // One session at a time (BR-28); the caller learns it from `state.session` still being the old one.
      if (state.session !== null || event.request.sessionId === '') {
        return unchanged(state);
      }
      const session: PlacementClientSession = {
        sessionId: event.request.sessionId,
        request: event.request,
        phase: 'starting',
        startDeadline: event.now + WORKSTATION_PLACEMENT_TIMING.START_ACK_TIMEOUT_MS,
        confirmed: null,
      };
      return { state: { session }, effects: [{ type: 'emit', event: PLACEMENT_EVENTS.START, payload: event.request }] };
    }

    case 'tick': {
      const session = state.session;
      if (session === null || session.phase !== 'starting' || session.startDeadline === null || event.now < session.startDeadline) {
        return unchanged(state);
      }
      // 07 §5.4: no STARTED/REJECTED in 5 s ⇒ like REJECTED, and CANCEL in case V starts late (its ENDED is then ignored).
      return finish(session, 'startTimeout', null, [{ type: 'emit', event: PLACEMENT_EVENTS.CANCEL, payload: { sessionId: session.sessionId } }]);
    }

    case 'started': {
      const session = matching(state, event.payload);
      if (session === undefined || session.phase !== 'starting') {
        return unchanged(state);
      }
      return unchanged({ session: { ...session, phase: 'active', startDeadline: null } });
    }

    case 'rejected': {
      const session = matching(state, event.payload);
      if (session === undefined) {
        return unchanged(state); // includes `sessionId: null` (07 §5.4 P-2): not ours to end
      }
      const raw = isRecord(event.payload) ? event.payload.reason : undefined;
      const rejectReason = PLACEMENT_REJECT_REASONS.find((reason) => reason === raw) ?? null;
      return finish(session, 'rejected', rejectReason);
    }

    case 'confirmed': {
      const session = matching(state, event.payload);
      if (session === undefined) {
        return unchanged(state);
      }
      if (session.confirmed !== null) {
        return unchanged(state); // CONFIRMED repeated: ignored (07 §5.4, EX-48)
      }
      const position = isRecord(event.payload) ? event.payload.position : undefined;
      if (!isPlacementPosition(position)) {
        return unchanged(state, [{ type: 'log', message: 'CONFIRMED with invalid position ignored' }]);
      }
      const confirmed = copyPosition(position);
      return { state: { session: { ...session, phase: 'active', startDeadline: null, confirmed } }, effects: [{ type: 'confirmed', sessionId: session.sessionId, position: confirmed }] };
    }

    case 'ended': {
      const session = matching(state, event.payload);
      if (session === undefined) {
        return unchanged(state);
      }
      const payload = event.payload as Record<string, unknown>;
      const reason = PLACEMENT_END_REASONS.find((entry) => entry === payload.reason);
      const effects: PlacementClientEffect[] = reason === undefined ? [{ type: 'log', message: `ENDED with unknown reason "${String(payload.reason)}" treated as error` }] : [];
      let ended = session;
      // ENDED 'confirmed' carries the position too; use it if CONFIRMED itself got lost.
      if (reason === 'confirmed' && session.confirmed === null && isPlacementPosition(payload.position)) {
        const confirmed = copyPosition(payload.position);
        ended = { ...session, confirmed };
        effects.push({ type: 'confirmed', sessionId: session.sessionId, position: confirmed });
      }
      // 'confirmed' without any valid position cannot fill a form: treated as error.
      const finalReason: PlacementClientEndReason = reason === 'confirmed' && ended.confirmed === null ? 'error' : (reason ?? 'error');
      return finish(ended, finalReason, null, effects);
    }

    case 'cancel': {
      const session = state.session;
      if (session === null || (event.sessionId !== undefined && event.sessionId !== session.sessionId)) {
        return unchanged(state);
      }
      return finish(session, 'cancelledByProvider', null, [{ type: 'emit', event: PLACEMENT_EVENTS.CANCEL, payload: { sessionId: session.sessionId } }]);
    }

    default:
      return unchanged(state);
  }
}

/** Whether the provider needs its start-guard timer. */
export function needsPlacementTimer(state: PlacementClientState): boolean {
  return state.session !== null && state.session.phase === 'starting';
}
