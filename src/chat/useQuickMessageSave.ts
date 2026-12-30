import { ref } from 'vue';
import { chatCommit, chatState } from './config';
import { CHAT_LIMITS } from './constants';
import { sendChatRequest } from './requests';
import { reasonKey, useChatTranslate } from './text';
import type { QuickMessage } from './types';

/** Saves the quick messages. Every change saves the whole list with the version it is based on, so nobody overwrites the change of somebody else. */
export function useQuickMessageSave() {
  const translate = useChatTranslate();
  const busy = ref(false);
  /** Why the last change was refused; '' = it was not. */
  const failure = ref('');

  async function save(list: QuickMessage[]): Promise<boolean> {
    if (busy.value) {
      return false;
    }
    busy.value = true;
    failure.value = '';
    const response = await sendChatRequest('funcSaveChatQuickMessages', { Items: list, ExpectedVersion: chatState().quickVersion });
    busy.value = false;

    if (response.Items !== undefined && response.Version !== undefined) {
      // also after a conflict: the list of somebody else, on which the next try is based
      chatCommit('quickLoaded', { items: response.Items, version: response.Version });
    }
    if (response.Successful) {
      return true;
    }

    // the backend shares some keys with the application around the chat; the texts are the ones of the chat
    const error = response.ValidationErrors?.find((entry) => entry.Field.endsWith('.Text'));
    failure.value = error === undefined ? translate(reasonKey(response.Reason)) : translate(error.MessageKey.replace(/^.*_VALIDATION_/, 'CHAT_VALIDATION_'), { max: CHAT_LIMITS.QUICK_MESSAGE_LENGTH });
    return false;
  }

  return { busy, failure, save };
}
