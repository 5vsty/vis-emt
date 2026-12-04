<template>
  <div class="emt-page">
    <!-- Loading, empty and failed states are shown by the table itself. -->
    <FlexTable
      v-model:sort="sort"
      v-model:filters="filters"
      :columns="columns"
      :rows="rows"
      row-key="ErrorId"
      header="inline"
      scroll="overlay"
      :loading="loading"
      :error="failed"
      :row-actions="rowActions"
      @open="openRow"
      @row-action="onRowAction"
      @retry="loadErrors"
    >
      <template #cell-ReportedAt="{ row }">
        <span>{{ errorCellText(row.ReportedAt, 'ReportedAt', translate) }}</span>
      </template>

      <template #cell-Severity="{ row }">
        <span>{{ errorCellText(row.Severity, 'Severity', translate) }}</span>
      </template>

      <template #cell-Status="{ row }">
        <FlexTag v-if="row.Status" :tone="statusTone(String(row.Status))" :text="errorCellText(row.Status, 'Status', translate)" />
        <span v-else>-</span>
      </template>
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
import { computed, ref } from 'vue';
import { FlexModal } from '@fsdev/overlay';
import { FlexTable, type FlexTableFilters, type FlexTableRow, type FlexTableRowAction, type FlexTableSort } from '@fsdev/table';
import { FlexTag } from '@fsdev/tag';
import { OPEN_STATUSES } from '@/constants';
import type { ErrorSummary } from '@/types';
import { useTranslate } from '@/utils/format';
import { statusTone } from '@/utils/statusTone';
import { closeRightWindows, errorCellText, errorTableColumns, errorTableRow, openErrorDetail } from '@/utils/errorTable';
import { useConfirmDelete } from '@/composables/useConfirmDelete';
import { canCreateTicket, canOfferTicket, createTicketForErrorId } from '@/utils/ticketing';

const translate = useTranslate();
const confirmDelete = useConfirmDelete();

const errors = ref<ErrorSummary[]>([]);
const loading = ref(false);
const failed = ref(false);

/**
 * TODO: the rows of the error list. `@fsdev/table` 8 has no server message protocol (the AMF `ErrorListTable` of the backend served the old table),
 * and the frontend has no request for all errors yet (`funcGetMyErrors` is the reporter's own errors only). Once the backend offers one (for
 * example `funcGetErrors`, Manage-Errors), load it here: on mount, on activation, and when `plugins.emt.objectStore` `errorsVersion` changes.
 */
async function loadErrors() {
  loading.value = false;
  failed.value = false;
}

const rows = computed<FlexTableRow[]>(() => errors.value.map(errorTableRow));

const columns = computed(() => errorTableColumns(translate));

const sort = ref<FlexTableSort | null>({ key: 'ReportedAt', dir: 'desc' });

/** Only unfinished errors are shown at first (FR-18); the user can change the filter of the status. */
const filters = ref<FlexTableFilters>({ Status: [...OPEN_STATUSES] });

/** Edit and delete for every error; a ticket only when the ticketing module lets the user create one and the error can get one. */
function rowActions(row: FlexTableRow): Array<FlexTableRowAction | false> {
  return [
    { id: 'edit', label: translate('EMT_EDIT_ERROR'), icon: 'icon-pencil' },
    canCreateTicket() && canOfferTicket(row) && { id: 'ticket', label: translate('EMT_CREATE_TICKET'), icon: 'icon-ticket_add' },
    { id: 'delete', label: translate('EMT_DELETE'), icon: 'icon-trash' },
  ];
}

/** The row key is the error id. */
function openRow(row: FlexTableRow) {
  openErrorDetail(String(row.ErrorId));
}

function onRowAction({ id, row }: { id: string; row: FlexTableRow }) {
  const errorId = String(row.ErrorId);
  if (id === 'edit') {
    openErrorDetail(errorId);
  } else if (id === 'ticket') {
    // opens the ticket draft of the ticketing module for the error of the row
    void createTicketForErrorId(errorId);
  } else if (id === 'delete') {
    // The deleted error may still be open in the detail window, so that is closed too.
    confirmDelete.askDeleteError(errorId, () => {
      closeRightWindows();
      void loadErrors();
    });
  }
}
</script>

<style scoped>
.emt-page {
  padding: 1rem;
}
</style>
