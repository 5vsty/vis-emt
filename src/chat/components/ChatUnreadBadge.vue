<template>
  <span v-if="count > 0" class="chat-badge" role="status" :aria-label="translate('CHAT_UNREAD', { count })">{{ unreadText(count) }}</span>
</template>

<script setup lang="ts">
import { unreadText, useChatTranslate } from '../text';

/** The number of unread messages; nothing at all for 0. The caller places it. */
defineProps<{ count: number }>();

const translate = useChatTranslate();
</script>

<style scoped>
.chat-badge {
  box-sizing: border-box;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 10px;
  background: var(--error-color, #b40a0f);
  color: var(--text-inverted, #ffffff);
  font-size: 12px;
  font-weight: 700;
  line-height: 1;
}
</style>
