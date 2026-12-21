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

/** Adaptive window of the Settings window and of the form on the map (07 §1). */
export const WORKSTATION_ADAPTIVE_WINDOW = 'b950a841-0a8a-49c0-9524-6d2f88efb66b';

export const WORKSTATION_MARKER_LAYER_ID = '6c3043e3-f8aa-4a12-8a2f-27c58a50ccf8';

/** Marker of the point picked for the open form, not saved yet (new workstation or changed position); not clickable. */
export const WORKSTATION_PENDING_MARKER_ID = 'workstation-pending-position';

/**
 * Colour of the stored workstation markers: branding colour of the host (`--button-brand`, WebApplication
 * flexcontrol.css). A CSS value — MarkerLayer of the Visualization binds it via `style`, so `var()` resolves.
 */
export const WORKSTATION_MARKER_COLOR = 'var(--button-brand, #83bb26)';

/** Colour of the pending marker (differs from the colour of the stored markers). */
export const WORKSTATION_PENDING_MARKER_COLOR = '#D32F2F';

/** Menu key of the Visualization page (`LocationOverview`), target of `EVENT_PAGE_SWITCH` from Settings. */
export const WORKSTATION_VISUALIZATION_PAGE_KEY = 'MENU_LOCATION_OVERVIEW';

/* ---- Map mode of the workstations (07 §5.6; since 2026-12-11 no own view mode: the workstations live in Standard) ---- */

/**
 * Standard mode of the shell (`STATUS_MODE.DEFAULT`): `MarkerLayer.viewMode` and `PlacementRequest.viewMode`
 * (Visualization draws the markers and runs the placement step only in this mode), target of `CHANGE_MODE` when
 * Settings opens the map while another mode is shown.
 */
export const WORKSTATION_MAP_VIEW_MODE = 'DEFAULT';

/** Translation key of the marker layer `label` and of the title of the notices (the feature name). */
export const WORKSTATION_MARKER_LAYER_LABEL = 'WORKSTATION_VIEW_MODE';

/** Store changes are sent as one SET after this delay (07 §5.1 "gộp 250 ms", NFR-03). */
export const WORKSTATION_MARKER_COALESCE_MS = 250;

/* ---- Placement step on the map, in Standard (07 §5.4) ---- */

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

/** Save button of the banner, sent as `saveLabel` (only "Open in Visualization" of an existing workstation). */
export const WORKSTATION_PLACEMENT_SAVE_LABEL = 'WORKSTATION_SAVE_POSITION';

/** Instruction of the banner, sent as `hintLabel`: no point picked yet / a picked point of an existing workstation is not saved yet. */
export const WORKSTATION_PLACEMENT_HINT_LABEL = 'WORKSTATION_PLACEMENT_CLICK_HINT';
export const WORKSTATION_PLACEMENT_PICKED_HINT_LABEL = 'WORKSTATION_PLACEMENT_PICKED_HINT';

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
  /** V → P `{ layerId, markerId }`, only for interactive layers (the workstation layer is not interactive: not used). */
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

/** Same string as `MAP_FOCUS_EVENTS` in VIS/visualization `js/constants.js`. */
export const MAP_FOCUS_EVENTS = {
  /** P → V `{ position: { x, y, z, hall, floor } }`: bring the position into view (only while LocationOverview is active). */
  FOCUS: 'VISUALIZATION_MAP_FOCUS',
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
  /** Shell `TOAST_EVENTS.EVENT_SHOW_TOAST`: `{ variant, title, message?, duration? }`, title/message are translation keys. */
  EVENT_SHOW_TOAST: 'EVENT_SHOW_TOAST',
} as const;

/** Field limits, same as the server rules (07 §3.3). */
export const WORKSTATION_LIMITS = {
  NAME_MAX: 100,
  DESCRIPTION_MAX: 1000,
  ERROR_CODES_MAX: 8,
} as const;

/**
 * Types of a workstation (FEATURE-2026-007, 07 §1): the same list in the same order as `WorkstationConstants.Types.ALL` of mod-emt.
 * Only an EMT workstation has error codes, a template and an account (05 ADR-05). A new type is a release of both repos.
 */
export const WORKSTATION_TYPES = ['EMT', 'Instructions', 'DeviceManager', 'Notifications'] as const;

export type WorkstationType = (typeof WORKSTATION_TYPES)[number];

/** The type of a workstation saved before there were types, and the type a new workstation starts with. */
export const WORKSTATION_TYPE_EMT: WorkstationType = 'EMT';

/** Limits of a template of error codes, same as the server rules (07 §3, `WorkstationConstants` of mod-emt). */
export const WORKSTATION_TEMPLATE_LIMITS = {
  NAME_MAX: 100,
  ERROR_CODES_MIN: 1,
  ERROR_CODES_MAX: 8,
} as const;

/** Request timeout in milliseconds; a request without answer resolves as Reason Unavailable. */
export const WORKSTATION_REQUEST_TIMEOUT_MS = 15000;

/**
 * The account of a workstation (FEATURE-2026-006): created in UserManager when the workstation is created, and granted the EMT
 * permission Report-Errors. Values of MOD/user-manager `UserManager/Constants.cs` and of the EMT permissions.json; the window sends
 * the messages of UserManager itself (the EMT backend cannot reach another module through FES).
 */
export const WORKSTATION_ACCOUNT = {
  /** Message ID of UserManager (`USER_MANAGER_ID`). */
  USER_MANAGER_MESSAGE_ID: 'f8eb4881-921f-4899-b30f-4df65ebcca93',
  /** A login with no name: the account of a workstation is not a person. */
  ACCOUNT_TYPE: 'UserLoginOnly',
  /** Module and scope of the EMT permissions (not the scope of the workstation permissions). */
  EMT_MODULE_ID: '33d46b35-cf3a-4ab4-aa07-d3f58cfe5d7f',
  EMT_SCOPE_ID: 'b3c5933c-a4c0-4bdc-ba61-518f6041a89b',
  REPORTER_PERMISSION: 'Report-Errors',
  /** UserManager answers funcAddUser only when the account was created; no answer in this time = refused or not running. */
  CREATE_TIMEOUT_MS: 10000,
  /** The EMT backend may not have read the new user from ILP yet: the assignment is sent again this often, after this pause. */
  ASSIGN_ATTEMPTS: 5,
  ASSIGN_RETRY_MS: 600,
  /**
   * Password of every new workstation account (login = code of the workstation). Fixed on purpose (decision of 2026-12-11); change it
   * here. The password of an account is changed in UserManager.
   */
  DEFAULT_PASSWORD: '123456',
} as const;
