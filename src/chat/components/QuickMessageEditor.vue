<template>
  <!-- The title (create / edit) is in the header of the right sheet: headerTitle of the opener. -->
  <div ref="root" class="quick-editor">
    <form class="quick-editor__form" novalidate @submit.prevent="submit">
      <div class="quick-editor__body">
        <FlexLabel :for="fieldId" :text="translate('CHAT_QUICK_TEXT')" block />
        <FlexInput
          :id="fieldId"
          type="textarea"
          :rows="2"
          :model-value="text"
          :disabled="busy || !ready"
          :clearable="false"
          :invalid="failure !== ''"
          :aria-describedby="`${fieldId}-message`"
          :maxlength="CHAT_LIMITS.QUICK_MESSAGE_LENGTH"
          @update:model-value="typed = String($event ?? '')"
          @keydown="onKeydown"
        />
        <!-- An error wins over the note: only one line sits under the field. -->
        <p v-if="failure !== ''" :id="`${fieldId}-message`" class="quick-editor__message quick-editor__message--error" role="alert">{{ failure }}</p>
        <p v-else :id="`${fieldId}-message`" class="quick-editor__message">{{ translate('CHAT_VALIDATION_TOO_LONG') }}</p>
      </div>

      <div class="quick-editor__footer">
        <FlexButton type="Primary" size="M" icon-type="icon-floppy-o" :text="translate(quickMessageId === '' ? 'CHAT_CREATE' : 'CHAT_SAVE')" :state="busy || !ready || text.trim() === '' ? 'Disabled' : 'Default'" :handle-click="submit" />
        <FlexButton v-if="item !== undefined" type="Secondary" size="M" icon-type="icon-trash" :text="translate('CHAT_DELETE')" :state="busy || !ready ? 'Disabled' : 'Default'" :handle-click="remove" />
        <FlexButton type="Secondary" size="M" icon-type="icon-cross" :text="translate('CHAT_CANCEL')" :handle-click="close" />
      </div>
    </form>

    <!-- Asks once before the sentence is deleted; the cancel button has the focus first. -->
    <FlexModal
      as-confirm
      confirm-variant="error"
      :open="confirmDelete.open.value"
      :title="translate('CHAT_QUICK_DELETE_TITLE')"
      :message="confirmDelete.message.value"
      :confirm-label="translate('CHAT_DELETE')"
      :cancel-label="translate('CHAT_CANCEL')"
      @confirm="confirmDelete.confirm"
      @close="confirmDelete.cancel"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { v4 as uuidv4 } from 'uuid';
import { FlexButton } from '@fsdev/button';
import { FlexInput } from '@fsdev/input';
import { FlexLabel } from '@fsdev/label';
import { FlexModal } from '@fsdev/overlay';
import { chatState } from '../config';
import { CHAT_LIMITS } from '../constants';
import { closeQuickMessageEditor, loadQuickMessages } from '../session';
import { useChatTranslate } from '../text';
import { useQuickMessageDelete } from '../useQuickMessageDelete';
import { useQuickMessageSave } from '../useQuickMessageSave';

/** An adaptive window, opened from QuickMessagePage; the props are the options of the window. */
const props = withDefaults(
  defineProps<{
    /** The sentence to change; empty = a new one. */
    quickMessageId?: string;
    /** Both come from the WebApplication and must not land on the root element. */
    headerTitle?: string;
    activeTab?: unknown;
  }>(),
  { quickMessageId: '', headerTitle: '', activeTab: undefined },
);

const translate = useChatTranslate();
const { busy, failure, save } = useQuickMessageSave();
const root = ref<HTMLElement | null>(null);
const confirmDelete = useQuickMessageDelete(root, save);
const fieldId = `chat-quick-${uuidv4()}`;

const ready = computed(() => chatState().quickState === 'ready');
const item = computed(() => chatState().quickMessages.find((entry) => entry.Id === props.quickMessageId));
/** null: nothing typed yet, the field follows the saved sentence. */
const typed = ref<string | null>(null);
const text = computed(() => typed.value ?? item.value?.Text ?? '');

function reset() {
  typed.value = null;
  failure.value = '';
}

function close() {
  reset();
  closeQuickMessageEditor();
}

/** After a refusal the text stays in the field. A sentence that somebody else deleted meanwhile is saved as a new one. */
async function submit() {
  const Text = text.value.trim();
  if (Text === '' || !ready.value) {
    return;
  }
  const list = chatState().quickMessages;
  const id = item.value?.Id;
  if (await save(id === undefined ? [...list, { Id: uuidv4(), Text }] : list.map((entry) => (entry.Id === id ? { ...entry, Text } : entry)))) {
    close();
  }
}

/** Asks with the saved sentence, not with what is being typed. */
function remove() {
  if (item.value !== undefined && !busy.value) {
    confirmDelete.ask(item.value);
  }
}

/** As in the chat: Enter saves, Shift+Enter is a new line, the Enter that ends the composition of an input method does neither. */
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    void submit();
  }
}

onMounted(() => {
  if (!ready.value) {
    void loadQuickMessages();
  }
});

// the window may stay open while another row is picked
watch(() => props.quickMessageId, reset);
</script>

<style scoped>
/* As the editor of the error codes: the buttons are docked at the bottom of the right sheet. */
.quick-editor,
.quick-editor__form {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-height: 0;
}

.quick-editor__body {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  overflow-y: auto;
}

.quick-editor__message {
  margin: 0;
  font-size: 13.3px;
  line-height: 1.3;
  color: var(--text-placeholder, #6b6b6b);
}

.quick-editor__message--error {
  color: var(--error-color, #b40a0f);
}

.quick-editor__footer {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--outline, #e3e3e3);
  background: var(--background-primary-interface, #ffffff);
}
</style>
