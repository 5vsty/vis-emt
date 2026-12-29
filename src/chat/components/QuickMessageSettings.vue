<template>
  <section ref="root" class="chat-settings" :aria-label="translate('CHAT_QUICK_MESSAGES')">
    <header class="chat-settings__header">
      <FlexButton type="Transparent" size="M" icon-type="icon-arrow-left" :label="false" :aria-label="translate('CHAT_QUICK_BACK')" :title="translate('CHAT_QUICK_BACK')" :handle-click="() => emit('close')" />
      <h3 class="chat-settings__title">{{ translate('CHAT_QUICK_MESSAGES') }}</h3>
    </header>

    <FlexEmptyState v-if="state.quickState === 'failed'" variant="error" :title="translate('CHAT_LOAD_FAILED')" :message="translate(reasonKey(state.quickReason))" :retry-label="translate('CHAT_RETRY')" @retry="loadQuickMessages" />
    <FlexEmptyState v-else-if="state.quickState !== 'ready'" variant="loading" :title="translate('CHAT_LOADING')" message="" />

    <template v-else>
      <div class="chat-settings__scroll">
        <FlexEmptyState v-if="items.length === 0" variant="empty" icon="icon-comment" :title="translate('CHAT_QUICK_EMPTY')" :message="translate('CHAT_QUICK_EMPTY_HINT')" />
        <ul v-else class="chat-settings__items">
          <li v-for="item in items" :key="item.Id" class="chat-settings__item">
            <form v-if="item.Id === editedId" class="chat-settings__edit" @submit.prevent="submitEdit">
              <FlexInput
                v-model="editedText"
                class="chat-settings__field"
                type="textarea"
                :rows="2"
                :label="translate('CHAT_QUICK_EDIT')"
                :disabled="busy"
                :clearable="false"
                :maxlength="CHAT_LIMITS.QUICK_MESSAGE_LENGTH"
                @keydown="onKeydown($event, submitEdit)"
                @keydown.esc.stop.prevent="cancelEdit"
              />
              <FlexButton v-bind="iconButton('icon-check', 'CHAT_SAVE', item, isBlank(editedText))" :handle-click="submitEdit" />
              <FlexButton v-bind="iconButton('icon-cross', 'CHAT_CANCEL', item)" :handle-click="cancelEdit" />
              <p v-if="failure !== '' && failedId === item.Id" class="chat-settings__error" role="alert">{{ failure }}</p>
            </form>
            <template v-else>
              <span class="chat-settings__text">{{ item.Text }}</span>
              <!-- one at a time, so a tap on another sentence never throws away what was typed -->
              <FlexButton v-bind="iconButton('icon-pencil', 'CHAT_QUICK_EDIT', item, editedId !== '')" :handle-click="() => edit(item)" />
              <FlexButton v-bind="iconButton('icon-trash', 'CHAT_DELETE', item, editedId !== '')" :handle-click="() => (toDelete = item)" />
            </template>
          </li>
        </ul>
      </div>

      <FlexCallout v-if="failure !== '' && (failedId === '' || failedId !== editedId)" tone="error" icon="icon-warning">{{ failure }}</FlexCallout>
      <FlexCallout v-if="full" tone="info" icon="icon-info">{{ translate('CHAT_VALIDATION_TOO_MANY', { max: CHAT_LIMITS.QUICK_MESSAGES }) }}</FlexCallout>
      <form v-else class="chat-settings__add" @submit.prevent="submitNew">
        <FlexInput
          v-model="newText"
          class="chat-settings__field"
          type="textarea"
          :rows="2"
          :label="translate('CHAT_QUICK_NEW')"
          :placeholder="translate('CHAT_QUICK_NEW')"
          :disabled="busy"
          :clearable="false"
          :maxlength="CHAT_LIMITS.QUICK_MESSAGE_LENGTH"
          @keydown="onKeydown($event, submitNew)"
        />
        <FlexButton type="Primary" size="M" :icon="false" :text="translate('CHAT_SAVE')" :state="busy || isBlank(newText) ? 'Disabled' : 'Default'" :handle-click="submitNew" />
      </form>
    </template>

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
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { v4 as uuidv4 } from 'uuid';
import { FlexButton } from '@fsdev/button';
import { FlexCallout } from '@fsdev/callout';
import { FlexEmptyState } from '@fsdev/emptystate';
import { FlexInput } from '@fsdev/input';
import { FlexModal } from '@fsdev/overlay';
import { chatCommit, chatState } from '../config';
import { CHAT_LIMITS } from '../constants';
import { sendChatRequest } from '../requests';
import { loadQuickMessages } from '../session';
import { reasonKey, useChatTranslate } from '../text';
import type { QuickMessage } from '../types';
import { useOnScreen } from '../useOnScreen';

/** The prepared sentences, shown in the chat window in place of the conversations. Every change saves the whole list with the version it is based on, so nobody overwrites the change of somebody else. */
const emit = defineEmits<{ (event: 'close'): void }>();

const translate = useChatTranslate();
const root = ref<HTMLElement | null>(null);
const { inView } = useOnScreen(root);
const state = computed(chatState);
const items = computed(() => state.value.quickMessages);
const full = computed(() => items.value.length >= CHAT_LIMITS.QUICK_MESSAGES);

const busy = ref(false);
const failure = ref('');
/** The sentence whose change was refused; '' = something else failed. */
const failedId = ref('');
const newText = ref('');
/** The sentence that is changed in its row; '' = none. */
const editedId = ref('');
const editedText = ref('');
const toDelete = ref<QuickMessage | null>(null);

const isBlank = (text: string) => String(text ?? '').trim() === '';

function iconButton(iconType: string, key: string, item: QuickMessage, disabled = false) {
  const label = translate(key);
  return { type: 'Transparent' as const, size: 'M' as const, iconType, label: false, state: busy.value || disabled ? ('Disabled' as const) : ('Default' as const), title: label, 'aria-label': `${label}: ${item.Text}` };
}

async function edit(item: QuickMessage) {
  failure.value = '';
  editedId.value = item.Id;
  editedText.value = item.Text;
  await nextTick();
  root.value?.querySelector<HTMLTextAreaElement>('.chat-settings__edit textarea')?.focus();
}

function cancelEdit() {
  if (!busy.value) {
    failure.value = '';
    editedId.value = '';
  }
}

/** `changedId` is the sentence that is changed in its row: a refusal is shown there. */
async function save(list: QuickMessage[], changedId = ''): Promise<boolean> {
  if (busy.value) {
    return false;
  }
  busy.value = true;
  failure.value = '';
  failedId.value = changedId;
  const response = await sendChatRequest('funcSaveChatQuickMessages', { Items: list, ExpectedVersion: state.value.quickVersion });
  busy.value = false;

  if (response.Items !== undefined && response.Version !== undefined) {
    // also after a conflict: the list of somebody else, on which the next try is based
    chatCommit('quickLoaded', { items: response.Items, version: response.Version });
  }
  if (response.Successful) {
    return true;
  }

  // the backend shares some keys with the application around the chat; the texts are the ones of the chat
  const error = response.ValidationErrors?.find((entry) => entry.Field.endsWith('.Text'));
  failure.value = error === undefined ? translate(reasonKey(response.Reason)) : translate(error.MessageKey.replace(/^.*_VALIDATION_/, 'CHAT_VALIDATION_'), { max: CHAT_LIMITS.QUICK_MESSAGE_LENGTH });
  return false;
}

/** After a refusal the text stays in the field. */
async function submitNew() {
  const Text = String(newText.value ?? '').trim();
  if (Text !== '' && (await save([...items.value, { Id: uuidv4(), Text }]))) {
    newText.value = '';
  }
}

async function submitEdit() {
  const id = editedId.value;
  const Text = String(editedText.value ?? '').trim();
  if (Text === '') {
    return;
  }
  const list = items.value.map((entry) => (entry.Id === id ? { ...entry, Text } : entry));
  if (await save(list, id)) {
    editedId.value = '';
  }
}

// somebody else deleted the sentence that is being changed: its row is gone, what was typed goes on as a new sentence
watch(items, (list) => {
  if (editedId.value !== '' && !list.some((entry) => entry.Id === editedId.value)) {
    if (isBlank(newText.value)) {
      newText.value = editedText.value;
    }
    editedId.value = '';
  }
});

/** As in the chat: Enter saves, Shift+Enter is a new line, the Enter that ends the composition of an input method does neither. */
function onKeydown(event: KeyboardEvent, submit: () => Promise<void>) {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    void submit();
  }
}

function confirmDelete() {
  const id = toDelete.value?.Id;
  toDelete.value = null;
  if (id !== undefined) {
    void save(items.value.filter((entry) => entry.Id !== id));
  }
}

onMounted(() => void loadQuickMessages());

// the dialog sits in the body and would stay when the WebApplication puts another window in front of this one
watch(inView, (shown) => {
  if (!shown) {
    toDelete.value = null;
  }
});
</script>

<style scoped>
.chat-settings {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.chat-settings__header {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--outline, #e3e3e3);
}

.chat-settings__title {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  color: var(--text-body, #343437);
}

.chat-settings__scroll {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
}

.chat-settings__items {
  list-style: none;
  margin: 0;
  padding: 0;
}

.chat-settings__item {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 0;
  padding: 4px 0 4px 8px;
  border-bottom: 1px solid var(--outline, #e3e3e3);
}

.chat-settings__text {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.chat-settings__edit {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.chat-settings__add {
  flex: none;
  display: flex;
  align-items: flex-end;
  gap: 8px;
}

.chat-settings__field {
  flex: 1 1 0;
  min-width: 0;
}

.chat-settings__error {
  flex: 0 0 100%;
  margin: 0;
  font-size: 13.3px;
  color: var(--error-color, #b40a0f);
}
</style>
