import { ConfigStore, MainMenuID, store } from '@fsdev/pluginapi';
import { getEventBus } from '@fsdev/eventbus/eventBus.js';
import { EMT_PERMISSIONS, MESSAGE_ID, STORE_KEY } from '@/constants';
import { chatState, setChatHost } from '../config';
import { CHAT_HOST_EVENTS } from '../constants';
import { handleChatMessages } from '../messageHandler';
import { refreshConversations, startChatSession } from '../session';
import { chatStore } from '../store';
import ChatWindow from '../components/ChatWindow.vue';
import QuickMessageEditor from '../components/QuickMessageEditor.vue';
import QuickMessagePage from '../components/QuickMessagePage.vue';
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
  QUICK_COMPONENT: '7e0a4c52-91d6-4b3f-8c1e-5d2f6a9b3e70',
  QUICK_EDITOR_COMPONENT: '1f9d3b68-5ac4-4e07-a2b6-c08e7d41f593',
  QUICK_EDITOR: 'a86e20d7-3b15-4c9a-9f42-6e7bd05c81fa',
  QUICK_MENU: 'c4b81f6d-2e37-4a95-b0d8-93f1e7a65c24',
} as const;

/** The entry of EMT in the settings, below which the page of the quick messages is added. */
export interface SettingsMenuItem {
  id: string;
  name: string;
  collapsable: boolean;
  collapsed: boolean;
}

/** Answer the questions and write the quick messages; the backend checks it again. */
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
export function registerChat(config: { Enabled?: boolean } | undefined, settingsMenuItem: SettingsMenuItem): boolean {
  if (config?.Enabled !== true) {
    return false;
  }

  try {
    store.registerModule(CHAT_STORE_KEY, chatStore);
    setChatHost({
      messageId: MESSAGE_ID.EMT,
      storeKey: CHAT_STORE_KEY,
      windowId: CHAT_ID.WINDOW,
      quickMessageWindowId: CHAT_ID.QUICK_EDITOR,
      hasAccess: canChat,
    });
    getEventBus().emit(CHAT_HOST_EVENTS.EVENT_ADD_MODULE_TRANSLATIONS, { de, en, fr, cz, it, pl });

    ConfigStore.addComponent({ id: CHAT_ID.WINDOW_COMPONENT, component: ChatWindow });
    ConfigStore.addAdaptiveWindow({
      availableButtons: { back: true, close: true, fullscreen: true },
      componentId: CHAT_ID.WINDOW_COMPONENT,
      id: CHAT_ID.WINDOW,
      header: { title: 'CHAT_TITLE' },
    } as Parameters<typeof ConfigStore.addAdaptiveWindow>[0]);

    ConfigStore.addComponent({ id: CHAT_ID.QUICK_COMPONENT, component: QuickMessagePage });
    ConfigStore.addComponent({ id: CHAT_ID.QUICK_EDITOR_COMPONENT, component: QuickMessageEditor });
    ConfigStore.addAdaptiveWindow({
      availableButtons: { back: true, close: true, fullscreen: true },
      componentId: CHAT_ID.QUICK_EDITOR_COMPONENT,
      id: CHAT_ID.QUICK_EDITOR,
      header: { title: 'CHAT_QUICK_EDIT_TITLE' },
    } as Parameters<typeof ConfigStore.addAdaptiveWindow>[0]);
    ConfigStore.addMenuEntry({
      mainMenuEntry: MainMenuID.Settings,
      menuItem: settingsMenuItem,
      subMenuItem: { id: CHAT_ID.QUICK_MENU, name: 'CHAT_QUICK_MESSAGES' },
      componentId: CHAT_ID.QUICK_COMPONENT,
      access: MANAGERS,
    });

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
