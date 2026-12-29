<template>
  <form class="chat-composer" @submit.prevent="submit">
    <FlexInput
      class="chat-composer__field"
      type="textarea"
      :rows="2"
      :model-value="modelValue"
      :label="translate('CHAT_INPUT')"
      :placeholder="translate('CHAT_INPUT')"
      :clearable="false"
      :maxlength="CHAT_LIMITS.MESSAGE_LENGTH"
      @update:model-value="emit('update:modelValue', String($event ?? ''))"
      @keydown="onKeydown"
    />
    <FlexButton type="Primary" size="M" :icon="false" :text="translate('CHAT_SEND')" :state="modelValue.trim() === '' ? 'Disabled' : 'Default'" :handle-click="submit" />
    <p v-if="left <= 100" class="chat-composer__left" aria-live="polite">{{ translate('CHAT_CHARACTERS_LEFT', { count: left }) }}</p>
  </form>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { FlexButton } from '@fsdev/button';
import { FlexInput } from '@fsdev/input';
import { CHAT_LIMITS } from '../constants';
import { useChatTranslate } from '../text';

const props = defineProps<{ modelValue: string }>();

const emit = defineEmits<{
  (event: 'update:modelValue', text: string): void;
  (event: 'send', text: string): void;
}>();

const translate = useChatTranslate();
const left = computed(() => CHAT_LIMITS.MESSAGE_LENGTH - props.modelValue.length);

function submit() {
  const text = props.modelValue.trim();
  if (text !== '') {
    emit('send', text);
  }
}

/** Enter sends, Shift+Enter is a new line; the Enter that ends the composition of an input method (e.g. Vietnamese) does neither. */
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    submit();
  }
}
</script>

<style scoped>
.chat-composer {
  flex: none;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
  gap: 8px;
}

.chat-composer__field {
  min-width: 0;
}

.chat-composer__left {
  grid-column: 1 / -1;
  margin: 0;
  font-size: 12px;
  color: var(--gray-5c5c5c, #5c5c5c);
}

/* The mobile layout of the shell keeps its ticket button in the bottom right corner, on top of the window: Send stays beside it. */
@media (max-width: 740px) {
  .chat-composer {
    padding-right: 72px;
  }
}
</style>
