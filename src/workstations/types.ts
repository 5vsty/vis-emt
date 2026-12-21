/** Block `Workstation` of the EMT module config (07 §7). */
export interface WorkstationModuleConfig {
  Enabled: boolean;
  /** Drawing hall name -> label, e.g. { "Halle102": "Hall 2" }. */
  HallLabels?: Record<string, string>;
  /** Drawing hall name -> floor index -> label, e.g. { "Halle102": { "1": "OG" } }. */
  FloorLabels?: Record<string, Record<string, string>>;
}

export type WorkstationChangeType = 'Created' | 'Updated' | 'Deleted';

/** Position in the dynamic object coordinate system of the current build (07 §3.2, 05 ADR-004). */
export interface WorkstationPosition {
  X: number;
  Y: number;
  Z: number;
  /** Hall name in the drawing, e.g. 'Halle102'. */
  Hall: string;
  /** Index of the hall's teleport-target band. */
  Floor: number;
  /** Display of the band, e.g. '70–99' or '≥ 640'; produced by Visualization's placement step (07 §5.5). */
  FloorRange: string;
}

export interface WorkstationSummary {
  Id: string;
  Code: string;
  /** Absent from a backend that does not send it in the summary yet. */
  Name?: string;
  Active: boolean;
  /** null = not placed on the drawing. */
  Position: WorkstationPosition | null;
  /** Ids of the catalog error codes used at the workstation; absent from a backend that does not send them yet. */
  ErrorCodeIds?: string[];
  /** Location of the GroupManager catalog (as in DeviceManager); null = none. Not related to the drawing position. */
  LocationId?: string | null;
  /** Looked up by the backend when read; '' when none or no longer resolvable (the id is kept). */
  LocationName?: string;
  /** FEATURE-2026-007: one of WORKSTATION_TYPES; absent from a backend that does not send it (then EMT). */
  Type?: string;
  /** Linked template; null = own error codes (always null when the type is not EMT). */
  TemplateId?: string | null;
  /** Current name of the linked template; '' = none. */
  TemplateName?: string;
  Version: number;
}

/** A template of error codes (FEATURE-2026-007, 07 §1): a name and 1–8 codes, shared by the EMT workstations linked to it. */
export interface WorkstationTemplate {
  TemplateId: string;
  Name: string;
  /** 1–8, in the stored order. */
  ErrorCodeIds: string[];
  /** Workstations linked to it when the backend answered. */
  WorkstationCount: number;
  Version: number;
}

/** One changed field of a history entry (values as shown at the time; '' = empty). */
export interface WorkstationHistoryChange {
  FieldName: string;
  OldValue: string | null;
  NewValue: string | null;
}

/** One history entry, the shape of DeviceManager's history (Type 0 = field changes, 1 = event); PerformedDate in epoch ms. */
export interface WorkstationHistoryItem {
  PerformedDate: number;
  UserId: string;
  /** Looked up when read; '' when UserManager does not know the user. */
  UserName: string;
  Type: 0 | 1;
  EventName: string | null;
  Changes: WorkstationHistoryChange[];
}

export interface WorkstationDetail extends WorkstationSummary {
  /** Free text; '' when none. */
  Name: string;
  Description: string;
  /** Ids of the catalog error codes used at the workstation. */
  ErrorCodeIds: string[];
  /** The user currently working at the workstation; null = nobody. */
  CurrentUserId: string | null;
  /** Looked up by the backend when read; '' when nobody or unknown. */
  CurrentUserName: string;
  CreatedBy: string;
  /** Looked up by the backend when read; '' when UserManager does not know the user (never the id). */
  CreatedByName: string;
  /** Epoch ms UTC. */
  CreatedAt: number;
  ChangedBy: string;
  ChangedByName: string;
  ChangedAt: number;
  /** Newest first. */
  History: WorkstationHistoryItem[];
}

export type WorkstationReason = 'Forbidden' | 'NotFound' | 'ValidationFailed' | 'CodeExists' | 'CodeImmutable' | 'Conflict' | 'Unavailable' | 'Internal';

export interface WorkstationValidationError {
  Field: string;
  MessageKey: string;
}

/* ---- Browser contract with Visualization (07 §5, camelCase) ---- */

export interface Marker {
  /** WorkstationId. */
  id: string;
  x: number;
  y: number;
  z: number;
  hall: string;
  floor: number;
  /** Code. */
  label: string;
  color: string;
}

/** 07 §5.1 (v0.7): markers are drawn only while `statusMode === viewMode`. */
export interface MarkerLayer {
  layerId: string;
  /** Translation key (log/README). */
  label: string;
  viewMode: string;
  /** true: in `viewMode` every click on the drawing goes through the hit test of this layer (05 ADR-013). */
  interactive?: boolean;
  /** Translation key of the hint shown in `viewMode` at zoom 7/6/5 (A-45). */
  hints?: { zoomIn?: string };
  /** Translation key of a notice shown in `viewMode` (e.g. data unavailable, NFR-06). */
  notice?: string | null;
  markers: Marker[];
}

/** `VISUALIZATION_MARKER_CLICKED` (07 §5.1). */
export interface MarkerClickedPayload {
  layerId: string;
  markerId: string;
}

/** `VISUALIZATION_MAP_CONTEXT` (07 §5.3). */
export interface MapContext {
  /** LocationOverview is active (false when deactivated/unmounted). */
  active: boolean;
  /** Current statusMode, e.g. 'DEFAULT' (Standard), 'RISK_MODE', 'SELECT_ORTS'. */
  statusMode: string;
  /** A supported hall drawing exists. */
  available: boolean;
  /** = `hasUserAccess` of LocationOverview (the right to change view mode). */
  canChangeViewMode: boolean;
}

export interface HallCatalogBand {
  index: number;
  min: number;
  max: number | null;
}

export interface HallCatalogHall {
  name: string;
  /** SVG path data of the hall outline. */
  path: string;
  bands: HallCatalogBand[];
}

export interface HallCatalog {
  /** false: the build has no hall drawing (EX-07). */
  available: boolean;
  /** false: not loaded in this browser yet and no cache. */
  loaded: boolean;
  buildId: string;
  origin: { x: number; y: number };
  halls: HallCatalogHall[];
}

/* ---- Placement step on the map, in Standard (07 §5.4) ---- */

/** Position the session starts from, only shown as indicator (A-33). */
export interface PlacementCurrent {
  x: number;
  y: number;
  z: number;
  hall: string;
  floor: number;
}

/** Result of a click in the placement step (= 07 §5.5 result: z = band.min, rounded to 0.1). */
export interface PlacementPosition extends PlacementCurrent {
  floorRange: string;
}

/** 'add': new workstation; 'move': existing one, after "Change position" — for logging/display only. */
export type PlacementEntry = 'add' | 'move';

/** Payload of `VISUALIZATION_PLACEMENT_START`. */
export interface PlacementRequest {
  sessionId: string;
  /** `WORKSTATION_PLACEMENT_PROVIDER_ID`. */
  providerId: string;
  /** `WORKSTATION_MAP_VIEW_MODE` (Standard); V rejects with 'wrongMode' when its statusMode differs. */
  viewMode: string;
  entry: PlacementEntry;
  /** label: text or translation key (V calls `$translate`). id null = new workstation. */
  subject: { id: string | null; label: string };
  /** Only with 'move'. */
  current: PlacementCurrent | null;
  /** Translation key of the confirm button (`WORKSTATION_PLACEMENT_CONFIRM_LABEL`). */
  confirmLabel: string;
  /** Translation key of the banner's instruction (instead of V's own click hint). */
  hintLabel?: string;
  /** Translation key: V's banner gets a Save button, which ends the step with 'save'. */
  saveLabel?: string;
  /** Save button enabled, i.e. a point was picked before. */
  canSave?: boolean;
  /** = `Workstation.HallLabels`, so the banner formats like 07 §3.5. */
  hallLabels?: Record<string, string>;
  floorLabels?: Record<string, Record<string, string>>;
}

export type PlacementRejectReason = 'busy' | 'wrongMode' | 'noDrawing' | 'notActive' | 'invalid';

export type PlacementEndReason = 'confirmed' | 'cancelled' | 'save' | 'cancelledByProvider' | 'modeLeft' | 'left' | 'unmounted' | 'connectionLost' | 'error';

/* Event payloads (07 §5.4 table). */

export interface PlacementStartedPayload {
  sessionId: string;
}

export interface PlacementRejectedPayload {
  sessionId: string | null;
  reason: PlacementRejectReason;
}

export interface PlacementConfirmedPayload {
  sessionId: string;
  position: PlacementPosition;
}

export interface PlacementCancelPayload {
  sessionId: string;
}

export interface PlacementEndedPayload {
  sessionId: string;
  reason: PlacementEndReason;
  /** Only with reason 'confirmed'. */
  position?: PlacementPosition;
}

/* ---- Browser state of vis-emt (07 §8, not a cross-module contract) ---- */

/** Where the window is shown: Settings > Workstations, or as form on the map (07 §5.7 `context`). */
export type WorkstationWindowContext = 'settings' | 'map';

/** One error code of the catalog as offered in the window (funcGetWorkstationOptions). */
export interface WorkstationErrorCodeOption {
  ErrorCodeId: string;
  Code: string;
  Title: string;
  Active: boolean;
}

/** One user of UserManager as offered in the window (funcGetWorkstationOptions). */
export interface WorkstationUserOption {
  UserId: string;
  DisplayName: string;
}

/** One location of the GroupManager catalog as offered in the window (funcGetWorkstationOptions), as in DeviceManager. */
export interface WorkstationLocationOption {
  LocationId: string;
  Name: string;
}

/** The window's form fields (07 §8 `form`). */
export interface WorkstationFormState {
  Code: string;
  /** One of WORKSTATION_TYPES; '' while a new workstation has none chosen. Fixed once saved. */
  Type: string;
  /** Linked template; null = own error codes. Only for the type EMT. */
  TemplateId: string | null;
  Name: string;
  Active: boolean;
  ErrorCodeIds: string[];
  /** '' = nobody. */
  CurrentUserId: string;
  /** null = no location. A stored id that is no longer in the catalog is kept as it is. */
  LocationId: string | null;
  Position: WorkstationPosition | null;
  Description: string;
}

/**
 * How a provider session ended: V's `PlacementEndReason`, or one of the provider-side outcomes
 * 'rejected' (REJECTED), 'startTimeout' (no STARTED/REJECTED within 5 s ⇒ CANCEL sent),
 * 'forbidden' (permission of the entry missing when beginning).
 */
export type PlacementClientEndReason = PlacementEndReason | 'rejected' | 'startTimeout' | 'forbidden';
