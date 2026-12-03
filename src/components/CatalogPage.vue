<template>
  <div class="emt-page">
    <Table
      class="flexlog-table"
      :columns="columns"
      :rowHeight="48"
      :modelId="TABLES.ERROR_CODES"
      :defaultSorting="defaultSorting"
      :CSVExport="false"
      scrollTarget="DynamicWindow"
      :selectRowCallback="selectRow"
      :deselectRowCallback="closeEditor"
      :deselectBeforeSelect="false"
    >
      <template #headerButtons>
        <FlexButton class="add-button" type="Primary" size="M" icon-type="icon-plus" :text="$translate('EMT_NEW_CODE')" :handle-click="newCode" />
      </template>

      <template v-for="slot of slots" :key="slot.keySelector" v-slot:[slot.keySelector]="{ objectId }">
        <div class="table-column">
          <span>{{ cellText(slot.keySelector, objectId) }}</span>
        </div>
      </template>

      <template #Button_Column="{ objectId }">
        <div class="table-column btn-column">
          <FlexButton type="Secondary" size="M" :label="false" icon-type="icon-pencil" :title="$translate('EMT_EDIT_CODE')" :aria-label="$translate('EMT_EDIT_CODE')" :handle-click="editHandler(objectId)" />
          <FlexButton type="Secondary" size="M" :label="false" icon-type="icon-trash" :title="$translate('EMT_DELETE')" :aria-label="$translate('EMT_DELETE')" :handle-click="deleteHandler(objectId)" />
        </div>
      </template>
    </Table>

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
import { computed, type ComputedRef } from 'vue';
import { FlexButton } from '@fsdev/button';
import { FlexModal } from '@fsdev/overlay';
import Table, { type Column, type DefaultSorting } from '@fsdev/table';
import { getEventBus } from '@fsdev/eventbus/eventBus.js';
import { ADAPTIVE_WINDOW, TABLES, WEBAPPLICATION_EVENTS } from '@/constants';
import { mapGetters } from '@/stores/storeLib';
import { useTranslate } from '@/utils/format';
import { useConfirmDelete } from '@/composables/useConfirmDelete';

const translate = useTranslate();
const confirmDelete = useConfirmDelete();

const { getObject } = mapGetters<{
  getObject: ComputedRef<(objectId: string) => Record<string, unknown>>;
}>('objectStore');

const slots = [{ keySelector: 'Code' }, { keySelector: 'Title' }, { keySelector: 'Active' }];

/** A yes/no column is offered as "true"/"false" with the translated Yes / No. */
const yesNo = () => [
  { value: 'true', label: translate('EMT_YES') },
  { value: 'false', label: translate('EMT_NO') },
];

/** Only what a person needs to find a code: code, title, active. Group, severity and "in use" are not columns, the group and severity are set in the editor window. */
const columns = computed(
  () =>
    [
      { name: 'EMT_COL_ERROR_CODE', slotName: 'Code', sorting: { keySelector: 'Code' }, filter: { type: 'Multiselect', keySelector: 'Code' } },
      { name: 'EMT_COL_TITLE', slotName: 'Title', sorting: { keySelector: 'Title' }, filter: { type: 'Multiselect', keySelector: 'Title' } },
      { name: 'EMT_COL_ACTIVE', slotName: 'Active', sorting: { keySelector: 'Active' }, filter: { type: 'Multiselect', keySelector: 'Active', labelValues: yesNo() } },
      { name: '', slotName: 'Button_Column', sorting: false },
    ] as Column[],
);

const defaultSorting: DefaultSorting = {
  columnName: 'EMT_COL_ERROR_CODE',
  direction: 'Ascending',
};

function cellText(keySelector: string, objectId: string): string {
  const value = getObject.value(objectId)?.[keySelector];
  if (value === undefined || value === null || value === '') {
    return '-';
  }
  if (keySelector === 'Active') {
    return value === true || value === 'true' ? translate('EMT_YES') : translate('EMT_NO');
  }
  return String(value);
}

/** Opens the editor window; no id creates a new code. The row's object id is the error code id (ManualDictTable key). */
function openEditor(errorCodeId?: string) {
  getEventBus().emit(WEBAPPLICATION_EVENTS.EVENT_ADAPTIVE_WINDOW, {
    PageType: 'adaptive',
    Id: ADAPTIVE_WINDOW.CODE_EDITOR,
    // The title stands in the header of the right sheet (the shell translates the key).
    Options: { errorCodeId, headerTitle: errorCodeId === undefined ? 'EMT_NEW_CODE' : 'EMT_EDIT_CODE' },
    Position: 'right',
    Size: 'middle',
  });
}

function newCode() {
  openEditor();
}

/** @fsdev/table calls this with (objectId, modelId), not with a SelectionEvent. */
function selectRow(objectId: string) {
  if (objectId) {
    openEditor(objectId);
  }
}

/** FlexButton takes a handler, not a listener, so the click is stopped here — otherwise the row's selectRowCallback fires too. */
function editHandler(objectId: string) {
  return (event: MouseEvent) => {
    event.stopPropagation();
    openEditor(objectId);
  };
}

/**
 * Every code offers delete; the backend refuses codes in use and "Other", and that refusal is shown
 * as an overlay. A deleted code may still be open in the editor window, so that is closed too.
 */
function deleteHandler(objectId: string) {
  return (event: MouseEvent) => {
    event.stopPropagation();
    confirmDelete.askDeleteErrorCode(objectId, closeEditor);
  };
}

function closeEditor() {
  getEventBus().emit(WEBAPPLICATION_EVENTS.EVENT_CLOSE_ALL_ADAPTIVE_WINDOWS, { Position: 'right' });
}
</script>

<style scoped>
.emt-page {
  padding: 1rem;
}
.flexlog-table :deep(.table-header .header-row) {
  gap: 8px;
}
.add-button {
  flex-shrink: 0;
  white-space: nowrap;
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
