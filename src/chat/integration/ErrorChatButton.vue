<template>
  <span v-if="available" class="emt-chat-button">
    <FlexButton type="Secondary" size="M" icon-type="icon-comment" :text="$translate('CHAT_BUTTON')" :handle-click="() => openErrorChat(errorId)" />
    <ChatUnreadBadge class="emt-chat-button__badge" :count="unread" />
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { FlexButton } from '@fsdev/button';
import ChatUnreadBadge from '../components/ChatUnreadBadge.vue';
import { openErrorChat, useChatAvailable, useUnreadByError } from './errorChat';

/** Opens the chat of an error; nothing at all when the chat is not available. */
const props = defineProps<{ errorId: string }>();

const available = useChatAvailable();
const unreadByError = useUnreadByError();
const unread = computed(() => (available.value ? (unreadByError.value.get(props.errorId) ?? 0) : 0));
</script>

<style scoped>
/* The badge sits on the corner, out of the flow: the row of the button never moves when a message arrives. */
.emt-chat-button {
  position: relative;
  display: inline-flex;
}

.emt-chat-button__badge {
  position: absolute;
  top: -8px;
  right: -8px;
  pointer-events: none;
}
</style>
