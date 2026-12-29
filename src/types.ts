import type { SEVERITIES, STATUSES } from '@/constants';
import type { WorkstationModuleConfig } from '@/workstations/types';

export interface ModuleConfig {
  /** Format: 0.0.0 */
  ModuleVersion: string;
  ModuleInstanceName?: string;
  ModuleInstanceNameTranslationKey?: string;
  Active: boolean;
  TranslationsPath?: string;
  /** Workstations (FEATURE-2026-002); missing = feature off. */
  Workstation?: WorkstationModuleConfig;
  /** The chat about errors; missing = off. */
  Chat?: { Enabled?: boolean };
  /** Tone name per status: neutral | info | success | warning | error. Other values are ignored (utils/statusTone.ts). */
  StatusColors?: Record<string, unknown>;
  /** The operator page: what a tile shows (at most 3 of Title, Code, Status, ReportedAt, ErrorNumber) and which statuses colour it. */
  ReportPage?: {
    TileFields?: string[];
    /** Statuses whose colour (StatusColors) fills the tile; in other statuses the tile stays white. */
    ColoredTiles?: string[];
    /** Own PDFs of the site behind the button "User guide": a path per language and `default` (utils/userGuide.ts); empty = the guides of the module. */
    UserGuide?: Record<string, unknown>;
  };
}

export type HasAccessFn = (type: string, moduleId: string, scopeId: string, permission: string) => boolean;

export type Severity = (typeof SEVERITIES)[number];
export type ErrorStatus = (typeof STATUSES)[number];

export interface ErrorCodeOption {
  ErrorCodeId: string;
  Code: string;
  Title: string;
  DefaultSeverity: Severity;
  Group: string | null;
  IsOther: boolean;
}

export interface ErrorCodeFull extends ErrorCodeOption {
  Description: string;
  Instructions: string;
  Active: boolean;
  Scope?: string;
  IsUsed: boolean;
  Version: number;
}

export interface LocationOption {
  LocationId: string;
  Path: string;
  Type: string;
}

/** The workstation of the reporter (assigned user): the backend attaches it to the error, the page only shows it. */
export interface ReportWorkstation {
  WorkstationId: string;
  Code: string;
  Name: string;
  /** Where it stands (hall / floor labels); empty when it is not placed. */
  PlaceText: string;
}

export interface ErrorSummary {
  ErrorId: string;
  ErrorNumber: string;
  Number: number;
  Status: ErrorStatus;
  Severity: Severity;
  ErrorCodeId: string;
  ErrorCode: string;
  CodeTitle: string;
  LocationId: string;
  LocationPath: string;
  /** The workstation the error was reported from, as it was at that time (empty strings when there is none). */
  WorkstationId: string;
  WorkstationCode: string;
  WorkstationName: string;
  ReporterUserId: string;
  ReporterName: string;
  AssigneeUserId: string | null;
  AssigneeName: string | null;
  ReportedAt: number;
  LastChangedAt: number;
  FinalizedAt: number;
  /** The ticket of the ticketing module that handles the error: its id, number and current status (empty strings when there is none). */
  TicketId: string;
  TicketNumber: string;
  /** Status of the ticket read directly from the ticketing module: Open | InProgress | Done, empty when there is no ticket or no snapshot yet. */
  TicketStatus: string;
  /** What the tile of the operator page shows: REPORTED | TICKET_CREATED | IN_PROGRESS; empty = the error is finished (not on the grid). */
  ButtonState: '' | 'REPORTED' | 'TICKET_CREATED' | 'IN_PROGRESS';
  Version: number;
  Description?: string;
}

export type ErrorEventType = 'Created' | 'StatusChanged' | 'Assigned' | 'SeverityChanged' | 'NoteAdded' | 'TicketLinked' | 'TicketRemoved' | 'NotificationCreated' | 'NotificationRemoved' | 'NotificationFailed';

export interface ErrorEvent {
  /** Sequence number within the error (1, 2, 3, ...). */
  Seq: number;
  EventType: ErrorEventType;
  At: number;
  UserId?: string;
  UserName?: string;
  /** The action of a status change (Cancel, Resolve, ...); empty for other events. */
  Action?: string;
  Text?: string;
  FromValue?: string;
  ToValue?: string;
}

export type ErrorAction = 'CreateTicket' | 'Resolve' | 'Cancel';

export interface ValidationError {
  Field: string;
  MessageKey: string;
}

export type Reason =
  | 'Forbidden'
  | 'NotFound'
  | 'ValidationFailed'
  | 'InvalidTransition'
  | 'FinalState'
  | 'Conflict'
  | 'NotReporter'
  | 'HasTicket'
  | 'ErrorCodeInactive'
  | 'ErrorCodeNotAssigned'
  | 'LocationNotFound'
  | 'CodeExists'
  | 'CodeLocked'
  | 'CodeInUse'
  | 'OtherCodeProtected'
  | 'Unavailable'
  | 'Internal';
