import type { WORKSTATION_MESSAGE_ID } from './constants';
import type { WorkstationChangeType, WorkstationDetail, WorkstationPosition, WorkstationReason, WorkstationStatus, WorkstationSummary, WorkstationValidationError } from './types';

/**
 * Workstation messages (07 §3). Every request carries `func<X>: <token>`; the backend answers with
 * `funcResponse<X>: <token>`. The token is set by `sendWorkstationRequest`.
 */

type ID = typeof WORKSTATION_MESSAGE_ID;

/* ---------------- frontend -> backend ---------------- */

export interface IFuncGetWorkstationSnapshot {
  ID: ID;
  /** Token = RequestId. Side effect: the websocket becomes a push subscriber. */
  funcGetWorkstationSnapshot: string;
}

export interface IFuncGetWorkstation {
  ID: ID;
  /** Token = WorkstationId. */
  funcGetWorkstation: string;
}

export interface IFuncCreateWorkstation {
  ID: ID;
  /** Token = ClientRequestId; reused when the same save is sent again (idempotency, NFR-07). */
  funcCreateWorkstation: string;
  Code: string;
  Name: string;
  TypeId?: string;
  Status?: WorkstationStatus;
  Active?: boolean;
  Position?: WorkstationPosition | null;
  Description?: string;
  Responsible?: string;
  Notes?: string;
}

export interface IFuncUpdateWorkstation {
  ID: ID;
  /** Token = ClientRequestId; reused when the same save is sent again (idempotency, NFR-07). */
  funcUpdateWorkstation: string;
  WorkstationId: string;
  ExpectedVersion: number;
  Name: string;
  TypeId: string;
  Status: WorkstationStatus;
  Active: boolean;
  /** null removes the position. */
  Position: WorkstationPosition | null;
  Description: string;
  Responsible: string;
  Notes: string;
}

export interface IFuncDeleteWorkstation {
  ID: ID;
  /** Token = RequestId. */
  funcDeleteWorkstation: string;
  WorkstationId: string;
}

/** 07 §3.3 v0.7: 5 requests; the position is saved with create/update when the form is saved (A-46). */
export type WorkstationRequest = IFuncGetWorkstationSnapshot | IFuncGetWorkstation | IFuncCreateWorkstation | IFuncUpdateWorkstation | IFuncDeleteWorkstation;

/* ---------------- backend -> frontend ---------------- */

interface WorkstationResponseBase {
  ID: string;
  Successful: boolean;
  Reason?: WorkstationReason;
  ValidationErrors?: WorkstationValidationError[];
}

export interface IFuncResponseGetWorkstationSnapshot extends WorkstationResponseBase {
  funcResponseGetWorkstationSnapshot: string;
  Workstations?: WorkstationSummary[];
}

export interface IFuncResponseGetWorkstation extends WorkstationResponseBase {
  funcResponseGetWorkstation: string;
  Workstation?: WorkstationDetail;
}

export interface IFuncResponseCreateWorkstation extends WorkstationResponseBase {
  funcResponseCreateWorkstation: string;
  Workstation?: WorkstationDetail;
  /** true: this ClientRequestId was already processed; Workstation is that record. */
  Duplicate?: boolean;
}

export interface IFuncResponseUpdateWorkstation extends WorkstationResponseBase {
  funcResponseUpdateWorkstation: string;
  Workstation?: WorkstationDetail;
  /** With Reason Conflict: who saved in between. */
  ConflictByName?: string;
}

export interface IFuncResponseDeleteWorkstation extends WorkstationResponseBase {
  funcResponseDeleteWorkstation: string;
  WorkstationId?: string;
}

/** Push to subscribers that still have Read-Workstations. Token = WorkstationId. */
export interface IFuncWorkstationChanged {
  ID: string;
  funcWorkstationChanged: string;
  ChangeType: WorkstationChangeType;
  Workstation: WorkstationSummary | null;
}

export type WorkstationResponse = IFuncResponseGetWorkstationSnapshot | IFuncResponseGetWorkstation | IFuncResponseCreateWorkstation | IFuncResponseUpdateWorkstation | IFuncResponseDeleteWorkstation;

/* ---------------- type guards ---------------- */

const RESPONSE_KEYS = ['funcResponseGetWorkstationSnapshot', 'funcResponseGetWorkstation', 'funcResponseCreateWorkstation', 'funcResponseUpdateWorkstation', 'funcResponseDeleteWorkstation'] as const;

function isObject(msg: unknown): msg is Record<string, unknown> {
  return msg !== null && typeof msg === 'object' && !Array.isArray(msg);
}

export function isFuncWorkstationChanged(msg: unknown): msg is IFuncWorkstationChanged {
  return isObject(msg) && typeof msg.funcWorkstationChanged === 'string' && typeof msg.ChangeType === 'string';
}

/** The response key of a workstation response, or undefined if the message is not one. */
export function getWorkstationResponseKey(msg: unknown): (typeof RESPONSE_KEYS)[number] | undefined {
  if (!isObject(msg)) {
    return undefined;
  }
  return RESPONSE_KEYS.find((key) => msg[key] !== undefined);
}

export function isWorkstationResponse(msg: unknown): msg is WorkstationResponse {
  return getWorkstationResponseKey(msg) !== undefined;
}

/** Request key -> response key (`funcX` -> `funcResponseX`). */
export function getWorkstationResponseKeyFor(requestKey: string): string {
  return requestKey.replace(/^func/, 'funcResponse');
}
