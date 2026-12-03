<template>
  <div class="emt-page">
    <Table
      class="flexlog-table"
      :columns="columns"
      :rowHeight="48"
      :modelId="TABLES.ERROR_LIST"
      :defaultSorting="defaultSorting"
      :defaultFilter="defaultFilter"
      :CSVExport="false"
      scrollTarget="DynamicWindow"
      :selectRowCallback="selectRow"
      :deselectRowCallback="closeRightWindows"
      :deselectBeforeSelect="false"
    >
      <template v-for="slot of slots" :key="slot.keySelector" v-slot:[slot.keySelector]="{ objectId }">
        <div class="table-column">
          <FlexTag v-if="slot.keySelector === 'Status' && getObject(objectId)?.Status" :tone="statusTone(String(getObject(objectId)?.Status))" :text="errorCellText(getObject(objectId)?.Status, 'Status', translate)" />
          <span v-else>{{ errorCellText(getObject(objectId)?.[slot.keySelector], slot.keySelector, translate) }}</span>
        </div>
      </template>

      <template #Button_Column="{ objectId }">
        <div class="table-column btn-column">
          <FlexButton type="Secondary" size="M" :label="false" icon-type="icon-pencil" :title="$translate('EMT_EDIT_ERROR')" :aria-label="$translate('EMT_EDIT_ERROR')" :handle-click="editHandler(objectId)" />
          <FlexButton
            v-if="canCreateTicket() && canOfferTicket(getObject(objectId))"
            type="Secondary"
            size="M"
            :label="false"
            icon-type="icon-ticket_add"
            :title="$translate('EMT_CREATE_TICKET')"
            :aria-label="$translate('EMT_CREATE_TICKET')"
            :handle-click="ticketHandler(objectId)"
          />
          <FlexButton type="Secondary" size="M" :label="false" icon-type="icon-trash" :title="$translate('EMT_DELETE')" :aria-label="$translate('EMT_DELETE')" :handle-click="deleteHandler(objectId)" />
        </div>
      </template>
    </Table>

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
import { computed, type ComputedRef } from 'vue';
import { FlexButton } from '@fsdev/button';
import { FlexModal } from '@fsdev/overlay';
import { FlexTag } from '@fsdev/tag';
import Table, { type Column, type DefaultFilter, type DefaultSorting } from '@fsdev/table';
import { OPEN_STATUSES, TABLES } from '@/constants';
import { mapGetters } from '@/stores/storeLib';
import { useTranslate } from '@/utils/format';
import { statusTone } from '@/utils/statusTone';
import { closeRightWindows, errorCellText, errorColumnFilter, openErrorDetail } from '@/utils/errorTable';
import { useConfirmDelete } from '@/composables/useConfirmDelete';
import { canCreateTicket, canOfferTicket, createTicketForErrorId } from '@/utils/ticketing';

const translate = useTranslate();
const confirmDelete = useConfirmDelete();

const { getObject } = mapGetters<{
  getObject: ComputedRef<(objectId: string) => Record<string, unknown>>;
}>('objectStore');

/** Table columns; the key selectors are the column names published by the backend (07 §2.4). */
const slots = [
  { keySelector: 'ErrorNumber' },
  { keySelector: 'ReportedAt' },
  { keySelector: 'LocationPath' },
  { keySelector: 'ErrorCode' },
  { keySelector: 'CodeTitle' },
  { keySelector: 'Severity' },
  { keySelector: 'Status' },
  { keySelector: 'TicketNumber' },
  { keySelector: 'ReporterName' },
];

/** Every column has a filter; the key selector of the filter is the column of the row (the sorting of the error number uses the numeric one). */
const columns = computed(
  () =>
    [
      { name: 'EMT_COL_ERROR_NUMBER', slotName: 'ErrorNumber', sorting: { keySelector: 'Number' }, filter: errorColumnFilter('ErrorNumber', translate) },
      { name: 'EMT_COL_REPORTED_AT', slotName: 'ReportedAt', sorting: { keySelector: 'ReportedAt' }, filter: errorColumnFilter('ReportedAt', translate) },
      { name: 'EMT_COL_LOCATION', slotName: 'LocationPath', sorting: { keySelector: 'LocationPath' }, filter: errorColumnFilter('LocationPath', translate) },
      { name: 'EMT_COL_ERROR_CODE', slotName: 'ErrorCode', sorting: { keySelector: 'ErrorCode' }, filter: errorColumnFilter('ErrorCode', translate) },
      { name: 'EMT_COL_CODE_TITLE', slotName: 'CodeTitle', sorting: { keySelector: 'CodeTitle' }, filter: errorColumnFilter('CodeTitle', translate) },
      { name: 'EMT_COL_SEVERITY', slotName: 'Severity', sorting: { keySelector: 'Severity' }, filter: errorColumnFilter('Severity', translate) },
      { name: 'EMT_COL_STATUS', slotName: 'Status', sorting: { keySelector: 'Status' }, filter: errorColumnFilter('Status', translate) },
      { name: 'EMT_COL_TICKET', slotName: 'TicketNumber', sorting: { keySelector: 'TicketNumber' }, filter: errorColumnFilter('TicketNumber', translate) },
      { name: 'EMT_COL_REPORTER', slotName: 'ReporterName', sorting: { keySelector: 'ReporterName' }, filter: errorColumnFilter('ReporterName', translate) },
      { name: '', slotName: 'Button_Column', sorting: false },
    ] as Column[],
);

const defaultSorting: DefaultSorting = {
  columnName: 'EMT_COL_REPORTED_AT',
  direction: 'Descending',
};

/**
 * Only unfinished errors are shown at first (FR-18). The column name is the NAME of the column (not its key selector): the table sets the value
 * into the filter of that column, where the user can change it. With the key selector the table would send it as a second, fixed filter of the
 * status next to the one of the user, and the query would fail.
 */
const defaultFilter: DefaultFilter = {
  columnName: 'EMT_COL_STATUS',
  values: [...OPEN_STATUSES],
};

/** @fsdev/table calls this with (objectId, modelId); the row's object id is the error id (ManualDictTable key). */
function selectRow(objectId: string) {
  if (objectId) {
    openErrorDetail(objectId);
  }
}

/** FlexButton takes a handler, not a listener, so the click is stopped here — otherwise the row's selectRowCallback fires too. */
function editHandler(objectId: string) {
  return (event: MouseEvent) => {
    event.stopPropagation();
    openErrorDetail(objectId);
  };
}

/** Opens the ticket draft of the ticketing module for the error of the row. */
function ticketHandler(objectId: string) {
  return (event: MouseEvent) => {
    event.stopPropagation();
    void createTicketForErrorId(objectId);
  };
}

/** The deleted error may still be open in the detail window, so that is closed too. */
function deleteHandler(objectId: string) {
  return (event: MouseEvent) => {
    event.stopPropagation();
    confirmDelete.askDeleteError(objectId, closeRightWindows);
  };
}
</script>

<style scoped>
.emt-page {
  padding: 1rem;
}
.flexlog-table :deep(.table-header .header-row) {
  gap: 8px;
}
.table-column {
  align-content: center;
  height: 100%;
  overflow: hidden;
  display: inline-block;
  text-overflow: ellipsis;
  width: 100%;
}
.btn-column {
  display: flex;
  flex-direction: row;
  gap: 8px;
  align-items: center;
  justify-content: flex-end;
  padding-right: 8px;
}
</style>
