<template>
  <section ref="root" class="chat-window" :aria-label="translate('CHAT_TITLE')">
    <QuickMessageSettings v-if="managing" @close="managingRequested = false" />

    <!-- Really hidden and not only covered: what nobody sees must not count as read. It stays mounted, so the conversation is as it was left. -->
    <div v-show="!managing" class="chat-window__content">
      <FlexCallout v-if="notice !== ''" tone="info" icon="icon-info">
        {{ notice }}
        <template #end><FlexButton type="Transparent" size="S" icon-type="icon-cross" :label="false" :aria-label="translate('CHAT_CLOSE')" :handle-click="() => (notice = '')" /></template>
      </FlexCallout>

      <header v-if="current !== '' || canManage" class="chat-window__header">
        <template v-if="current !== ''">
          <FlexButton type="Transparent" size="M" icon-type="icon-arrow-left" :label="false" :aria-label="translate('CHAT_BACK')" :title="translate('CHAT_BACK')" :handle-click="() => show('')" />
          <div class="chat-window__topic">
            <h3 class="chat-window__title" :title="title">{{ title }}</h3>
            <p v-if="subtitle !== ''" class="chat-window__subtitle" :title="subtitle">{{ subtitle }}</p>
          </div>
        </template>
        <!-- next to the title of a conversation there is only room for the icon -->
        <FlexButton
          v-if="canManage"
          class="chat-window__manage"
          type="Transparent"
          size="M"
          icon-type="icon-cog"
          :label="current === ''"
          :text="translate('CHAT_QUICK_MESSAGES')"
          :aria-label="translate('CHAT_QUICK_MESSAGES')"
          :title="translate('CHAT_QUICK_MESSAGES')"
          :handle-click="() => (managingRequested = true)"
        />
      </header>

      <ChatThread v-if="current !== ''" :key="current" :topic-id="current" />
      <ChatConversationList v-else @select="show" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { FlexButton } from '@fsdev/button';
import { FlexCallout } from '@fsdev/callout';
import { chatCommit, chatState, getChatHost } from '../config';
import { refreshConversations } from '../session';
import { topicTitle, useChatTranslate } from '../text';
import { useOnScreen } from '../useOnScreen';
import { useFitToViewport } from '@/composables/useFitToViewport';
import ChatConversationList from './ChatConversationList.vue';
import ChatThread from './ChatThread.vue';
import QuickMessageSettings from './QuickMessageSettings.vue';

/** An adaptive window: the list, the conversation chosen from it, and for managers the quick messages on top of both. The props are the options of the window. */
const props = withDefaults(
  defineProps<{
    /** Opens this conversation at once; empty = the list. */
    topicId?: string;
    /** Both come from the WebApplication and must not land on the root element. */
    headerTitle?: string;
    activeTab?: unknown;
  }>(),
  { topicId: '', headerTitle: '', activeTab: undefined },
);

const translate = useChatTranslate();
const root = ref<HTMLElement | null>(null);
const { inView } = useOnScreen(root);
// On narrow screens (<= 740px) the adaptive window has no height of its own for its content: without this the chat is 0px high. 16 = its bottom padding + 1.
useFitToViewport(root, () => window.innerWidth <= 740, [], 16);

const current = ref(props.topicId);
const notice = ref('');

const canManage = computed(() => getChatHost().canManageQuickMessages());
const managingRequested = ref(false);
const managing = computed(() => managingRequested.value && canManage.value);

const topic = computed(() => chatState().threads[current.value]?.topic ?? chatState().conversations.find((entry) => entry.Topic.TopicId === current.value)?.Topic);
const title = computed(() => (topic.value === undefined ? '' : topicTitle(topic.value)));
const subtitle = computed(() => (topic.value === undefined ? '' : [topic.value.Context, topic.value.OwnerName].filter((part) => part !== '').join(' · ')));

function show(topicId: string) {
  notice.value = '';
  current.value = topicId;
  managingRequested.value = false;
}

refreshConversations();

watch(() => props.topicId, show);
watch(
  () => chatState().requested.serial,
  () => {
    if (inView.value) {
      show(chatState().requested.topicId);
    }
  },
);

// the topic ended: back to the list, and say why the conversation is gone; quick messages that are being edited stay open
watch(
  () => current.value !== '' && chatState().closed[current.value] === true,
  (closed) => {
    if (closed) {
      current.value = '';
      notice.value = translate('CHAT_REASON_TopicClosed');
    }
  },
  { immediate: true },
);

watch(inView, (shown) => chatCommit('setWindowShown', shown));
onBeforeUnmount(() => {
  if (inView.value) {
    chatCommit('setWindowShown', false);
  }
});
</script>

<style scoped>
.chat-window {
  flex: 1 1 0;
  min-height: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
}

.chat-window__content {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.chat-window__header {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--outline, #e3e3e3);
}

.chat-window__topic {
  min-width: 0;
}

.chat-window__manage {
  flex: none;
  margin-left: auto;
}

.chat-window__title,
.chat-window__subtitle {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chat-window__title {
  font-size: 1rem;
  font-weight: 700;
  line-height: 1.3;
  color: var(--text-body, #343437);
}

.chat-window__subtitle {
  font-size: 13.3px;
  line-height: 1.3;
  color: var(--gray-5c5c5c, #5c5c5c);
}
</style>
