<template>
  <div class="emt-page">
    <!-- Loading, empty and failed states are shown by the table itself. -->
    <FlexTable v-model:sort="sort" :columns="columns" :rows="rows" row-key="ErrorCodeId" header="inline" scroll="overlay" :loading="loading" :error="failed" :row-actions="rowActions" @open="openRow" @row-action="onRowAction" @retry="loadCodes">
      <template #actions>
        <FlexButton class="add-button" type="Primary" size="M" icon-type="icon-plus" :text="$translate('EMT_NEW_CODE')" :handle-click="newCode" />
      </template>

      <template #cell-Active="{ row }">
        <span>{{ row.Active === 'true' ? translate('EMT_YES') : translate('EMT_NO') }}</span>
      </template>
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
import { computed, onActivated, onMounted, ref, watch, type ComputedRef } from 'vue';
import { FlexButton } from '@fsdev/button';
import { FlexModal } from '@fsdev/overlay';
import { FlexTable, type FlexTableColumn, type FlexTableRow, type FlexTableRowAction, type FlexTableSort } from '@fsdev/table';
import { getEventBus } from '@fsdev/eventbus/eventBus.js';
import { ADAPTIVE_WINDOW, MESSAGE_ID, STORE_KEY, WEBAPPLICATION_EVENTS } from '@/constants';
import type { IFuncResponseGetErrorCodes } from '@/messages/backendToFrontend';
import { mapGetters } from '@/stores/storeLib';
import type { ErrorCodeFull } from '@/types';
import { useTranslate } from '@/utils/format';
import { sendRequest } from '@/utils/requests';
import { useConfirmDelete } from '@/composables/useConfirmDelete';

const translate = useTranslate();
const confirmDelete = useConfirmDelete();

const { getCodesVersion } = mapGetters<{
  getCodesVersion: ComputedRef<number>;
}>(STORE_KEY);

const codes = ref<ErrorCodeFull[]>([]);
const loading = ref(false);
const failed = ref(false);

/** The answer of an older request is dropped when a newer one was sent meanwhile. */
let requestSerial = 0;

/** Loads the whole catalog (funcGetErrorCodes); the table sorts, filters and searches it. */
async function loadCodes() {
  const serial = ++requestSerial;
  loading.value = true;
  const response = await sendRequest<IFuncResponseGetErrorCodes>({ ID: MESSAGE_ID.EMT, funcGetErrorCodes: '', RequestId: '' });
  if (serial !== requestSerial) {
    return;
  }
  loading.value = false;
  failed.value = response.Successful !== true;
  if (!failed.value) {
    codes.value = response.ErrorCodes ?? [];
  }
}

/** Only what a person needs to find a code: code, title, active. Group, severity and "in use" are not columns, the group and severity are set in the editor window. */
const rows = computed<FlexTableRow[]>(() =>
  codes.value.map((code) => ({
    ErrorCodeId: code.ErrorCodeId,
    Code: code.Code,
    Title: code.Title,
    // a yes/no column is filtered as "true"/"false" with the translated Yes / No
    Active: String(code.Active),
  })),
);

const columns = computed<FlexTableColumn[]>(() => [
  { key: 'Code', label: translate('EMT_COL_ERROR_CODE'), sortable: true, filterable: true },
  { key: 'Title', label: translate('EMT_COL_TITLE'), sortable: true, filterable: true },
  {
    key: 'Active',
    label: translate('EMT_COL_ACTIVE'),
    sortable: true,
    filterable: true,
    options: [
      { value: 'true', label: translate('EMT_YES') },
      { value: 'false', label: translate('EMT_NO') },
    ],
  },
]);

const sort = ref<FlexTableSort | null>({ key: 'Code', dir: 'asc' });

/** Every code offers edit and delete; the backend refuses codes in use and "Other", and that refusal is shown as an overlay. */
const rowActions: FlexTableRowAction[] = [
  { id: 'edit', label: translate('EMT_EDIT_CODE'), icon: 'icon-pencil' },
  { id: 'delete', label: translate('EMT_DELETE'), icon: 'icon-trash' },
];

/** Opens the editor window; no id creates a new code. The row key is the error code id. */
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

function openRow(row: FlexTableRow) {
  openEditor(String(row.ErrorCodeId));
}

function onRowAction({ id, row }: { id: string; row: FlexTableRow }) {
  if (id === 'edit') {
    openEditor(String(row.ErrorCodeId));
  } else if (id === 'delete') {
    // A deleted code may still be open in the editor window, so that is closed too.
    confirmDelete.askDeleteErrorCode(String(row.ErrorCodeId), () => {
      closeEditor();
      void loadCodes();
    });
  }
}

function closeEditor() {
  getEventBus().emit(WEBAPPLICATION_EVENTS.EVENT_CLOSE_ALL_ADAPTIVE_WINDOWS, { Position: 'right' });
}

onMounted(loadCodes);
onActivated(loadCodes);
// funcErrorCodesChanged: a code was saved or deleted (here or by somebody else)
watch(getCodesVersion, loadCodes);
</script>

<style scoped>
.emt-page {
  padding: 1rem;
}
.add-button {
  flex-shrink: 0;
  white-space: nowrap;
}
</style>
