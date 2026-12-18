import type { WORKSTATION_MESSAGE_ID } from './constants';
import type {
  WorkstationChangeType,
  WorkstationDetail,
  WorkstationErrorCodeOption,
  WorkstationLocationOption,
  WorkstationPosition,
  WorkstationReason,
  WorkstationSummary,
  WorkstationTemplate,
  WorkstationUserOption,
  WorkstationValidationError,
} from './types';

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
  /** FEATURE-2026-007: one of WORKSTATION_TYPES; left out = EMT, null or '' is refused (WORKSTATION_TYPE_REQUIRED). */
  Type?: string;
  /** FEATURE-2026-007: template to link; left out, null or '' = none. Only for the type EMT. */
  TemplateId?: string | null;
  /** No code: the backend draws it from the IdManager series WS. */
  Name?: string;
  Active?: boolean;
  Position?: WorkstationPosition | null;
  Description?: string;
  /** Left out with a template: the workstation gets the codes of the template. [] for a type other than EMT. */
  ErrorCodeIds?: string[];
  /** null = nobody. */
  CurrentUserId?: string | null;
  /** Location of the GroupManager catalog, optional: null or left out = none. */
  LocationId?: string | null;
}

export interface IFuncUpdateWorkstation {
  ID: ID;
  /** Token = ClientRequestId; reused when the same save is sent again (idempotency, NFR-07). */
  funcUpdateWorkstation: string;
  WorkstationId: string;
  ExpectedVersion: number;
  Name: string;
  Active: boolean;
  /** null removes the position. */
  Position: WorkstationPosition | null;
  Description: string;
  /**
   * The complete new list. FEATURE-2026-007: optional — left out keeps the stored list, or takes the codes of the template when the
   * workstation is linked to one (a list that differs from the template is refused: WORKSTATION_ERROR_CODES_FROM_TEMPLATE).
   */
  ErrorCodeIds?: string[];
  /** FEATURE-2026-007: left out keeps the type; a different one is refused (WORKSTATION_TYPE_IMMUTABLE). The window never sends it. */
  Type?: string;
  /** FEATURE-2026-007: left out keeps the link, null or '' removes it, an id links that template. */
  TemplateId?: string | null;
  /**
   * null removes the user; left out keeps it. The window sends it only with the id of a newly created account (FEATURE-2026-006);
   * the error code window sends the stored one.
   */
  CurrentUserId?: string | null;
  /** Optional: left out keeps the stored location, null removes it. A stored id that left the catalog may be sent back unchanged. */
  LocationId?: string | null;
}

export interface IFuncDeleteWorkstation {
  ID: ID;
  /** Token = RequestId. */
  funcDeleteWorkstation: string;
  WorkstationId: string;
}

/** The choices of the window: the error codes of the catalog and the users of UserManager (Read-Workstations). */
export interface IFuncGetWorkstationOptions {
  ID: ID;
  /** Token = RequestId. */
  funcGetWorkstationOptions: string;
}

/**
 * FEATURE-2026-006: sets the account the window just created in UserManager (login = code) on a workstation that has none.
 * Read + Create or Edit; never replaces an account (MessageKey WORKSTATION_ACCOUNT_ALREADY_SET).
 */
export interface IFuncAssignWorkstationAccount {
  ID: ID;
  /** Token = ClientRequestId. */
  funcAssignWorkstationAccount: string;
  WorkstationId: string;
  /** Id of the new account. */
  CurrentUserId: string;
}

/* Templates of error codes (FEATURE-2026-007, 07 §2.2). They take effect at once, apart from Save of the workstation form. */

/** All templates, sorted by name (Read-Workstations). */
export interface IFuncGetWorkstationTemplates {
  ID: ID;
  /** Token = RequestId. */
  funcGetWorkstationTemplates: string;
}

/** Read + Create or Edit: the form that saves its own codes as a template is a create or an edit form. */
export interface IFuncCreateWorkstationTemplate {
  ID: ID;
  /** Token = ClientRequestId; reused when the same template is sent again (the answer is then that template, Duplicate true). */
  funcCreateWorkstationTemplate: string;
  Name: string;
  ErrorCodeIds: string[];
}

/**
 * Read + Edit: renames the template and/or replaces its codes (at least one of the two). New codes are written to every linked
 * workstation in the same change.
 */
export interface IFuncUpdateWorkstationTemplate {
  ID: ID;
  /** Token = ClientRequestId. */
  funcUpdateWorkstationTemplate: string;
  TemplateId: string;
  Name?: string;
  ErrorCodeIds?: string[];
}

/** Read + Edit: the linked workstations keep their codes, without template. */
export interface IFuncDeleteWorkstationTemplate {
  ID: ID;
  /** Token = RequestId. */
  funcDeleteWorkstationTemplate: string;
  TemplateId: string;
}

/** 07 §3.3 v0.7: 5 requests (+ the options of the window, + the account of FEATURE-2026-006, + the templates of FEATURE-2026-007); the position is saved with create/update when the form is saved (A-46). */
export type WorkstationRequest =
  | IFuncGetWorkstationSnapshot
  | IFuncGetWorkstation
  | IFuncCreateWorkstation
  | IFuncUpdateWorkstation
  | IFuncDeleteWorkstation
  | IFuncGetWorkstationOptions
  | IFuncAssignWorkstationAccount
  | IFuncGetWorkstationTemplates
  | IFuncCreateWorkstationTemplate
  | IFuncUpdateWorkstationTemplate
  | IFuncDeleteWorkstationTemplate;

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
  /** With MessageKey WORKSTATION_USER_ALREADY_ASSIGNED: the workstation the user is already assigned to. */
  AssignedWorkstationCode?: string;
  AssignedWorkstationName?: string;
}

export interface IFuncResponseUpdateWorkstation extends WorkstationResponseBase {
  funcResponseUpdateWorkstation: string;
  Workstation?: WorkstationDetail;
  /** With Reason Conflict: who saved in between. */
  ConflictByName?: string;
  /** With MessageKey WORKSTATION_USER_ALREADY_ASSIGNED: the workstation the user is already assigned to. */
  AssignedWorkstationCode?: string;
  AssignedWorkstationName?: string;
}

export interface IFuncResponseDeleteWorkstation extends WorkstationResponseBase {
  funcResponseDeleteWorkstation: string;
  WorkstationId?: string;
}

export interface IFuncResponseGetWorkstationOptions extends WorkstationResponseBase {
  funcResponseGetWorkstationOptions: string;
  /** Every code of the catalog, inactive ones flagged. */
  ErrorCodes?: WorkstationErrorCodeOption[];
  /** Sorted by name; empty when UserManager is not available. */
  Users?: WorkstationUserOption[];
  /** Locations of GroupManager, sorted by name; empty when GroupManager is not available. */
  Locations?: WorkstationLocationOption[];
  /** false: GroupManager could not be read (the rest of the response is still valid). */
  LocationsAvailable?: boolean;
  /** FEATURE-2026-006: every login of UserManager (only for Create/Edit-Workstations), to refuse a taken login of a new account. */
  Logins?: string[];
}

export interface IFuncResponseAssignWorkstationAccount extends WorkstationResponseBase {
  funcResponseAssignWorkstationAccount: string;
  Workstation?: WorkstationDetail;
  /** With MessageKey WORKSTATION_USER_ALREADY_ASSIGNED: the workstation the account is already assigned to. */
  AssignedWorkstationCode?: string;
  AssignedWorkstationName?: string;
}

export interface IFuncResponseGetWorkstationTemplates extends WorkstationResponseBase {
  funcResponseGetWorkstationTemplates: string;
  /** Sorted by name (case-insensitive). */
  Templates?: WorkstationTemplate[];
}

export interface IFuncResponseCreateWorkstationTemplate extends WorkstationResponseBase {
  funcResponseCreateWorkstationTemplate: string;
  Template?: WorkstationTemplate;
  /** true: this ClientRequestId was already processed; Template is that template. */
  Duplicate?: boolean;
}

export interface IFuncResponseUpdateWorkstationTemplate extends WorkstationResponseBase {
  funcResponseUpdateWorkstationTemplate: string;
  Template?: WorkstationTemplate;
  /** The workstations written again with the new codes; [] when only the name changed. */
  AffectedWorkstationIds?: string[];
}

export interface IFuncResponseDeleteWorkstationTemplate extends WorkstationResponseBase {
  funcResponseDeleteWorkstationTemplate: string;
  TemplateId?: string;
  /** The workstations that were linked to it (they keep their codes). */
  AffectedWorkstationIds?: string[];
}

/**
 * Push to subscribers that still have Read-Workstations. Token = WorkstationId. FEATURE-2026-007: also sent when a template is
 * renamed (the workstation is not written then, its Version stays).
 */
export interface IFuncWorkstationChanged {
  ID: string;
  funcWorkstationChanged: string;
  ChangeType: WorkstationChangeType;
  Workstation: WorkstationSummary | null;
}

export type WorkstationResponse =
  | IFuncResponseGetWorkstationSnapshot
  | IFuncResponseGetWorkstation
  | IFuncResponseCreateWorkstation
  | IFuncResponseUpdateWorkstation
  | IFuncResponseDeleteWorkstation
  | IFuncResponseGetWorkstationOptions
  | IFuncResponseAssignWorkstationAccount
  | IFuncResponseGetWorkstationTemplates
  | IFuncResponseCreateWorkstationTemplate
  | IFuncResponseUpdateWorkstationTemplate
  | IFuncResponseDeleteWorkstationTemplate;

/* ---------------- type guards ---------------- */

const RESPONSE_KEYS = [
  'funcResponseGetWorkstationSnapshot',
  'funcResponseGetWorkstation',
  'funcResponseCreateWorkstation',
  'funcResponseUpdateWorkstation',
  'funcResponseDeleteWorkstation',
  'funcResponseGetWorkstationOptions',
  'funcResponseAssignWorkstationAccount',
  'funcResponseGetWorkstationTemplates',
  'funcResponseCreateWorkstationTemplate',
  'funcResponseUpdateWorkstationTemplate',
  'funcResponseDeleteWorkstationTemplate',
] as const;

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
