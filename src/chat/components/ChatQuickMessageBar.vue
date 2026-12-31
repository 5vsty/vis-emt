<template>
  <div v-if="items.length > 0" class="chat-quick" role="group" :aria-label="translate('CHAT_QUICK_MESSAGES')" @wheel="onWheel">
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

/** The plain wheel of a mouse moves the row sideways; the browser does that only with Shift. */
function onWheel(event: WheelEvent) {
  // Ctrl zooms; Shift and a touchpad moving sideways already work
  if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) {
    return;
  }
  const row = event.currentTarget as HTMLElement;
  const before = row.scrollLeft;
  // Firefox may count in lines instead of pixels
  row.scrollLeft += event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 16 : event.deltaY;
  if (row.scrollLeft !== before) {
    event.preventDefault();
  }
}

onMounted(() => void loadQuickMessages());
</script>

<style scoped>
/* One row that scrolls sideways: many sentences must not push the conversation away. */
.chat-quick {
  flex: none;
  display: flex;
  gap: 8px;
  overflow-x: auto;
  /* keeps the scrollbar off the sentences */
  padding-bottom: 4px;
}

/* A thin bar to drag, without the border the host gives every scrollbar. No scrollbar-width or scrollbar-color here: Chromium would then ignore these rules. */
.chat-quick::-webkit-scrollbar {
  height: 4px;
  border: none;
}

.chat-quick::-webkit-scrollbar-track {
  background: transparent;
}

.chat-quick::-webkit-scrollbar-thumb {
  border-radius: 2px;
  background: var(--gray-c4c4c4, #c4c4c4);
}

.chat-quick::-webkit-scrollbar-thumb:hover,
.chat-quick::-webkit-scrollbar-thumb:active {
  background: var(--gray-5c5c5c, #5c5c5c);
}

/* Firefox */
@supports not selector(::-webkit-scrollbar) {
  .chat-quick {
    scrollbar-width: thin;
    scrollbar-color: var(--gray-c4c4c4, #c4c4c4) transparent;
  }
}

.chat-quick__item {
  flex: none;
  min-height: 34px;
  padding: 4px 12px;
  border: 1px solid var(--outline, #e3e3e3);
  border-radius: 4px;
  background: var(--neutral-50, #f5f5f5);
  color: var(--text-body, #343437);
  font: inherit;
  font-size: 13.3px;
  white-space: nowrap;
  cursor: pointer;
  touch-action: manipulation;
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
