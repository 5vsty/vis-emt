/** The limits of the backend (ChatConstants.Limits); it checks them again. The numbers of the quick messages also stand in the texts CHAT_VALIDATION_TOO_LONG and CHAT_VALIDATION_TOO_MANY. */
export const CHAT_LIMITS = {
  MESSAGE_LENGTH: 1000,
  QUICK_MESSAGE_LENGTH: 50,
  QUICK_MESSAGES: 40,
} as const;

export const CHAT_REQUEST_TIMEOUT_MS = 15000;

/** Several pushes in a row (e.g. many conversations deleted at once) read the list only once. */
export const CHAT_REFRESH_DELAY_MS = 300;

/** Events of the WebApplication (`utils/eventBusses/constants.js` there). */
export const CHAT_HOST_EVENTS = {
  EVENT_ADAPTIVE_WINDOW: 'EVENT_ADAPTIVE_WINDOW',
  /** The string differs from the name there. */
  EVENT_CLOSE_ALL_ADAPTIVE_WINDOWS: 'CLOSE_EVENT_ALL_ADAPTIVE_WINDOWS',
  EVENT_ADD_MODULE_TRANSLATIONS: 'EVENT_ADD_MODULE_TRANSLATIONS',
  CONFIGURATOR_CONNECTION_STATE_EVENT: 'CONFIGURATOR_CONNECTION_STATE_EVENT',
  CONNECTED: 'CONNECTED',
} as const;
