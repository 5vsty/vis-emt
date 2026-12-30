<template>
  <div class="chat-list" :aria-busy="state.listState === 'loading'">
    <FlexEmptyState v-if="state.listState === 'failed'" variant="error" :title="translate('CHAT_LOAD_FAILED')" :message="translate(reasonKey(state.listReason))" :retry-label="translate('CHAT_RETRY')" @retry="loadConversations()" />
    <FlexEmptyState v-else-if="state.listState !== 'ready'" variant="loading" :title="translate('CHAT_LOADING')" message="" />
    <FlexEmptyState v-else-if="state.conversations.length === 0" variant="empty" icon="icon-comment" :title="translate('CHAT_NO_CONVERSATIONS')" :message="translate('CHAT_NO_CONVERSATIONS_HINT')" />

    <template v-else>
      <ul class="chat-list__items">
        <li v-for="entry in state.conversations" :key="entry.Topic.TopicId" class="chat-list__item">
          <button type="button" class="chat-entry" :class="{ 'chat-entry--unread': entry.Unread > 0 }" @click="emit('select', entry.Topic.TopicId)">
            <span class="chat-entry__title" :title="topicTitle(entry.Topic)">{{ topicTitle(entry.Topic) }}</span>
            <span class="chat-entry__time">{{ formatChatListTime(entry.LastMessage?.At ?? entry.Topic.CreatedAt) }}</span>
            <span class="chat-entry__last">{{ lastText(entry.LastMessage) }}</span>
            <ChatUnreadBadge class="chat-entry__badge" :count="entry.Unread" />
          </button>
        </li>
      </ul>
      <FlexButton v-if="state.hasMore" class="chat-list__more" type="Secondary" size="M" :icon="false" :text="translate(busy ? 'CHAT_LOADING' : 'CHAT_MORE')" :state="busy ? 'Disabled' : 'Default'" :handle-click="more" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { FlexButton } from '@fsdev/button';
import { FlexEmptyState } from '@fsdev/emptystate';
import { chatState } from '../config';
import { loadConversations, loadMoreConversations } from '../session';
import { formatChatListTime, reasonKey, topicTitle, useChatTranslate } from '../text';
import type { ChatMessage } from '../types';
import ChatUnreadBadge from './ChatUnreadBadge.vue';

const emit = defineEmits<{ (event: 'select', topicId: string): void }>();

const translate = useChatTranslate();
const state = computed(chatState);
const busy = ref(false);

function lastText(message: ChatMessage | null): string {
  if (message === null) {
    return translate('CHAT_NO_MESSAGES');
  }
  return `${message.UserId === state.value.userId ? translate('CHAT_YOU') : message.UserName}: ${message.Text}`;
}

async function more() {
  busy.value = true;
  await loadMoreConversations();
  busy.value = false;
}
</script>

<style scoped>
.chat-list {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
}

.chat-list__items {
  list-style: none;
  margin: 0;
  padding: 0;
}

/* The WebApplication gives every li a margin. */
.chat-list__item {
  margin: 0;
  padding: 0;
  border-bottom: 1px solid var(--outline, #e3e3e3);
}

.chat-entry {
  width: 100%;
  min-height: 56px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 4px 12px;
  padding: 8px;
  border: 0;
  background: transparent;
  color: var(--text-body, #343437);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.chat-entry:hover,
.chat-entry:active {
  background: var(--neutral-50, #f5f5f5);
}

.chat-entry:focus-visible {
  outline: 2px solid var(--text-body, #343437);
  outline-offset: -2px;
}

.chat-entry__title,
.chat-entry__last {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chat-entry__title {
  font-weight: 700;
}

.chat-entry__time,
.chat-entry__last {
  font-size: 13.3px;
  color: var(--gray-5c5c5c, #5c5c5c);
}

.chat-entry--unread .chat-entry__last {
  font-weight: 700;
  color: var(--text-body, #343437);
}

.chat-entry__badge {
  justify-self: end;
}

.chat-list__more {
  margin: 8px;
}
</style>
