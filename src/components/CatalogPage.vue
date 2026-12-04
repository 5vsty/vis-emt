<template>
  <div class="emt-page">
    <FlexTable
      class="emt-table"
      :columns="columns"
      :rows="rows"
      row-key="ErrorCodeId"
      header="inline"
      scroll="overlay"
      search
      v-model:query="query"
      filter-mode="external"
      sort-mode="external"
      v-model:filters="filters"
      :tools="['refresh']"
      :loading="loading"
      :error="loadError"
      v-model:sort="sort"
      :row-actions="rowActions"
      @open="openRow"
      @row-action="onRowAction"
      @tool="onTool"
      @retry="reload"
    >
      <template #actions>
        <FlexButton class="add-button" type="Primary" size="M" icon-type="icon-plus" :text="$translate('EMT_NEW_CODE')" :handle-click="newCode" />
      </template>
      <template #cell-Active="{ row }">{{ activeText(row.Active) }}</template>
    </FlexTable>

    <!-- Asks once before an error code is deleted; the cancel button has the focus first. -->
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
 * SPIKE table 8 (8.0.1-table-ai-component.1): the rows come from the server table ERROR_CODES of the backend, the same one table 7 used
 * (useServerTable, filter and sort on the server); the backend keeps the rows up to date by itself.
 */
import { computed, ref } from 'vue';
import { FlexButton } from '@fsdev/button';
import { FlexModal } from '@fsdev/overlay';
import { FlexTable, type FlexTableColumn, type FlexTableFilters, type FlexTableRow, type FlexTableRowAction, type FlexTableSort } from '@fsdev/table8';
import { getEventBus } from '@fsdev/eventbus/eventBus.js';
import { ADAPTIVE_WINDOW, TABLES, WEBAPPLICATION_EVENTS } from '@/constants';
import { useTranslate } from '@/utils/format';
import { useServerTable } from '@/composables/useServerTable';
import { useConfirmDelete } from '@/composables/useConfirmDelete';

const translate = useTranslate();
const confirmDelete = useConfirmDelete();

const filters = ref<FlexTableFilters>({});
const sort = ref<FlexTableSort | null>({ key: 'Code', dir: 'asc' });
const query = ref('');

/** Only what a person needs to find a code: code, title, active. Group, severity and "in use" are not columns, the group and severity are set in the editor window. */
const columns = computed<FlexTableColumn[]>(() => [
  { key: 'Code', label: translate('EMT_COL_ERROR_CODE'), options: filterValues.value.Code ?? [] },
  { key: 'Title', label: translate('EMT_COL_TITLE'), options: filterValues.value.Title ?? [] },
  {
    key: 'Active',
    label: translate('EMT_COL_ACTIVE'),
    // The server filter compares the text of Active, so the values are "true" / "false" (as with table 7).
    options: [
      { value: 'true', label: translate('EMT_YES') },
      { value: 'false', label: translate('EMT_NO') },
    ],
  },
]);

function activeText(value: unknown): string {
  return value === true || value === 'true' ? translate('EMT_YES') : translate('EMT_NO');
}

const { rows, loading, error, filterValues, reload } = useServerTable({ modelId: TABLES.ERROR_CODES, rowKey: 'ErrorCodeId', columns, filters, sort, query });

const loadError = computed(() => (error.value === null ? null : translate('EMT_REASON_' + (error.value === 'Denied' ? 'Forbidden' : 'Unavailable'))));

/** Opens the editor window; no id creates a new code. */
function openEditor(errorCodeId?: string) {
  getEventBus().emit(WEBAPPLICATION_EVENTS.EVENT_ADAPTIVE_WINDOW, {
    PageType: 'adaptive',
    Id: ADAPTIVE_WINDOW.CODE_EDITOR,
    // The title stands in the header of the right sheet (the shell translates the key).
    Options: { errorCodeId, headerTitle: errorCodeId === undefined ? 'EMT_NEW_CODE' : 'EMT_EDIT_CODE' },
    Position: 'right',
    Size: 'small',
  });
}

function newCode() {
  openEditor();
}

function openRow(row: FlexTableRow) {
  openEditor(String(row.ErrorCodeId));
}

/** Every code offers delete; the backend refuses codes in use and "Other", and that refusal is shown as an overlay. */
const rowActions: FlexTableRowAction[] = [
  { id: 'edit', label: translate('EMT_EDIT_CODE'), icon: 'pencil' },
  { id: 'delete', label: translate('EMT_DELETE'), icon: 'trash' },
];

/** The row of the event is a copy: only its key is used. A deleted code may still be open in the editor window, so that is closed too. */
function onRowAction({ id, row }: { id: string; row: FlexTableRow }) {
  const errorCodeId = String(row.ErrorCodeId);
  if (id === 'edit') {
    openEditor(errorCodeId);
  } else if (id === 'delete') {
    confirmDelete.askDeleteErrorCode(errorCodeId, closeEditor);
  }
}

function onTool({ id }: { id: string }) {
  if (id === 'refresh') {
    reload();
  }
}

function closeEditor() {
  getEventBus().emit(WEBAPPLICATION_EVENTS.EVENT_CLOSE_ALL_ADAPTIVE_WINDOWS, { Position: 'right' });
}
</script>

<style scoped>
/* SPIKE table 8: keeps the FlexTable z-index inside the page, below the service status overlay of the shell (see ErrorListPage). */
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
.add-button {
  flex-shrink: 0;
  white-space: nowrap;
}
</style>
