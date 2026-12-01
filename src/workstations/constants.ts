/**
 * Workstations (FEATURE-2026-002). Ids and names are the contract of 07 §1–§5.7 (v0.7); the backend owner is
 * MOD/mod-emt `src/Emt/Workstations/WorkstationConstants.cs`, the eventbus owner is VIS/visualization
 * `js/constants.js`, the shell events belong to VIS/WebApplication. Keep the strings identical on all sides.
 */

/** Workstation messages travel with the EMT GUID (07 §1). */
export const WORKSTATION_MESSAGE_ID = '33d46b35-cf3a-4ab4-aa07-d3f58cfe5d7f';

export const WORKSTATION_STORE_KEY = 'plugins.emt.workstationStore';

export const WORKSTATION_PERMISSIONS = {
  MODULE_ID: '33d46b35-cf3a-4ab4-aa07-d3f58cfe5d7f',
  SCOPE_ID: 'c49b8c1b-b9c9-450a-83a6-267bab01fde2',
  PERMISSIONS: {
    READ: 'Read-Workstations',
    CREATE: 'Create-Workstations',
    EDIT: 'Edit-Workstations',
    DELETE: 'Delete-Workstations',
  },
} as const;

export type WorkstationPermission = (typeof WORKSTATION_PERMISSIONS.PERMISSIONS)[keyof typeof WORKSTATION_PERMISSIONS.PERMISSIONS];

export const WORKSTATION_TABLE_MODEL_ID = '8a008fdb-f5ab-4089-8157-a9a274413a14';

export const WORKSTATION_MENU = {
  /** Settings > Data Management, shared with Device Types (VIS/device-manager). */
  DATA_MANAGER: '58756581-1faa-46f8-87d8-ddbbab38f065',
  WORKSTATIONS: '586763bf-7b17-4fdb-a30a-073fbe16f9a6',
  PRIORITY: 6,
} as const;

export const WORKSTATION_COMPONENT = {
  MANAGER: '15bcf0c2-281c-4956-9c96-0d13a1e53366',
  WINDOW: '45e3c251-4f13-4246-86e7-7472481451a7',
} as const;

/** Adaptive window of the Settings window and of the form in the mode (07 §1). */
export const WORKSTATION_ADAPTIVE_WINDOW = 'b950a841-0a8a-49c0-9524-6d2f88efb66b';

export const WORKSTATION_MARKER_LAYER_ID = '6c3043e3-f8aa-4a12-8a2f-27c58a50ccf8';

/** Marker of the point picked for the open form, not saved yet (new workstation or changed position); not clickable. */
export const WORKSTATION_PENDING_MARKER_ID = 'workstation-pending-position';

/** Colour of the pending marker (differs from the status colours). */
export const WORKSTATION_PENDING_MARKER_COLOR = '#D32F2F';

/** Menu key of the Visualization page (`LocationOverview`), target of `EVENT_PAGE_SWITCH` from Settings. */
export const WORKSTATION_VISUALIZATION_PAGE_KEY = 'MENU_LOCATION_OVERVIEW';

/* ---- View mode "Workstation" (07 §1, §5.6; registered by vis-emt through `FacilityViewerConfigStore.addViewMode`) ---- */

/** `ViewMode.name`, `MarkerLayer.viewMode`, `PlacementRequest.viewMode`, URL query `viewMode`; also the translation key of the mode name. */
export const WORKSTATION_VIEW_MODE = 'WORKSTATION_VIEW_MODE';

/** `ViewMode.subModes[0].name`, URL query `subMode`. */
export const WORKSTATION_VIEW_SUBMODE = 'WORKSTATION_VIEW_SUBMODE';

/** Mode and sub-mode icon (shell icon font, 07 §5.6). */
export const WORKSTATION_VIEW_MODE_ICON = 'icon-location_ico';

/** Same as Standard (Bosch status, 05 F9): the status subscription does not change when entering/leaving the mode. */
export const WORKSTATION_VIEW_MODE_REQUESTED_MODULE_IDS: readonly string[] = ['4b7c6554-fa36-4225-8555-80f355ec38fc'];

/** Neutral status class of the sub-mode (Q-27, precedent Instructions); fallback '' if spike S-4a (b) shows it is not neutral. */
export const WORKSTATION_VIEW_MODE_STATUS_CLASS = 'maintenance-0';

/**
 * Action buttons of the mode (07 §5.6); `name` and the optional `title` are translation keys. Icon = the monitor
 * glyph of the markers. `showInViewModeMenu`: also shown in the header of the view mode menu (Visualization).
 * No "Not placed" button: a position is required for every workstation.
 */
export const WORKSTATION_ACTION_BUTTONS = {
  ADD: { name: 'WORKSTATION_MODE_ADD', icon: 'icon-monitor', title: 'WORKSTATION_MODE_ADD', showInViewModeMenu: true },
} as const;

/** Standard mode of the shell (`STATUS_MODE.DEFAULT`), target of `CHANGE_MODE` when the conditions are lost (05 ADR-012 (7)). */
export const WORKSTATION_DEFAULT_VIEW_MODE = 'DEFAULT';

/** Translation keys sent with the marker layer (07 §5.1 `label`, `hints`, `notice`). */
export const WORKSTATION_MARKER_LAYER_KEYS = {
  /** `label`: the mode name. */
  LABEL: 'WORKSTATION_VIEW_MODE',
  /** `hints.zoomIn`: shown in the mode at zoom 7/6/5 (A-45). */
  ZOOM_HINT: 'WORKSTATION_MODE_ZOOM_HINT',
  /** `notice`: workstation data unavailable (NFR-06). */
  DATA_UNAVAILABLE: 'WORKSTATION_DATA_UNAVAILABLE',
} as const;

/** Store changes are sent as one SET after this delay (07 §5.1 "gộp 250 ms", NFR-03). */
export const WORKSTATION_MARKER_COALESCE_MS = 250;

/* ---- Placement step inside the mode (07 §5.4, v0.7) ---- */

/** `providerId` of every `VISUALIZATION_PLACEMENT_START` sent by vis-emt (07 §1). */
export const WORKSTATION_PLACEMENT_PROVIDER_ID = 'emt.workstation';

/**
 * Same strings as `PLACEMENT_EVENTS` in VIS/visualization `js/constants.js` (07 §5.4, 6 events).
 * V = Visualization (`LocationOverview`), P = provider (vis-emt). `sessionId` correlates one session.
 */
export const PLACEMENT_EVENTS = {
  /** P → V `PlacementRequest`. */
  START: 'VISUALIZATION_PLACEMENT_START',
  /** V → P `{ sessionId }`. */
  STARTED: 'VISUALIZATION_PLACEMENT_STARTED',
  /** V → P `{ sessionId, reason }`. */
  REJECTED: 'VISUALIZATION_PLACEMENT_REJECTED',
  /** V → P `{ sessionId, position }`, once per session, right before ENDED 'confirmed'. */
  CONFIRMED: 'VISUALIZATION_PLACEMENT_CONFIRMED',
  /** P → V `{ sessionId }`. */
  CANCEL: 'VISUALIZATION_PLACEMENT_CANCEL',
  /** V → P `{ sessionId, reason, position? }`, exactly once per session. */
  ENDED: 'VISUALIZATION_PLACEMENT_ENDED',
} as const;

/** Translation key of the banner's confirm button, sent as `confirmLabel` ("Use this point", A-30). */
export const WORKSTATION_PLACEMENT_CONFIRM_LABEL = 'WORKSTATION_PLACEMENT_USE_POINT';

/** `subject.label` of "Add workstation" (07 §5.4; V translates it). */
export const WORKSTATION_NEW_SUBJECT_KEY = 'WORKSTATION_NEW_SUBJECT';

/** Provider timings (07 §5.4 "Quy tắc P"). */
export const WORKSTATION_PLACEMENT_TIMING = {
  /** START without STARTED/REJECTED within this time ⇒ treated as rejected, CANCEL is sent. */
  START_ACK_TIMEOUT_MS: 5000,
} as const;

/** Same strings as `MARKER_LAYER_EVENTS` in VIS/visualization `js/constants.js` (07 §5.1, §5.2). */
export const MARKER_LAYER_EVENTS = {
  REQUEST: 'VISUALIZATION_MARKER_LAYER_REQUEST',
  SET: 'VISUALIZATION_MARKER_LAYER_SET',
  REMOVE: 'VISUALIZATION_MARKER_LAYER_REMOVE',
  /** V → P `{ layerId, markerId }`, only for interactive layers in their view mode (07 §5.1, v0.7). */
  MARKER_CLICKED: 'VISUALIZATION_MARKER_CLICKED',
  HALL_CATALOG_REQUEST: 'VISUALIZATION_HALL_CATALOG_REQUEST',
  HALL_CATALOG: 'VISUALIZATION_HALL_CATALOG',
} as const;

/** Same strings as `MAP_CONTEXT_EVENTS` in VIS/visualization `js/constants.js` (07 §5.3, v0.7). */
export const MAP_CONTEXT_EVENTS = {
  /** P → V `{}`. */
  REQUEST: 'VISUALIZATION_MAP_CONTEXT_REQUEST',
  /** V → P `MapContext`. */
  CONTEXT: 'VISUALIZATION_MAP_CONTEXT',
} as const;

/**
 * Shell events (07 §5.7; same values as WebApplication `utils/eventBusses/constants.js` and
 * `components/bosch/Constants.js`; not imported to keep this folder self-contained).
 */
export const WORKSTATION_HOST_EVENTS = {
  EVENT_ADAPTIVE_WINDOW: 'EVENT_ADAPTIVE_WINDOW',
  /** Shell constant `EVENT_CLOSE_ALL_ADAPTIVE_WINDOWS`, string `CLOSE_EVENT_ALL_ADAPTIVE_WINDOWS` (07 §5.7). */
  EVENT_CLOSE_ALL_ADAPTIVE_WINDOWS: 'CLOSE_EVENT_ALL_ADAPTIVE_WINDOWS',
  EVENT_ADD_MODULE_TRANSLATIONS: 'EVENT_ADD_MODULE_TRANSLATIONS',
  /** `BOSCH_MODE_EVENTS.CHANGE_MODE`, payload = mode name; `ViewModeContainer.handleModeChange` still checks the permission. */
  CHANGE_MODE: 'CHANGE_MODE',
  /** Shell page switch (`AML_EVENTBUS_EVENTS.EVENT_PAGE_SWITCH`): `{ PageType, key, options }`. */
  EVENT_PAGE_SWITCH: 'EVENT_PAGE_SWITCH',
  /** Payload is the new state string, e.g. 'CONNECTED' (WebApplication `store/modules/connectionState.js`). */
  CONFIGURATOR_CONNECTION_STATE_EVENT: 'CONFIGURATOR_CONNECTION_STATE_EVENT',
  CONNECTED: 'CONNECTED',
} as const;

export const WORKSTATION_STATUSES = ['Running', 'Stopped', 'Maintenance'] as const;

/** Status colours of the markers and the table badge (05 § Frontend; final choice at UI review, NFR-09). */
export const WORKSTATION_STATUS_COLORS: Record<(typeof WORKSTATION_STATUSES)[number], string> = {
  Running: '#00897B',
  Maintenance: '#1E63B4',
  Stopped: '#616161',
};

/** Field limits, same as the server rules (07 §3.3). */
export const WORKSTATION_LIMITS = {
  CODE_PATTERN: /^[A-Za-z0-9_-]{1,20}$/,
  NAME_MAX: 100,
  DESCRIPTION_MAX: 1000,
  RESPONSIBLE_MAX: 100,
  NOTES_MAX: 2000,
} as const;

/** Request timeout in milliseconds; a request without answer resolves as Reason Unavailable. */
export const WORKSTATION_REQUEST_TIMEOUT_MS = 15000;
