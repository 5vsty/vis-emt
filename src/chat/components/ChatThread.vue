<template>
  <div ref="root" class="chat-thread">
    <FlexEmptyState v-if="thread === undefined && failure !== ''" variant="error" :title="translate('CHAT_LOAD_FAILED')" :message="translate(reasonKey(failure))" :retry-label="translate('CHAT_RETRY')" @retry="load" />
    <FlexEmptyState v-else-if="thread === undefined" variant="loading" :title="translate('CHAT_LOADING')" message="" />

    <template v-else>
      <div class="chat-thread__scroll-wrap">
        <div ref="scroller" class="chat-thread__scroll" role="log" :aria-label="translate('CHAT_TITLE')" tabindex="0" @scroll="onScroll">
          <FlexButton v-if="hasOlder" class="chat-thread__older" type="Transparent" size="S" :icon="false" :text="translate(loadingOlder ? 'CHAT_LOADING' : 'CHAT_OLDER')" :state="loadingOlder ? 'Disabled' : 'Default'" :handle-click="loadOlder" />
          <FlexEmptyState v-if="thread.messages.length === 0 && outgoing.length === 0" class="chat-thread__empty" variant="empty" icon="icon-comment" :title="translate('CHAT_NO_MESSAGES')" :message="translate('CHAT_NO_MESSAGES_HINT')" />
          <ChatMessageBubble v-for="message in thread.messages" :key="message.Seq" :text="message.Text" :own="message.UserId === thread.userId" :name="message.UserName" :at="message.At" />
          <ChatMessageBubble
            v-for="message in outgoing"
            :key="message.id"
            own
            :text="message.text"
            :state="message.state"
            :reason="message.reason"
            @retry="retryMessage(topicId, message)"
            @discard="chatCommit('removeOutgoing', { topicId, id: message.id })"
          />
        </div>
        <FlexButton v-if="newBelow" class="chat-thread__new" type="Primary" size="S" icon-type="icon-arrow-down" :text="translate('CHAT_NEW_MESSAGES')" :handle-click="scrollToEnd" />
      </div>

      <!-- The conversation stays readable when only the reading again failed. -->
      <FlexCallout v-if="failure !== ''" tone="warning" icon="icon-warning">
        {{ translate(reasonKey(failure)) }}
        <template #end><FlexButton type="Secondary" size="S" :icon="false" :text="translate('CHAT_RETRY')" :handle-click="load" /></template>
      </FlexCallout>

      <template v-if="thread.canSend">
        <!-- only for whoever has the question; the answering side writes the quick messages but does not send them -->
        <ChatQuickMessageBar v-if="thread.side === 'Owner'" :disabled="outgoing.some((message) => message.state === 'sending')" @send="send" />
        <ChatComposer :model-value="draft" @update:model-value="setDraft" @send="sendDraft" />
      </template>
      <FlexCallout v-else tone="info" icon="icon-info">{{ translate('CHAT_REASON_LimitReached') }}</FlexCallout>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { FlexButton } from '@fsdev/button';
import { FlexCallout } from '@fsdev/callout';
import { FlexEmptyState } from '@fsdev/emptystate';
import { chatCommit, chatState, getChatHost } from '../config';
import { loadMessages, markRead, retryMessage, sendMessage } from '../session';
import { reasonKey, useChatTranslate } from '../text';
import { useOnScreen } from '../useOnScreen';
import ChatComposer from './ChatComposer.vue';
import ChatMessageBubble from './ChatMessageBubble.vue';
import ChatQuickMessageBar from './ChatQuickMessageBar.vue';

/** One conversation. The caller gives it a key per topic, so it never changes its topic. */
const props = defineProps<{ topicId: string }>();

/** How near to an edge (px) counts as being there. */
const EDGE = 40;

const translate = useChatTranslate();
const root = ref<HTMLElement | null>(null);
const scroller = ref<HTMLElement | null>(null);
const { inView, tabVisible } = useOnScreen(root);

const thread = computed(() => chatState().threads[props.topicId]);
const outgoing = computed(() => chatState().outbox[props.topicId] ?? []);
const draft = computed(() => chatState().drafts[props.topicId] ?? '');
const failure = ref('');
const loadingOlder = ref(false);
const newBelow = ref(false);
/** Whether the end is on the screen; as of the last scroll event, so before new messages are drawn. */
let atEnd = true;

const firstSeq = computed(() => thread.value?.messages[0]?.Seq ?? 0);
const lastMessage = computed(() => thread.value?.messages[thread.value.messages.length - 1]);
const hasOlder = computed(() => firstSeq.value > 1);

async function load() {
  failure.value = '';
  failure.value = await loadMessages(props.topicId);
}

/** Puts the older messages on top without moving what is being read. */
async function loadOlder() {
  if (loadingOlder.value || !hasOlder.value) {
    return;
  }
  loadingOlder.value = true;
  const before = scroller.value === null ? 0 : scroller.value.scrollHeight - scroller.value.scrollTop;
  failure.value = await loadMessages(props.topicId, firstSeq.value);
  await nextTick();
  if (scroller.value !== null) {
    scroller.value.scrollTop = scroller.value.scrollHeight - before;
  }
  loadingOlder.value = false;
}

function onScroll() {
  const element = scroller.value;
  if (element === null || element.clientHeight === 0) {
    return; // hidden behind another window
  }
  atEnd = element.scrollHeight - element.scrollTop - element.clientHeight < EDGE;
  if (atEnd) {
    newBelow.value = false;
  }
  if (element.scrollTop < EDGE && failure.value === '') {
    void loadOlder();
  }
}

function scrollToEnd() {
  newBelow.value = false;
  atEnd = true;
  void nextTick(() => {
    if (scroller.value !== null) {
      scroller.value.scrollTop = scroller.value.scrollHeight;
    }
  });
}

function setDraft(text: string) {
  chatCommit('setDraft', { topicId: props.topicId, text });
}

function send(text: string) {
  sendMessage(props.topicId, text);
  scrollToEnd();
}

function sendDraft(text: string) {
  setDraft('');
  send(text);
}

onMounted(load);

// after a reconnect, and when the permission comes back, what was missed is read
watch([() => chatState().connections, () => getChatHost().hasAccess()], () => {
  if (getChatHost().hasAccess()) {
    void load();
  }
});

watch(
  () => lastMessage.value?.Seq,
  (seq, previous) => {
    if (seq === undefined) {
      return;
    }
    if (previous === undefined || atEnd) {
      scrollToEnd();
    } else if (lastMessage.value?.UserId !== thread.value?.userId) {
      newBelow.value = true;
    }
  },
  { immediate: true },
);

// shown again: a hidden element loses its scroll position
watch(inView, (visible) => {
  if (visible && atEnd) {
    scrollToEnd();
  }
});

/** Read is what somebody could really see: the window is on the screen and so is the browser tab. */
watch(
  [() => lastMessage.value?.Seq ?? 0, () => thread.value?.readSeq ?? 0, inView, tabVisible],
  ([last, read, visible, tab]) => {
    if (visible && tab && last > read) {
      void markRead(props.topicId, last);
    }
  },
  { immediate: true },
);
</script>

<style scoped>
.chat-thread {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.chat-thread__scroll-wrap {
  position: relative;
  flex: 1 1 0;
  min-height: 0;
  display: flex;
}

.chat-thread__scroll {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 8px 4px;
  overflow-y: auto;
  /* loadOlder keeps the position itself */
  overflow-anchor: none;
}

/* White like the messages around it, and in the middle of the conversation. Two classes, to win over the styles of FlexEmptyState. */
.chat-thread .chat-thread__empty {
  flex: 1 0 auto;
  gap: 4px;
  background: var(--background-primary-interface, #ffffff);
}

.chat-thread .chat-thread__empty :deep(.fses-state__icon) {
  justify-self: center;
  margin: 0 auto 4px;
  text-align: center;
}

.chat-thread__older {
  align-self: center;
  flex: none;
}

.chat-thread__new {
  position: absolute;
  bottom: 8px;
  left: 50%;
  transform: translateX(-50%);
}
</style>
