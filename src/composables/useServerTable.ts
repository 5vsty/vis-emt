import { computed, getCurrentInstance, onMounted, onUnmounted, ref, watch, type Ref } from 'vue';
import { store } from '@fsdev/pluginapi';
import { getEventBus } from '@fsdev/eventbus/eventBus.js';
import { v4 as uuidv4 } from 'uuid';
import type { FlexTableColumn, FlexTableDateRange, FlexTableFilters, FlexTableNumberRange, FlexTableRow, FlexTableSort } from '@fsdev/table8';

/**
 * SPIKE table 8: FlexTable 8 (`filterMode`/`sortMode` "external") on the server tables the backend already serves for table 7
 * (ManualDictTable `TABLES.*`), so the backend needs no new request. Same messages as `@fsdev/table` 7.2 (`src/Table.vue`):
 *   out: funcRequestEntries (QueryId, StartIndex/EndIndex 1-based, Filters, DefinedFilters, Sorter, Language), funcStopUpdates on leave;
 *   in:  EVENT_TABLE3_BACKEND_RESPONSE with funcQueryCompleted (TotalAvailableResults, FilterValues) / funcQueryDenied / funcDurationWarning;
 *   rows: objectStore `getObject(modelId).Rows['Index<n>']` = object id, `getObject(objectId)` = the row; the backend keeps both up to date.
 * FlexTable 8 has no virtual paging, so one range of `maxRows` rows is asked for.
 */

const TABLE3_MESSAGE_ID = '6e66699f-b266-4989-bbdc-4a4fc40a05df';
const GUID_EMPTY = '00000000-0000-0000-0000-000000000000';
const EVENT_TABLE3_BACKEND_RESPONSE = 'EVENT_TABLE3_BACKEND_RESPONSE';
const CONFIGURATOR_CONNECTION_STATE_EVENT = 'CONFIGURATOR_CONNECTION_STATE_EVENT';
const DEFAULT_MAX_ROWS = 1000;
const REQUEST_DEBOUNCE_MS = 150;

type ServerFilter = { FilterType: 'ConcreteValues'; ColumnName: string; Values: string[] } | { FilterType: 'Range'; ColumnName: string; MinValue: number | null; MaxValue: number | null } | { FilterType: 'Search'; Value: string };

export interface ServerTableOptions {
  /** Id of the server table (ManualDictTable) of the backend. */
  modelId: string;
  /** Field of a row that gets the object id (the key of the ManualDictTable). */
  rowKey: string;
  /** Columns of the FlexTable: `key` is the server column, `sortKey` and `filterKey` override it for sorting and filtering. */
  columns: Ref<FlexTableColumn[]>;
  filters: Ref<FlexTableFilters>;
  sort: Ref<FlexTableSort | null>;
  query: Ref<string>;
  maxRows?: number;
}

function isDateRange(value: unknown): value is FlexTableDateRange {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && ('from' in value || 'to' in value || 'fromTime' in value || 'toTime' in value);
}

function isNumberRange(value: unknown): value is FlexTableNumberRange {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && ('min' in value || 'max' in value);
}

/** A date (and time) of the date filter as local epoch milliseconds, the unit of the server columns; the end of the range includes its whole minute/day. */
function epoch(date: string | undefined, time: string | undefined, end: boolean): number | null {
  if (date === undefined || date === '') {
    return null;
  }
  const value = new Date(`${date}T${time !== undefined && time !== '' ? time : end ? '23:59' : '00:00'}`).getTime();
  return Number.isNaN(value) ? null : end ? value + 59_999 : value;
}

export function useServerTable(options: ServerTableOptions) {
  const maxRows = options.maxRows ?? DEFAULT_MAX_ROWS;
  const instance = getCurrentInstance();
  const language = () => (instance?.appContext.config.globalProperties.$getLocale as (() => string) | undefined)?.() ?? '';

  const total = ref(0);
  const loading = ref(false);
  const error = ref<string | null>(null);
  /** All values of a column the backend reports for the filter lists (`FilterValues`), also those outside the loaded rows. */
  const filterValues = ref<Record<string, string[]>>({});
  let currentQueryId: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const getObject = (id: string) => (store.getters['objectStore/getObject'] as (objectId: string) => Record<string, unknown> | undefined)(id);

  const columnOf = (key: string) => options.columns.value.find((column) => column.key === key);

  function serverFilters(): ServerFilter[] {
    const result: ServerFilter[] = [];
    const search = options.query.value.trim();
    if (search !== '') {
      result.push({ FilterType: 'Search', Value: search });
    }
    for (const [key, value] of Object.entries(options.filters.value)) {
      const columnName = columnOf(key)?.filterKey ?? key;
      if (Array.isArray(value)) {
        if (value.length > 0) {
          result.push({ FilterType: 'ConcreteValues', ColumnName: columnName, Values: value.map(String) });
        }
      } else if (isDateRange(value)) {
        const min = epoch(value.from, value.fromTime, false);
        const max = epoch(value.to, value.toTime, true);
        if (min !== null || max !== null) {
          result.push({ FilterType: 'Range', ColumnName: columnName, MinValue: min, MaxValue: max });
        }
      } else if (isNumberRange(value) && ((value.min ?? null) !== null || (value.max ?? null) !== null)) {
        result.push({ FilterType: 'Range', ColumnName: columnName, MinValue: value.min ?? null, MaxValue: value.max ?? null });
      }
    }
    return result;
  }

  /** The columns whose values the backend reports in FilterValues (table 7: every list filter); dates are ranges. */
  function definedFilters() {
    return options.columns.value.filter((column) => column.kind !== 'actions').map((column) => ({ FilterType: column.kind === 'date' ? 'DateTimePicker' : 'ConcreteValues', ColumnName: column.filterKey ?? column.key }));
  }

  function sorter() {
    const sort = options.sort.value;
    if (sort === null || sort.dir === null) {
      return undefined;
    }
    return { ColumnName: columnOf(sort.key)?.sortKey ?? sort.key, Direction: sort.dir === 'asc' ? 'Ascending' : 'Descending' };
  }

  function addMessage(message: Record<string, unknown>) {
    store.commit('objectStore/addMessage', [message]);
  }

  function request() {
    currentQueryId = uuidv4();
    loading.value = true;
    error.value = null;
    addMessage({
      ID: TABLE3_MESSAGE_ID,
      funcRequestEntries: options.modelId,
      QueryId: currentQueryId,
      Language: language(),
      StartIndex: 1,
      EndIndex: maxRows,
      Filters: serverFilters(),
      DefinedFilters: definedFilters(),
      Sorter: sorter(),
    });
  }

  function scheduleRequest() {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
    timer = setTimeout(() => {
      timer = undefined;
      request();
    }, REQUEST_DEBOUNCE_MS);
  }

  /** A completion with the empty query id is an update pushed by the backend (a row was added or removed). */
  function onBackendResponse(event?: Record<string, unknown>) {
    if (event === undefined || typeof event.QueryId !== 'string') {
      return;
    }
    const ours = (modelId: unknown, allowPush: boolean) => modelId === options.modelId && (event.QueryId === currentQueryId || (allowPush && event.QueryId === GUID_EMPTY));
    if ('funcQueryCompleted' in event && ours(event.funcQueryCompleted, true)) {
      if (typeof event.TotalAvailableResults === 'number') {
        total.value = event.TotalAvailableResults;
      }
      const values = event.FilterValues as Record<string, { Values?: unknown[] }> | undefined;
      if (values !== undefined && values !== null) {
        filterValues.value = Object.fromEntries(Object.entries(values).map(([column, entry]) => [column, (entry?.Values ?? []).map(String)]));
      }
      loading.value = false;
    } else if ('funcQueryDenied' in event && ours(event.funcQueryDenied, false)) {
      loading.value = false;
      error.value = 'Denied';
    } else if ('funcDurationWarning' in event && ours(event.funcDurationWarning, false)) {
      loading.value = false;
      error.value = 'Timeout';
    }
  }

  const rows = computed<FlexTableRow[]>(() => {
    const table = getObject(options.modelId) as { Rows?: Record<string, string> } | undefined;
    const index = table?.Rows ?? {};
    const result: FlexTableRow[] = [];
    const count = Math.min(total.value, maxRows);
    for (let i = 1; i <= count; i++) {
      const objectId = index[`Index${i}`];
      const row = objectId === undefined ? undefined : getObject(objectId);
      if (objectId !== undefined && row !== undefined) {
        result.push({ ...row, [options.rowKey]: objectId });
      }
    }
    return result;
  });

  watch([options.filters, options.sort, options.query], scheduleRequest, { deep: true });

  onMounted(() => {
    getEventBus().on(EVENT_TABLE3_BACKEND_RESPONSE, onBackendResponse);
    getEventBus().on(CONFIGURATOR_CONNECTION_STATE_EVENT, request);
    request();
  });

  onUnmounted(() => {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
    getEventBus().off(EVENT_TABLE3_BACKEND_RESPONSE, onBackendResponse);
    getEventBus().off(CONFIGURATOR_CONNECTION_STATE_EVENT, request);
    addMessage({ ID: TABLE3_MESSAGE_ID, funcStopUpdates: options.modelId });
  });

  return { rows, total, loading, error, filterValues, reload: request };
}
