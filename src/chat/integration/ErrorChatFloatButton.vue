<template>
  <div v-if="available" class="emt-chat-float">
    <button type="button" class="emt-chat-float__button" :aria-label="$translate('CHAT_BUTTON_ALL')" :title="$translate('CHAT_BUTTON_ALL')" @click="openErrorChat()">
      <i class="icon icon-comment" aria-hidden="true" />
    </button>
    <ChatUnreadBadge class="emt-chat-float__badge" :count="unread" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import ChatUnreadBadge from '../components/ChatUnreadBadge.vue';
import { chatState } from '../config';
import { openErrorChat, useChatAvailable } from './errorChat';

/** Opens all conversations; nothing at all when the chat is not available. It floats in the bottom right corner of the nearest positioned parent. */
const available = useChatAvailable();
const unread = computed(() => (available.value ? chatState().totalUnread : 0));
</script>

<style scoped>
/* Looks like the round action buttons of the visualization (colours, shadow, 24px to the edges), but 48px: the reporter works with the finger. */
.emt-chat-float {
  position: absolute;
  right: 24px;
  bottom: 24px;
  z-index: 1;
}

/* The mobile layout of the shell has its own ticket button in the bottom right corner, on top of the page. */
@media (max-width: 740px) {
  .emt-chat-float {
    right: auto;
    left: 24px;
  }
}

.emt-chat-float__button {
  width: 48px;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--selection, #83bb26);
  color: var(--text-inverted, #ffffff);
  font-size: 1.1rem;
  box-shadow: 0 0 9px 1px rgba(68, 60, 91, 0.21);
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}

.emt-chat-float__button:hover,
.emt-chat-float__button:active {
  background: var(--primary-dark, #343437);
}

.emt-chat-float__button:focus-visible {
  outline: 2px solid var(--text-body, #343437);
  outline-offset: 2px;
}

.emt-chat-float__badge {
  position: absolute;
  top: -4px;
  right: -4px;
  pointer-events: none;
}
</style>
