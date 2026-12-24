import type { Severity } from '@/types';

const ID = '33d46b35-cf3a-4ab4-aa07-d3f58cfe5d7f';

export interface IFuncGetReportFormData {
  ID: typeof ID;
  funcGetReportFormData: string;
  /** Same value as the func key (07 §2.3 lists RequestId for this message). */
  RequestId: string;
}

export interface IFuncSubmitError {
  ID: typeof ID;
  funcSubmitError: string;
  ClientRequestId: string;
  /** Required unless the backend reported LocationEnabled = false. */
  LocationId?: string;
  ErrorCodeId: string;
  Description?: string;
}

export interface IFuncGetMyErrors {
  ID: typeof ID;
  funcGetMyErrors: string;
  /** Same value as the func key (07 §2.3 lists RequestId for this message). */
  RequestId: string;
}

export interface IFuncCancelError {
  ID: typeof ID;
  funcCancelError: string;
  ErrorId: string;
  ExpectedVersion: number;
  /** Optional: an empty text is valid. */
  Text: string;
}

/** "Acknowledge all" of the operator page (FEATURE-2026-008, 1.3): closes the active errors of the user at the current workstation without a ticket. */
export interface IFuncAcknowledgeAllErrors {
  ID: typeof ID;
  funcAcknowledgeAllErrors: string;
  /** The workstation the user confirmed ('' = none). When it is not the current one any more the backend closes nothing and answers with Conflict. */
  WorkstationId: string;
}

/** Closes an active error as resolved (manager); the reason is optional. */
export interface IFuncResolveError {
  ID: typeof ID;
  funcResolveError: string;
  ErrorId: string;
  ExpectedVersion: number;
  Text?: string;
}

export interface IFuncGetErrorDetail {
  ID: typeof ID;
  funcGetErrorDetail: string;
  ErrorId: string;
}

export interface IFuncGetErrorCodes {
  ID: typeof ID;
  funcGetErrorCodes: string;
  /** Same value as the func key (07 §2.3 lists RequestId for this message). */
  RequestId: string;
}

export interface IFuncSaveErrorCode {
  ID: typeof ID;
  /** Request token, set by sendRequest. */
  funcSaveErrorCode: string;
  /** Id of the code to change; null creates a new code. */
  ErrorCodeId: string | null;
  ExpectedVersion: number | null;
  Code: string;
  Title: string;
  Description: string;
  Instructions: string;
  Group: string | null;
  DefaultSeverity: Severity;
  Active: boolean;
}

export interface IFuncDeleteErrorCode {
  ID: typeof ID;
  funcDeleteErrorCode: string;
  ErrorCodeId: string;
}

export type frontendToBackendMessage =
  IFuncGetReportFormData | IFuncSubmitError | IFuncGetMyErrors | IFuncCancelError | IFuncAcknowledgeAllErrors | IFuncResolveError | IFuncGetErrorDetail | IFuncGetErrorCodes | IFuncSaveErrorCode | IFuncDeleteErrorCode;
