import { initializePlugin, type Initialize, store, moduleConfig, ConfigStore, MainMenuID } from '@fsdev/pluginapi';
import { MESSAGE_ID, handleMessageReceived } from './messageHandler';
import { registerOverlayComponent } from '@fsdev/overlay';
// FlexInput draws element-plus selects but ships none of their CSS; until now another module's CSS made them look right by chance
// (they lost their style whenever that module was not loaded). EMT brings what its own selects need, like the checkbox in the code editor.
import 'element-plus/es/components/select/style/css';
import { objectStore } from './stores/objectStore';
import { ADAPTIVE_WINDOW, APP_NAME, COMPONENT, EMT_PERMISSIONS, MENU, STORE_KEY } from './constants';
import { Utilities } from './utils/translations';
import { openWindowTrigger } from './utils/windows';

import { type HasAccessFn, type ModuleConfig } from './types';
import ReportPage from './components/ReportPage.vue';
import ReportWindow from './components/ReportWindow.vue';
import ErrorListPage from './components/ErrorListPage.vue';
import ErrorDetail from './components/ErrorDetail.vue';
import CatalogPage from './components/CatalogPage.vue';
import ErrorCodeEditor from './components/ErrorCodeEditor.vue';
import { registerWorkstations, withWorkstationMessages } from './workstations';

declare module '@fsdev/pluginapi' {
  interface ModuleConfigWrapper {
    [key: string]: ModuleConfig;
  }
}

/** The page the simple layout starts on: the report page (route of the main menu entry EMT and the menu item EMT_MENU_REPORT). */
const REPORT_ROUTE = '/EMT/EMT_MENU_REPORT';

/**
 * People who only report errors need one page. For them the WebApplication shows its simple layout (a slim bar with logo, language and user menu
 * instead of the navigation, see store/modules/layoutState.js there) and opens the report page. Everybody who may do more (manage errors, manage
 * the catalog) keeps the normal layout. The request follows the permissions of the user, which arrive after the login.
 */
function requestSimpleLayoutForReporters() {
  const isReporterOnly = (): boolean => {
    const hasAccess = store.getters['accessControl/hasAccess'] as HasAccessFn | undefined;
    if (typeof hasAccess !== 'function') {
      return false;
    }
    const has = (permission: string) => hasAccess('customizable', EMT_PERMISSIONS.MODULE_ID, EMT_PERMISSIONS.SCOPE_ID, permission);
    const { REPORT_ERRORS, MANAGE_ERRORS, MANAGE_CATALOG } = EMT_PERMISSIONS.PERMISSIONS;
    return has(REPORT_ERRORS) && !has(MANAGE_ERRORS) && !has(MANAGE_CATALOG);
  };

  store.watch(
    isReporterOnly,
    (simple: boolean) => {
      // a WebApplication without the simple layout has no such module: the request is skipped, everything stays as it was
      if (store.hasModule('layout')) {
        store.commit('layout/requestSimpleLayout', { id: APP_NAME, active: simple, homeRoute: REPORT_ROUTE });
      }
    },
    { immediate: true },
  );
}

/** The main menu entry EMT and its menu items (the report item is removed for people who manage, see hideReportMenuForManagers). */
const mainMenuEntry = {
  name: 'EMT',
  id: MENU.MAIN,
  icon: 'icon icon-warning',
};

const menuItems = [
  { id: MENU.REPORT, name: 'EMT_MENU_REPORT', priority: 1, componentId: COMPONENT.REPORT, permissionField: EMT_PERMISSIONS.PERMISSIONS.REPORT_ERRORS },
  { id: MENU.LIST, name: 'EMT_MENU_LIST', priority: 2, componentId: COMPONENT.LIST, permissionField: EMT_PERMISSIONS.PERMISSIONS.MANAGE_ERRORS },
];

function addEmtMenuEntry(item: (typeof menuItems)[number]) {
  ConfigStore.addMenuEntry({
    mainMenuEntry,
    menuItem: {
      id: item.id,
      name: item.name,
      collapsable: false,
      collapsed: false,
      priority: item.priority,
    },
    componentId: item.componentId,
    access: {
      moduleID: EMT_PERMISSIONS.MODULE_ID,
      scopeID: EMT_PERMISSIONS.SCOPE_ID,
      permissionField: item.permissionField,
    },
  });
}

/**
 * People who manage errors or the catalog have the error list and the tray entry "Report error"; the menu item EMT > "Report error" is only for
 * reporters, so it is removed for those who manage errors. The plugin API has no remove function, so the action of the WebApplication store is used when it exists
 * (otherwise the item just stays). Nothing is removed while the permissions are not known; a user who is reporter only again gets the item back.
 */
function hideReportMenuForManagers() {
  const reportItem = menuItems.find((item) => item.id === MENU.REPORT);
  const actions = (store as unknown as { _actions?: Record<string, unknown> })._actions;
  if (reportItem === undefined) {
    return;
  }
  if (actions?.['configStore/removeMenuEntry'] === undefined) {
    console.warn('[Emt] the WebApplication has no configStore/removeMenuEntry: the menu item "Report error" stays for people who manage errors');
    return;
  }

  let removed = false;
  /** true: manages (hide), false: reporter only (show), undefined: permissions not known yet. */
  const managesErrors = (): boolean | undefined => {
    const hasAccess = store.getters['accessControl/hasAccess'] as HasAccessFn | undefined;
    if (typeof hasAccess !== 'function') {
      return undefined;
    }
    const has = (permission: string) => hasAccess('customizable', EMT_PERMISSIONS.MODULE_ID, EMT_PERMISSIONS.SCOPE_ID, permission);
    const { REPORT_ERRORS, MANAGE_ERRORS } = EMT_PERMISSIONS.PERMISSIONS;
    // Only the error list replaces the item: somebody who manages the catalog only would be left with a main menu entry without an accessible child.
    if (has(MANAGE_ERRORS)) {
      return true;
    }
    return has(REPORT_ERRORS) ? false : undefined;
  };

  store.watch(
    managesErrors,
    (manages: boolean | undefined) => {
      if (manages === true && !removed) {
        removed = true;
        void store.dispatch('configStore/removeMenuEntry', { mainMenuEntry, menuItemId: MENU.REPORT });
      } else if (manages === false && removed) {
        removed = false;
        // Every re-add pushes the access of the item onto the main entry again (setAccessSettings of the WebApplication); this is accepted.
        addEmtMenuEntry(reportItem);
      }
    },
    { immediate: true },
  );
}

export const initialize: Initialize = (api) => {
  if (!initializePlugin(api)) {
    return {};
  }

  if (Object.values(moduleConfig)[0].Active !== true) {
    console.warn('[Emt] skip initialization because Active is not set to true and there is no message handling to activate it');
    return {};
  }

  store.registerModule(STORE_KEY, objectStore);

  // Lets showOverlay/failedResponse of @fsdev/overlay open their dialog in the host.
  registerOverlayComponent();

  ConfigStore.addComponent({ id: COMPONENT.REPORT, component: ReportPage });
  ConfigStore.addComponent({ id: COMPONENT.LIST, component: ErrorListPage });
  ConfigStore.addComponent({ id: COMPONENT.ERROR_DETAIL, component: ErrorDetail });
  ConfigStore.addComponent({ id: COMPONENT.CATALOG, component: CatalogPage });
  ConfigStore.addComponent({ id: COMPONENT.CODE_EDITOR, component: ErrorCodeEditor });
  ConfigStore.addComponent({ id: COMPONENT.REPORT_WINDOW, component: ReportWindow });

  // "Report error" on every screen: the tiles open in a window next to the current screen, so a reporter does not have to leave what they are doing.
  ConfigStore.addAdaptiveWindow({
    availableButtons: {
      back: false,
      close: true,
      fullscreen: true,
    },
    componentId: COMPONENT.REPORT_WINDOW,
    id: ADAPTIVE_WINDOW.REPORT,
    // The title in the header of the right sheet (as in statistics, feat/apply-new-control-component); the shell translates it.
    header: { title: 'EMT_REPORT_ERROR' },
  } as Parameters<typeof ConfigStore.addAdaptiveWindow>[0]);

  ConfigStore.addSystemTrayEntry({
    mainMenuEntry: { id: MENU.REPORT_TRAY, name: 'EMT_REPORT_ERROR', icon: 'icon-warning', priority: 1 },
    access: { moduleID: EMT_PERMISSIONS.MODULE_ID, scopeID: EMT_PERMISSIONS.SCOPE_ID, permissionField: EMT_PERMISSIONS.PERMISSIONS.REPORT_ERRORS },
    trigger: openWindowTrigger(ADAPTIVE_WINDOW.REPORT, 'large'),
  });

  ConfigStore.addAdaptiveWindow({
    availableButtons: {
      back: true,
      close: true,
      fullscreen: true,
    },
    componentId: COMPONENT.CODE_EDITOR,
    id: ADAPTIVE_WINDOW.CODE_EDITOR,
    // Fallback title; the opener (CatalogPage) sets new / edit as Options.headerTitle.
    header: { title: 'EMT_EDIT_CODE' },
  } as Parameters<typeof ConfigStore.addAdaptiveWindow>[0]);

  ConfigStore.addAdaptiveWindow({
    availableButtons: {
      back: true,
      close: true,
      fullscreen: true,
    },
    componentId: COMPONENT.ERROR_DETAIL,
    id: ADAPTIVE_WINDOW.ERROR_DETAIL,
    // Fallback title; the opener (openErrorDetail) sets the name of the problem as Options.headerTitle when it knows it.
    header: { title: 'EMT_DETAIL' },
  } as Parameters<typeof ConfigStore.addAdaptiveWindow>[0]);

  for (const item of menuItems) {
    addEmtMenuEntry(item);
  }

  // The error code catalog lives under Settings > EMT, like the other modules' administration screens.
  const moduleName = Object.values(moduleConfig)[0].ModuleInstanceNameTranslationKey || Object.values(moduleConfig)[0].ModuleInstanceName || 'EMT';

  ConfigStore.addMenuEntry({
    mainMenuEntry: MainMenuID.Settings,
    menuItem: {
      name: moduleName,
      id: MENU.SETTINGS,
      collapsable: false,
      collapsed: false,
    },
    subMenuItem: {
      name: 'EMT_MENU_CATALOG',
      id: MENU.CATALOG,
    },
    componentId: COMPONENT.CATALOG,
    access: {
      moduleID: EMT_PERMISSIONS.MODULE_ID,
      scopeID: EMT_PERMISSIONS.SCOPE_ID,
      permissionField: EMT_PERMISSIONS.PERMISSIONS.MANAGE_CATALOG,
    },
  });

  Utilities.sendCustomTranslations();
  requestSimpleLayoutForReporters();
  hideReportMenuForManagers();

  // Workstations (FEATURE-2026-002), only with Workstation.Enabled in the module config.
  const workstationsEnabled = registerWorkstations(Object.values(moduleConfig)[0].Workstation);

  return {
    messageHandler: {
      genericObjectHandlerIgnoreIDList: Object.values(MESSAGE_ID),
      messageHandler: workstationsEnabled ? withWorkstationMessages(handleMessageReceived) : handleMessageReceived,
    },
  };
};
