import { chatCommit } from './config';
import { isChatConversationChanged, isChatMessageAdded, isChatQuickMessagesChanged, isOpenChat } from './messages';
import { resolveChatRequest } from './requests';
import { openChat, refreshConversations, refreshQuickMessages } from './session';

/** Handles the chat messages of a batch; they are recognised by their func keys. All others are left alone. */
export function handleChatMessages(msgJson: unknown) {
  if (!Array.isArray(msgJson)) {
    return;
  }

  for (const msg of msgJson as unknown[]) {
    if (isChatMessageAdded(msg)) {
      chatCommit('messageAdded', { topicId: msg.funcChatMessageAdded, message: msg.Message });
      refreshConversations();
    } else if (isChatConversationChanged(msg)) {
      if (msg.ChangeType === 'Deleted') {
        chatCommit('topicClosed', msg.TopicId);
      }
      refreshConversations();
    } else if (isChatQuickMessagesChanged(msg)) {
      refreshQuickMessages();
    } else if (isOpenChat(msg)) {
      openChat(msg.TopicId);
    } else {
      resolveChatRequest(msg);
    }
  }
}
