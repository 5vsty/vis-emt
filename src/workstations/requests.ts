import { store } from '@fsdev/pluginapi';
import { v4 as uuidv4 } from 'uuid';
import { WORKSTATION_REQUEST_TIMEOUT_MS } from './constants';
import { getWorkstationResponseKey, getWorkstationResponseKeyFor, type WorkstationRequest, type WorkstationResponse } from './messages';

/**
 * Request/response correlation for workstation messages, separate from the EMT one in `utils/requests.ts`
 * (ADR-007: no shared file). Several requests may wait for the same key (e.g. two windows loading the
 * same workstation: funcGetWorkstation uses the WorkstationId as token), so each key holds a list.
 */

interface Waiter {
  resolve: (msg: WorkstationResponse) => void;
  timer: ReturnType<typeof setTimeout>;
}

const pending = new Map<string, Waiter[]>();

function pendingKey(responseKey: string, token: string) {
  return `${responseKey}:${token}`;
}

/** Called by the workstation message handler. Returns true if a request was waiting for this response. */
export function resolveWorkstationRequest(msg: WorkstationResponse): boolean {
  const responseKey = getWorkstationResponseKey(msg);
  if (responseKey === undefined) {
    return false;
  }
  const key = pendingKey(responseKey, String((msg as unknown as Record<string, unknown>)[responseKey]));
  const waiters = pending.get(key);
  if (waiters === undefined) {
    return false;
  }
  pending.delete(key);
  for (const waiter of waiters) {
    clearTimeout(waiter.timer);
    waiter.resolve(msg);
  }
  return true;
}

function getFuncKey(message: WorkstationRequest): string {
  const key = Object.keys(message).find((k) => k.startsWith('func'));
  if (key === undefined) {
    throw new Error('[Emt][Workstations] message without func key');
  }
  return key;
}

/** A fresh token for a request (RequestId / ClientRequestId). */
export function newWorkstationToken(): string {
  return uuidv4();
}

/**
 * Sends a request and resolves with the matching response. The func value of the message is replaced
 * by `token` (a new one if not given). Without answer in time it resolves with `Successful:false`,
 * `Reason:'Unavailable'` instead of rejecting.
 */
export function sendWorkstationRequest<TResponse extends WorkstationResponse>(message: WorkstationRequest, token: string = newWorkstationToken()): Promise<TResponse> {
  const requestKey = getFuncKey(message);
  const responseKey = getWorkstationResponseKeyFor(requestKey);
  const key = pendingKey(responseKey, token);
  const outgoing: Record<string, unknown> = { ...message, [requestKey]: token };

  return new Promise<TResponse>((resolve) => {
    const waiter: Waiter = {
      resolve: resolve as (msg: WorkstationResponse) => void,
      timer: setTimeout(() => {
        const list = pending.get(key);
        if (list !== undefined) {
          const rest = list.filter((entry) => entry !== waiter);
          if (rest.length === 0) {
            pending.delete(key);
          } else {
            pending.set(key, rest);
          }
        }
        resolve({ ID: message.ID, [responseKey]: token, Successful: false, Reason: 'Unavailable' } as unknown as TResponse);
      }, WORKSTATION_REQUEST_TIMEOUT_MS),
    };

    pending.set(key, [...(pending.get(key) ?? []), waiter]);
    // addMessage lives in the host's objectStore module, as for the EMT requests.
    store.commit('objectStore/addMessage', [outgoing]);
  });
}
