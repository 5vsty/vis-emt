<template>
  <div class="chat-bubble" :class="{ 'chat-bubble--own': own, 'chat-bubble--pending': state === 'sending' }">
    <div class="chat-bubble__meta">
      <span v-if="!own" class="chat-bubble__name">{{ name }}</span>
      <span>{{ state === 'sending' ? translate('CHAT_SENDING') : state === 'failed' ? translate('CHAT_NOT_SENT') : formatChatTime(at) }}</span>
    </div>
    <div class="chat-bubble__text">{{ text }}</div>
    <div v-if="state === 'failed'" class="chat-bubble__failed" role="alert">
      <span>{{ translate(sendFailureKey(reason)) }}</span>
      <span class="chat-bubble__actions">
        <FlexButton type="Secondary" size="S" :icon="false" :text="translate('CHAT_RETRY')" :handle-click="() => emit('retry')" />
        <FlexButton type="Transparent" size="S" :icon="false" :text="translate('CHAT_DISCARD')" :handle-click="() => emit('discard')" />
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { FlexButton } from '@fsdev/button';
import { formatChatTime, sendFailureKey, useChatTranslate } from '../text';

withDefaults(
  defineProps<{
    text: string;
    /** On the right, without a name. */
    own: boolean;
    name?: string;
    at?: number;
    state?: 'sent' | 'sending' | 'failed';
    reason?: string;
  }>(),
  { name: '', at: 0, state: 'sent', reason: '' },
);

const emit = defineEmits<{
  (event: 'retry'): void;
  (event: 'discard'): void;
}>();

const translate = useChatTranslate();
</script>

<style scoped>
.chat-bubble {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  align-self: flex-start;
  gap: 2px;
  max-width: 85%;
}

.chat-bubble--own {
  align-items: flex-end;
  align-self: flex-end;
}

.chat-bubble__meta {
  display: flex;
  gap: 8px;
  font-size: 12px;
  color: var(--gray-5c5c5c, #5c5c5c);
}

.chat-bubble__name {
  font-weight: 700;
  overflow-wrap: anywhere;
}

/* Line breaks of the sender stay, long words and links wrap. */
.chat-bubble__text {
  padding: 8px 12px;
  border: 1px solid var(--outline, #e3e3e3);
  border-radius: 6px;
  background: var(--neutral-50, #f5f5f5);
  color: var(--text-body, #343437);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.chat-bubble--own .chat-bubble__text {
  border-color: var(--success-bg, #ddf1bc);
  background: var(--success-bg, #ddf1bc);
}

.chat-bubble--pending .chat-bubble__text {
  opacity: 0.6;
}

.chat-bubble__failed {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  font-size: 13.3px;
  color: var(--error-color, #b40a0f);
}

.chat-bubble__actions {
  display: flex;
  gap: 4px;
}
</style>
