import type { ErrorAction, ErrorCodeFull, ErrorCodeOption, ErrorEvent, ErrorSummary, LocationOption, Reason, ReportWorkstation, ValidationError } from '@/types';

interface ResponseBase {
  ID: string;
  Successful: boolean;
  Reason?: Reason;
  ValidationErrors?: ValidationError[];
}

export interface IFuncResponseGetReportFormData extends ResponseBase {
  funcResponseGetReportFormData: string;
  ErrorCodes?: ErrorCodeOption[];
  Locations?: LocationOption[];
  NoActiveCodes?: boolean;
  /** false = the backend does not read the facility structure; the form has no location field (config Location.Enabled). */
  LocationEnabled?: boolean;
  /** true = the codes are only those of the user's workstation (missing = false, an older backend). */
  WorkstationScoped?: boolean;
  /** The workstation of the user (null or missing = none): then the backend sends LocationEnabled = false and no Locations; the location of the error is the workstation. */
  Workstation?: ReportWorkstation | null;
}

export interface IFuncResponseSubmitError extends ResponseBase {
  funcResponseSubmitError: string;
  ErrorId?: string;
  ErrorNumber?: string;
  Duplicate?: boolean;
  NoManagersConfigured?: boolean;
}

export interface IFuncResponseGetMyErrors extends ResponseBase {
  funcResponseGetMyErrors: string;
  Errors?: ErrorSummary[];
}

export interface IFuncResponseGetErrorDetail extends ResponseBase {
  funcResponseGetErrorDetail: string;
  Error?: ErrorSummary;
  Events?: ErrorEvent[];
  AllowedActions?: ErrorAction[];
  /** The description of the error code as it is now in the catalog. */
  CodeDescription?: string;
  /** What the handling side wrote into the field "Description" of the ticket of the error; empty without ticket (feedback 2026-12-16). */
  TicketDescription?: string;
  /** The name of the user the ticket of the error is assigned to; empty without ticket or assignee (feedback 2026-12-31). */
  TicketAssigneeName?: string;
  Archived?: boolean;
}

/** Answer of "Acknowledge all": how many errors were closed and how many stay open because they have a ticket. */
export interface IFuncResponseAcknowledgeAllErrors extends ResponseBase {
  funcResponseAcknowledgeAllErrors: string;
  Closed?: number;
  KeptWithTicket?: number;
}

/** Shared response of cancel and resolve. */
export interface IFuncResponseChangeError extends ResponseBase {
  funcResponseChangeError: string;
  Error?: ErrorSummary;
  ConflictByName?: string;
}

export interface IFuncResponseGetErrorCodes extends ResponseBase {
  funcResponseGetErrorCodes: string;
  ErrorCodes?: ErrorCodeFull[];
}

export interface IFuncResponseSaveErrorCode extends ResponseBase {
  funcResponseSaveErrorCode: string;
  ErrorCode?: ErrorCodeFull;
}

export interface IFuncResponseDeleteErrorCode extends ResponseBase {
  funcResponseDeleteErrorCode: string;
}

export interface IFuncErrorChanged {
  ID: string;
  funcErrorChanged: unknown;
  ErrorId: string;
  ChangeType: 'Created' | 'Updated' | 'Deleted' | 'ReporterDismissed';
  Error?: ErrorSummary;
}

/** The "Open" button of a notification: open the detail of the error (07 addendum). */
export interface IFuncOpenError {
  ID: string;
  funcOpenError: unknown;
  ErrorId: string;
}

/** The "Create ticket" button of a notification (FEATURE-2026-008, 1.6): open the ticket draft of the error. */
export interface IFuncCreateTicket {
  ID: string;
  funcCreateTicket: unknown;
  ErrorId: string;
}

export interface IFuncErrorCodesChanged {
  ID: string;
  funcErrorCodesChanged: unknown;
}

export type backendToFrontendMessage =
  | IFuncResponseGetReportFormData
  | IFuncResponseSubmitError
  | IFuncResponseGetMyErrors
  | IFuncResponseGetErrorDetail
  | IFuncResponseChangeError
  | IFuncResponseAcknowledgeAllErrors
  | IFuncResponseGetErrorCodes
  | IFuncResponseSaveErrorCode
  | IFuncResponseDeleteErrorCode
  | IFuncErrorChanged
  | IFuncOpenError
  | IFuncCreateTicket
  | IFuncErrorCodesChanged;

export function isFuncErrorChanged(msg: backendToFrontendMessage): msg is IFuncErrorChanged {
  return (msg as IFuncErrorChanged).funcErrorChanged !== undefined;
}

export function isFuncOpenError(msg: backendToFrontendMessage): msg is IFuncOpenError {
  return (msg as IFuncOpenError).funcOpenError !== undefined;
}

export function isFuncCreateTicket(msg: backendToFrontendMessage): msg is IFuncCreateTicket {
  return (msg as IFuncCreateTicket).funcCreateTicket !== undefined;
}

export function isFuncErrorCodesChanged(msg: backendToFrontendMessage): msg is IFuncErrorCodesChanged {
  return (msg as IFuncErrorCodesChanged).funcErrorCodesChanged !== undefined;
}

/** Name of the response key for a request key; all change-style requests share one response. */
const CHANGE_REQUESTS = ['funcCancelError', 'funcResolveError'];

export function getResponseKey(requestKey: string): string {
  if (CHANGE_REQUESTS.includes(requestKey)) {
    return 'funcResponseChangeError';
  }
  return requestKey.replace(/^func/, 'funcResponse');
}
