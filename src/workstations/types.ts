import type { WORKSTATION_STATUSES } from './constants';

/** Block `Workstation` of the EMT module config (07 §7). */
export interface WorkstationModuleConfig {
  Enabled: boolean;
  Types?: WorkstationTypeConfig[];
  /** Drawing hall name -> label, e.g. { "Halle102": "Hall 2" }. */
  HallLabels?: Record<string, string>;
  /** Drawing hall name -> floor index -> label, e.g. { "Halle102": { "1": "OG" } }. */
  FloorLabels?: Record<string, Record<string, string>>;
}

export interface WorkstationTypeConfig {
  Id: string;
  /** Language code -> name. */
  Name: Record<string, string>;
  Icon: string;
}

export type WorkstationStatus = (typeof WORKSTATION_STATUSES)[number];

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
  Name: string;
  /** '' = no type. */
  TypeId: string;
  Status: WorkstationStatus;
  Active: boolean;
  /** null = not placed on the drawing. */
  Position: WorkstationPosition | null;
  /** Built by the backend (07 §3.5); '' when not placed. */
  HallLabel: string;
  FloorLabel: string;
  Version: number;
}

export interface WorkstationDetail extends WorkstationSummary {
  Description: string;
  Responsible: string;
  Notes: string;
  CreatedBy: string;
  CreatedByName: string;
  /** Epoch ms UTC. */
  CreatedAt: number;
  ChangedBy: string;
  ChangedByName: string;
  ChangedAt: number;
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
  /** Name. */
  title?: string;
  color: string;
  icon?: string;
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
  /** Current statusMode, e.g. 'DEFAULT', 'RISK_MODE', 'SELECT_ORTS', 'WORKSTATION_VIEW_MODE'. */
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

/* ---- Placement step inside the mode (07 §5.4, v0.7) ---- */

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

/** "Add workstation" | "Change position" | "Not placed" — for logging/display only. */
export type PlacementEntry = 'add' | 'move' | 'unplaced';

/** Payload of `VISUALIZATION_PLACEMENT_START`. */
export interface PlacementRequest {
  sessionId: string;
  /** `WORKSTATION_PLACEMENT_PROVIDER_ID`. */
  providerId: string;
  /** `WORKSTATION_VIEW_MODE`; V rejects with 'wrongMode' when its statusMode differs. */
  viewMode: string;
  entry: PlacementEntry;
  /** label: text or translation key (V calls `$translate`). id null = new workstation. */
  subject: { id: string | null; label: string };
  /** Only with 'move'. */
  current: PlacementCurrent | null;
  /** Translation key of the confirm button (`WORKSTATION_PLACEMENT_CONFIRM_LABEL`). */
  confirmLabel: string;
  /** = `Workstation.HallLabels`, so the banner formats like 07 §3.5. */
  hallLabels?: Record<string, string>;
  floorLabels?: Record<string, Record<string, string>>;
}

export type PlacementRejectReason = 'busy' | 'wrongMode' | 'noDrawing' | 'notActive' | 'invalid';

export type PlacementEndReason = 'confirmed' | 'cancelled' | 'cancelledByProvider' | 'modeLeft' | 'left' | 'unmounted' | 'connectionLost' | 'error';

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

/** Where the window is shown: Settings > Workstations, or as form on the map in the mode (07 §5.7 `context`). */
export type WorkstationWindowContext = 'settings' | 'map';

/** The window's form fields (07 §8 `form`). */
export interface WorkstationFormState {
  Code: string;
  Name: string;
  TypeId: string;
  Status: WorkstationStatus;
  Active: boolean;
  Position: WorkstationPosition | null;
  Description: string;
  Responsible: string;
  Notes: string;
}

/**
 * How a provider session ended: V's `PlacementEndReason`, or one of the provider-side outcomes
 * 'rejected' (REJECTED), 'startTimeout' (no STARTED/REJECTED within 5 s ⇒ CANCEL sent),
 * 'forbidden' (permission of the entry missing when beginning).
 */
export type PlacementClientEndReason = PlacementEndReason | 'rejected' | 'startTimeout' | 'forbidden';

/** Form content kept while the form is hidden for "Change position" (07 §8, ADR-015, BR-34). In memory only (A-36). */
export interface PlacementDraft {
  draftId: string;
  sessionId: string;
  /** '' = new workstation ("Add workstation"). */
  workstationId: string;
  form: WorkstationFormState;
  /** Loaded record; its Version is the ExpectedVersion when saving. */
  detail: WorkstationDetail | null;
  saveToken: string | null;
  saveSignature: string;
  dirty: boolean;
}
