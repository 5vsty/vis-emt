import { ConfigStore, store } from '@fsdev/pluginapi';
import { getEventBus } from '@fsdev/eventbus/eventBus.js';
import { EMT_PERMISSIONS, MESSAGE_ID, STORE_KEY } from '@/constants';
import { chatState, setChatHost } from '../config';
import { CHAT_HOST_EVENTS } from '../constants';
import { handleChatMessages } from '../messageHandler';
import { refreshConversations, startChatSession } from '../session';
import { chatStore } from '../store';
import ChatWindow from '../components/ChatWindow.vue';
import { canChat, enableErrorChat, hasChatPermission } from './errorChat';
import cz from '../translation/cz.json';
import de from '../translation/de.json';
import en from '../translation/en.json';
import fr from '../translation/fr.json';
import it from '../translation/it.json';
import pl from '../translation/pl.json';

const CHAT_STORE_KEY = 'plugins.emt.chatStore';

const CHAT_ID = {
  WINDOW_COMPONENT: 'd751ef16-8f99-412d-bae2-e63bda959a91',
  WINDOW: '3b0725dc-97c9-4904-93b9-1499fd4186f0',
  TRAY: '225cde82-7f13-4182-abfa-785997d243af',
  BADGE: '2374edfa-572d-4a3c-a662-9a12242f7528',
} as const;

const MANAGERS = {
  moduleID: EMT_PERMISSIONS.MODULE_ID,
  scopeID: EMT_PERMISSIONS.SCOPE_ID,
  permissionField: EMT_PERMISSIONS.PERMISSIONS.MANAGE_ERRORS,
};

/**
 * The chat about errors. Only with `Chat.Enabled: true` in the module config; otherwise nothing is registered and EMT is as before. Must be
 * called once (after the `initialized` check of the plugin), a second registration would empty the store.
 * Returns true when the chat was registered.
 */
export function registerChat(config: { Enabled?: boolean } | undefined): boolean {
  if (config?.Enabled !== true) {
    return false;
  }

  try {
    store.registerModule(CHAT_STORE_KEY, chatStore);
    setChatHost({
      messageId: MESSAGE_ID.EMT,
      storeKey: CHAT_STORE_KEY,
      windowId: CHAT_ID.WINDOW,
      hasAccess: canChat,
      canManageQuickMessages: () => hasChatPermission(MANAGERS.permissionField),
    });
    getEventBus().emit(CHAT_HOST_EVENTS.EVENT_ADD_MODULE_TRANSLATIONS, { de, en, fr, cz, it, pl });

    ConfigStore.addComponent({ id: CHAT_ID.WINDOW_COMPONENT, component: ChatWindow });
    ConfigStore.addAdaptiveWindow({
      availableButtons: { back: true, close: true, fullscreen: true },
      componentId: CHAT_ID.WINDOW_COMPONENT,
      id: CHAT_ID.WINDOW,
      header: { title: 'CHAT_TITLE' },
    } as Parameters<typeof ConfigStore.addAdaptiveWindow>[0]);

    enableErrorChat();
    startChatSession();
    // a reported error is in the list of its reporter at once, also without a message
    store.watch(() => store.getters[`${STORE_KEY}/getErrorsVersion`] as unknown, refreshConversations);
    registerTray();
    return true;
  } catch (error) {
    // the chat must not take the error management down with it
    console.error('[Emt][Chat] initialization failed', error);
    return false;
  }
}

/** Managers have no page of EMT that is always open: the entry in the system tray shows the unread messages and opens the list. */
function registerTray() {
  const badge = (value: number) => ({ id: CHAT_ID.BADGE, visible: value > 0, position: 'top-right' as const, color: 'ERROR' as const, value });
  ConfigStore.addSystemTrayBadge(badge(0));
  ConfigStore.addSystemTrayEntry({
    mainMenuEntry: { id: CHAT_ID.TRAY, name: 'CHAT_TITLE', icon: 'icon-comment' },
    trigger: JSON.stringify([
      { Type: 'pageSwitch', Value: { PageType: 'adaptive', OnClick: 'closeAll', Position: 'right' } },
      { Type: 'pageSwitch', Delayed: true, Value: { PageType: 'adaptive', Id: CHAT_ID.WINDOW, Position: 'right', Size: 'small', OnClick: 'open' } },
    ]),
    badges: [CHAT_ID.BADGE],
    access: MANAGERS,
  });
  store.watch(
    () => (hasChatPermission(MANAGERS.permissionField) ? chatState().totalUnread : 0),
    (value: number) => ConfigStore.updateSystemTrayBadge(badge(value)),
  );
}

/** Wraps the message handler of EMT, which ignores the messages of the chat. */
export function withChatMessages(handler: (msgJson: { ID?: string }[]) => void) {
  return (msgJson: { ID?: string }[]) => {
    try {
      handleChatMessages(msgJson);
    } catch (error) {
      console.error('[Emt][Chat] message handling failed', error);
    }
    handler(msgJson);
  };
}
