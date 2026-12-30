<template>
  <div ref="root" class="quick-messages">
    <FlexCallout v-if="failure !== ''" tone="error" icon="icon-warning">{{ failure }}</FlexCallout>
    <FlexCallout v-if="full" tone="info" icon="icon-info">{{ translate('CHAT_VALIDATION_TOO_MANY', { max: CHAT_LIMITS.QUICK_MESSAGES }) }}</FlexCallout>

    <!-- Loading, empty and failed states are shown by the table itself. -->
    <FlexTable
      v-model:sort="sort"
      class="quick-messages__table"
      :columns="columns"
      :rows="rows"
      row-key="Id"
      header="inline"
      scroll="overlay"
      search
      :loading="state.quickState === 'idle' || state.quickState === 'loading'"
      :error="state.quickState === 'failed' ? translate(reasonKey(state.quickReason)) : null"
      :empty-text="`${translate('CHAT_QUICK_EMPTY')}. ${translate('CHAT_QUICK_EMPTY_HINT')}`"
      :row-actions="rowActions"
      @open="openRow"
      @row-action="onRowAction"
      @retry="loadQuickMessages"
    >
      <template #actions>
        <FlexButton type="Primary" size="S" icon-type="icon-plus" :text="translate('CHAT_QUICK_NEW')" :state="full || state.quickState !== 'ready' ? 'Disabled' : 'Default'" :handle-click="() => openQuickMessageEditor()" />
      </template>
    </FlexTable>

    <!-- Asks once before a sentence is deleted; the cancel button has the focus first. -->
    <FlexModal
      as-confirm
      confirm-variant="error"
      :open="toDelete !== null"
      :title="translate('CHAT_QUICK_DELETE_TITLE')"
      :message="toDelete?.Text ?? ''"
      :confirm-label="translate('CHAT_DELETE')"
      :cancel-label="translate('CHAT_CANCEL')"
      @confirm="confirmDelete"
      @close="toDelete = null"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { FlexButton } from '@fsdev/button';
import { FlexCallout } from '@fsdev/callout';
import { FlexModal } from '@fsdev/overlay';
import { FlexTable, type FlexTableColumn, type FlexTableRow, type FlexTableRowAction, type FlexTableSort } from '@fsdev/table';
import { chatState } from '../config';
import { CHAT_LIMITS } from '../constants';
import { closeQuickMessageEditor, loadQuickMessages, openQuickMessageEditor } from '../session';
import { reasonKey, useChatTranslate } from '../text';
import type { QuickMessage } from '../types';
import { useOnScreen } from '../useOnScreen';
import { useQuickMessageSave } from '../useQuickMessageSave';

/** The page Settings > EMT > Quick messages: the prepared sentences of the chat; they are written in QuickMessageEditor. */
const translate = useChatTranslate();
const { failure, save } = useQuickMessageSave();
const root = ref<HTMLElement | null>(null);
const { inView } = useOnScreen(root);

const state = computed(chatState);
const full = computed(() => state.value.quickMessages.length >= CHAT_LIMITS.QUICK_MESSAGES);
const toDelete = ref<QuickMessage | null>(null);

const rows = computed<FlexTableRow[]>(() => state.value.quickMessages.map(({ Id, Text }) => ({ Id, Text })));
const columns = computed<FlexTableColumn[]>(() => [{ key: 'Text', label: translate('CHAT_QUICK_TEXT'), sortable: true }]);
/** Not sorted at first: the order of the list is the one of the buttons in the chat. */
const sort = ref<FlexTableSort | null>(null);

const rowActions: FlexTableRowAction[] = [
  { id: 'edit', label: translate('CHAT_QUICK_EDIT'), icon: 'icon-pencil' },
  { id: 'delete', label: translate('CHAT_DELETE'), icon: 'icon-trash' },
];

function openRow(row: FlexTableRow) {
  openQuickMessageEditor(String(row.Id));
}

function onRowAction({ id, row }: { id: string; row: FlexTableRow }) {
  if (id === 'edit') {
    openRow(row);
  } else if (id === 'delete') {
    toDelete.value = { Id: String(row.Id), Text: String(row.Text) };
  }
}

async function confirmDelete() {
  const id = toDelete.value?.Id;
  toDelete.value = null;
  if (id !== undefined && (await save(state.value.quickMessages.filter((entry) => entry.Id !== id)))) {
    // the deleted sentence may still be open in the editor
    closeQuickMessageEditor();
  }
}

onMounted(() => void loadQuickMessages());

// the dialog sits in the body and would stay when the WebApplication leaves this page
watch(inView, (shown) => {
  if (!shown) {
    toDelete.value = null;
  }
});
</script>

<style scoped>
/* As the page of the error codes: the table fills the page, its z-index stays inside. */
.quick-messages {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  height: 100%;
  isolation: isolate;
}

.quick-messages__table {
  flex: 1;
  min-height: 0;
}
</style>
