<template>
  <div class="emt-page">
    <FlexTable
      class="emt-table"
      :columns="columns"
      :rows="rows"
      row-key="ErrorId"
      header="inline"
      scroll="overlay"
      search
      v-model:query="query"
      filter-mode="external"
      sort-mode="external"
      :tools="['refresh']"
      :loading="loading"
      :error="loadError"
      v-model:filters="filters"
      v-model:sort="sort"
      :row-status="rowStatus"
      :status-labels="statusLabels"
      status-field="Status"
      :row-actions="rowActions"
      @open="openRow"
      @row-action="onRowAction"
      @tool="onTool"
      @retry="reload"
    >
      <template #cell-ReportedAt="{ row }">{{ errorCellText(row.ReportedAt, 'ReportedAt', translate) }}</template>
      <template #cell-Severity="{ row }">{{ errorCellText(row.Severity, 'Severity', translate) }}</template>
    </FlexTable>

    <!-- Asks once before an error is deleted for good; the cancel button has the focus first. -->
    <FlexModal
      as-confirm
      confirm-variant="error"
      :open="confirmDelete.open.value"
      :title="translate('EMT_DELETE')"
      :message="confirmDelete.message.value"
      :confirm-label="translate('EMT_DELETE')"
      :cancel-label="translate('EMT_CANCEL')"
      @confirm="confirmDelete.confirm"
      @close="confirmDelete.cancel"
    />
  </div>
</template>

<script setup lang="ts">
/**
 * SPIKE table 8 (8.0.1-table-ai-component.1): the rows come from the server table ERROR_LIST of the backend, the same one table 7 used
 * (useServerTable, filter and sort on the server, `filterMode`/`sortMode` "external"); the backend keeps the rows up to date by itself.
 */
import { computed, ref } from 'vue';
import { FlexModal } from '@fsdev/overlay';
import { FlexTable, type FlexTableColumn, type FlexTableFilters, type FlexTableRow, type FlexTableRowAction, type FlexTableSort } from '@fsdev/table8';
import { OPEN_STATUSES, SEVERITIES, STATUSES, TABLES } from '@/constants';
import { useTranslate } from '@/utils/format';
import { statusTone } from '@/utils/statusTone';
import { closeRightWindows, errorCellText, openErrorDetail } from '@/utils/errorTable';
import { useConfirmDelete } from '@/composables/useConfirmDelete';
import { useServerTable } from '@/composables/useServerTable';
import { canCreateTicket, canOfferTicket, createTicketForErrorId } from '@/utils/ticketing';

const translate = useTranslate();
const confirmDelete = useConfirmDelete();

/** Only unfinished errors are shown at first (FR-18); the user changes it in the status filter like any other filter. */
const filters = ref<FlexTableFilters>({ Status: [...OPEN_STATUSES] });
const sort = ref<FlexTableSort | null>({ key: 'ReportedAt', dir: 'desc' });
const query = ref('');

/** The text columns list every value the backend reports for them (FilterValues), not only those of the loaded rows (table M6). */
function serverOptions(key: string) {
  return filterValues.value[key] ?? [];
}

const columns = computed<FlexTableColumn[]>(() => [
  { key: 'ErrorNumber', label: translate('EMT_COL_ERROR_NUMBER'), sortKey: 'Number', options: serverOptions('ErrorNumber') },
  { key: 'ReportedAt', label: translate('EMT_COL_REPORTED_AT'), kind: 'date' },
  { key: 'LocationPath', label: translate('EMT_COL_LOCATION'), options: serverOptions('LocationPath') },
  { key: 'ErrorCode', label: translate('EMT_COL_ERROR_CODE'), options: serverOptions('ErrorCode') },
  { key: 'CodeTitle', label: translate('EMT_COL_CODE_TITLE'), options: serverOptions('CodeTitle') },
  { key: 'Severity', label: translate('EMT_COL_SEVERITY'), options: SEVERITIES.map((value) => ({ value, label: translate('EMT_SEVERITY_' + value) })) },
  { key: 'Status', label: translate('EMT_COL_STATUS'), statusTag: true, options: STATUSES.map((value) => ({ value, label: translate('EMT_STATUS_' + value) })) },
  { key: 'TicketNumber', label: translate('EMT_COL_TICKET'), options: serverOptions('TicketNumber') },
  { key: 'ReporterName', label: translate('EMT_COL_REPORTER'), options: serverOptions('ReporterName') },
]);

const { rows, loading, error, filterValues, reload } = useServerTable({ modelId: TABLES.ERROR_LIST, rowKey: 'ErrorId', columns, filters, sort, query });

const loadError = computed(() => (error.value === null ? null : translate('EMT_REASON_' + (error.value === 'Denied' ? 'Forbidden' : 'Unavailable'))));

const statusLabels = computed(() => Object.fromEntries(STATUSES.map((value) => [value, translate('EMT_STATUS_' + value)])));

function rowStatus(row: FlexTableRow): string {
  return statusTone(String(row.Status));
}

function rowActions(row: FlexTableRow): Array<FlexTableRowAction | false> {
  return [
    { id: 'edit', label: translate('EMT_EDIT_ERROR'), icon: 'pencil' },
    canCreateTicket() && canOfferTicket(row) && { id: 'ticket', label: translate('EMT_CREATE_TICKET'), icon: 'ticket_add' },
    { id: 'delete', label: translate('EMT_DELETE'), icon: 'trash' },
  ];
}

function openRow(row: FlexTableRow) {
  openErrorDetail(String(row.ErrorId));
}

/** The row of the event is a copy: only its key is used. */
function onRowAction({ id, row }: { id: string; row: FlexTableRow }) {
  const errorId = String(row.ErrorId);
  switch (id) {
    case 'edit':
      openErrorDetail(errorId);
      break;
    case 'ticket':
      void createTicketForErrorId(errorId);
      break;
    case 'delete':
      confirmDelete.askDeleteError(errorId, closeRightWindows);
      break;
  }
}

function onTool({ id }: { id: string }) {
  if (id === 'refresh') {
    reload();
  }
}
</script>

<style scoped>
/*
 * SPIKE table 8: `isolation: isolate` keeps the z-index of the FlexTable chrome (3) inside the page, so the service status overlay of
 * the shell (HorizonServiceStatus, position fixed, z-index 1, same stacking context #content) stays above the table and can be closed.
 */
.emt-page {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  height: 100%;
  isolation: isolate;
}
.emt-table {
  flex: 1;
  min-height: 0;
}
</style>
