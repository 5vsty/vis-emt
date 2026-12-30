<template>
  <!-- The title (new / edit) is in the header of the right sheet: headerTitle of the opener. -->
  <form class="quick-editor" novalidate @submit.prevent="submit">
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
        :aria-describedby="failure !== '' ? `${fieldId}-error` : undefined"
        :maxlength="CHAT_LIMITS.QUICK_MESSAGE_LENGTH"
        @update:model-value="typed = String($event ?? '')"
        @keydown="onKeydown"
      />
      <p v-if="failure !== ''" :id="`${fieldId}-error`" class="quick-editor__error" role="alert">{{ failure }}</p>
    </div>

    <div class="quick-editor__footer">
      <FlexButton type="Primary" size="M" icon-type="icon-floppy-o" :text="translate('CHAT_SAVE')" :state="busy || !ready || text.trim() === '' ? 'Disabled' : 'Default'" :handle-click="submit" />
      <FlexButton type="Secondary" size="M" icon-type="icon-cross" :text="translate('CHAT_CANCEL')" :handle-click="close" />
    </div>
  </form>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { v4 as uuidv4 } from 'uuid';
import { FlexButton } from '@fsdev/button';
import { FlexInput } from '@fsdev/input';
import { FlexLabel } from '@fsdev/label';
import { chatState } from '../config';
import { CHAT_LIMITS } from '../constants';
import { closeQuickMessageEditor, loadQuickMessages } from '../session';
import { useChatTranslate } from '../text';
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
.quick-editor {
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

.quick-editor__error {
  margin: 0;
  font-size: 13.3px;
  line-height: 1.3;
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
