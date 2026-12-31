import { computed, ref, watch, type Ref } from 'vue';
import { chatState } from './config';
import { closeQuickMessageEditor } from './session';
import { useChatTranslate } from './text';
import type { QuickMessage } from './types';
import { useOnScreen } from './useOnScreen';

/**
 * State of the confirmation before a quick message is deleted. The screen puts one `<FlexModal as-confirm>` in its template and binds `open`,
 * `message`, `confirm` and `cancel` to it; `save` is the one of useQuickMessageSave, so a refusal is shown where the screen shows its failures.
 */
export function useQuickMessageDelete(root: Ref<HTMLElement | null>, save: (list: QuickMessage[]) => Promise<boolean>) {
  const translate = useChatTranslate();
  const { inView } = useOnScreen(root);
  const pending = ref<QuickMessage | null>(null);

  const open = computed(() => pending.value !== null);
  const message = computed(() => {
    const text = pending.value?.Text;
    // a function, so that a `$&` in the sentence stays as it is
    return text === undefined ? '' : translate('CHAT_QUICK_DELETE_CONFIRM').replace('%text%', () => text);
  });

  function ask(item: QuickMessage) {
    pending.value = item;
  }

  function cancel() {
    pending.value = null;
  }

  async function confirm() {
    const id = pending.value?.Id;
    pending.value = null;
    if (id !== undefined && (await save(chatState().quickMessages.filter((entry) => entry.Id !== id)))) {
      // the deleted sentence may be open in the editor
      closeQuickMessageEditor();
    }
  }

  // the dialog sits in the body and would stay when the WebApplication shows another screen
  watch(inView, (shown) => {
    if (!shown) {
      cancel();
    }
  });

  return { open, message, ask, confirm, cancel };
}
