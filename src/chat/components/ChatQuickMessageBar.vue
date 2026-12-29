<template>
  <div v-if="items.length > 0" class="chat-quick" role="group" :aria-label="translate('CHAT_QUICK_MESSAGES')">
    <button v-for="item in items" :key="item.Id" type="button" class="chat-quick__item" :disabled="disabled" @click="emit('send', item.Text)">{{ item.Text }}</button>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { chatState } from '../config';
import { loadQuickMessages } from '../session';
import { useChatTranslate } from '../text';

defineProps<{
  /** While a message is on its way, so a double tap sends once. */
  disabled: boolean;
}>();

const emit = defineEmits<{ (event: 'send', text: string): void }>();

const translate = useChatTranslate();
const items = computed(() => chatState().quickMessages);

onMounted(() => void loadQuickMessages());
</script>

<style scoped>
/* At most two rows, then it scrolls in itself: many sentences must not push the conversation away. */
.chat-quick {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  max-height: 76px;
  overflow-y: auto;
}

.chat-quick__item {
  min-height: 34px;
  max-width: 100%;
  padding: 4px 12px;
  border: 1px solid var(--outline, #e3e3e3);
  border-radius: 17px;
  background: var(--background-primary-interface, #ffffff);
  color: var(--text-body, #343437);
  font: inherit;
  text-align: left;
  overflow-wrap: anywhere;
  cursor: pointer;
  touch-action: manipulation;
}

.chat-quick__item:hover:not(:disabled),
.chat-quick__item:active:not(:disabled) {
  background: var(--neutral-50, #f5f5f5);
}

.chat-quick__item:focus-visible {
  outline: 2px solid var(--text-body, #343437);
  outline-offset: -2px;
}

.chat-quick__item:disabled {
  color: var(--gray-5c5c5c, #5c5c5c);
  cursor: default;
}
</style>
