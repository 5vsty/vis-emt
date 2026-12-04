import { getEventBus } from '@fsdev/eventbus/eventBus.js';
import { store } from '@fsdev/pluginapi';
import type { FlexTableColumn, FlexTableRow } from '@fsdev/table';
import { ADAPTIVE_WINDOW, EMT_PERMISSIONS, SEVERITIES, STATUSES, WEBAPPLICATION_EVENTS } from '@/constants';
import type { ErrorSummary, HasAccessFn } from '@/types';
import { formatDateTime } from '@/utils/format';

/**
 * Shared by the error list and the "my errors" table of the report page: both tables have the columns of the backend's
 * ErrorListTable (07 §2.4), and a row's object id is the error id.
 */

/** The text of a cell; empty values give a dash. */
export function errorCellText(value: unknown, keySelector: string, translate: (key: string) => string): string {
  if (value === undefined || value === null || value === '') {
    return '-';
  }
  switch (keySelector) {
    case 'ReportedAt':
      return formatDateTime(Number(value));
    case 'Status':
      return translate('EMT_STATUS_' + String(value));
    case 'Severity':
      return translate('EMT_SEVERITY_' + String(value));
    default:
      return String(value);
  }
}

/**
 * The columns of the error table (`FlexTable`): every column can be sorted and filtered. Dates by a range, everything else by a selection of the
 * values the rows have; status and severity show the translated names, the rows carry the wire values.
 */
export function errorTableColumns(translate: (key: string) => string): FlexTableColumn[] {
  return [
    // the error number is sorted by its numeric part
    { key: 'ErrorNumber', label: translate('EMT_COL_ERROR_NUMBER'), sortKey: 'Number', sortable: true, filterable: true },
    // the cell shows the formatted time; sort and the date range filter use the epoch (sort) and the ISO text (filter) of the row
    { key: 'ReportedAt', label: translate('EMT_COL_REPORTED_AT'), sortable: true, filterable: true, filterType: 'date', filterKey: 'ReportedAtIso' },
    { key: 'LocationPath', label: translate('EMT_COL_LOCATION'), sortable: true, filterable: true },
    { key: 'ErrorCode', label: translate('EMT_COL_ERROR_CODE'), sortable: true, filterable: true },
    { key: 'CodeTitle', label: translate('EMT_COL_CODE_TITLE'), sortable: true, filterable: true },
    { key: 'Severity', label: translate('EMT_COL_SEVERITY'), sortable: true, filterable: true, options: SEVERITIES.map((value) => ({ value, label: translate('EMT_SEVERITY_' + value) })) },
    { key: 'Status', label: translate('EMT_COL_STATUS'), sortable: true, filterable: true, options: STATUSES.map((value) => ({ value, label: translate('EMT_STATUS_' + value) })) },
    { key: 'TicketNumber', label: translate('EMT_COL_TICKET'), sortable: true, filterable: true },
    { key: 'ReporterName', label: translate('EMT_COL_REPORTER'), sortable: true, filterable: true },
  ];
}

/** An error of the backend as a row of the error table: the ISO text of the report time is what the date range filter reads. */
export function errorTableRow(error: ErrorSummary): FlexTableRow {
  return { ...error, ReportedAtIso: error.ReportedAt ? new Date(error.ReportedAt).toISOString() : '' };
}

/**
 * Opens the error detail window; readOnly is the reporter's view (only cancel).
 * The shell shows `headerTitle` in the header of the right sheet (translated there; a text that is no key stays as it is) and cannot change it
 * after the window is open, so the title is what the caller knows now: the name of the problem, or else "Error".
 */
export function openErrorDetail(errorId: string, readOnly = false, title = '') {
  getEventBus().emit(WEBAPPLICATION_EVENTS.EVENT_ADAPTIVE_WINDOW, {
    PageType: 'adaptive',
    Id: ADAPTIVE_WINDOW.ERROR_DETAIL,
    Options: { errorId, readOnly, headerTitle: title || 'EMT_DETAIL' },
    Position: 'right',
    Size: 'middle',
  });
}

/**
 * The "Open" button of a notification: opens the error. Somebody who may manage errors gets the full detail, everybody else (the reporter)
 * the read only one; what a user may see is decided by the backend when the detail is asked for.
 */
export function openErrorFromNotification(errorId: string) {
  const hasAccess = store.getters['accessControl/hasAccess'] as HasAccessFn | undefined;
  const canManage = typeof hasAccess === 'function' && hasAccess('customizable', EMT_PERMISSIONS.MODULE_ID, EMT_PERMISSIONS.SCOPE_ID, EMT_PERMISSIONS.PERMISSIONS.MANAGE_ERRORS);
  openErrorDetail(errorId, !canManage);
}

export function closeRightWindows() {
  getEventBus().emit(WEBAPPLICATION_EVENTS.EVENT_CLOSE_ALL_ADAPTIVE_WINDOWS, { Position: 'right' });
}
