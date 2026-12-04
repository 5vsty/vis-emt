import { ConfigStore, MainMenuID, store } from '@fsdev/pluginapi';
import { getEventBus } from '@fsdev/eventbus/eventBus.js';
import { WORKSTATION_ADAPTIVE_WINDOW, WORKSTATION_COMPONENT, WORKSTATION_HOST_EVENTS, WORKSTATION_MENU, WORKSTATION_PERMISSIONS, WORKSTATION_STORE_KEY } from './constants';
import { setWorkstationConfig } from './config';
import { startMarkerProvider } from './markerProvider';
import { startWorkstationSession } from './session';
import { startWorkstationModeController } from './viewMode/workstationModeController';
import { workstationStore } from './store';
import type { WorkstationModuleConfig } from './types';
import WorkstationManager from './components/WorkstationManager.vue';
import WorkstationWindow from './components/WorkstationWindow.vue';
import cz from './translation/cz.json';
import de from './translation/de.json';
import en from './translation/en.json';
import fr from './translation/fr.json';
import it from './translation/it.json';
import pl from './translation/pl.json';

export { withWorkstationMessages } from './messageHandler';

/**
 * Workstations (FEATURE-2026-002) inside the EMT plugin. Runs only when the EMT module config has
 * `Workstation.Enabled: true` (FR-14); otherwise nothing is registered (no menu, no view mode, no markers) and EMT
 * behaves as before.
 * Returns true when the feature was registered.
 */
export function registerWorkstations(config: WorkstationModuleConfig | undefined): boolean {
  if (config?.Enabled !== true) {
    return false;
  }

  try {
    setWorkstationConfig(config);
    store.registerModule(WORKSTATION_STORE_KEY, workstationStore);

    ConfigStore.addComponent({ id: WORKSTATION_COMPONENT.MANAGER, component: WorkstationManager });
    ConfigStore.addComponent({ id: WORKSTATION_COMPONENT.WINDOW, component: WorkstationWindow });

    ConfigStore.addAdaptiveWindow({
      availableButtons: {
        back: true,
        close: true,
        fullscreen: true,
      },
      componentId: WORKSTATION_COMPONENT.WINDOW,
      id: WORKSTATION_ADAPTIVE_WINDOW,
      // Fallback title in the header of the right sheet (as the EMT windows); the opener sets new / existing as Options.headerTitle.
      header: { title: 'WORKSTATION_TITLE' },
    } as Parameters<typeof ConfigStore.addAdaptiveWindow>[0]);

    // Settings > Data Management > Workstations, next to Device Types (same parent id as VIS/device-manager).
    ConfigStore.addMenuEntry({
      mainMenuEntry: MainMenuID.Settings,
      menuItem: {
        id: WORKSTATION_MENU.DATA_MANAGER,
        name: 'DATA_MANAGER',
        collapsable: false,
        collapsed: false,
      },
      subMenuItem: {
        id: WORKSTATION_MENU.WORKSTATIONS,
        name: 'WORKSTATION_MENU',
        priority: WORKSTATION_MENU.PRIORITY,
      },
      componentId: WORKSTATION_COMPONENT.MANAGER,
      access: {
        moduleID: WORKSTATION_PERMISSIONS.MODULE_ID,
        scopeID: WORKSTATION_PERMISSIONS.SCOPE_ID,
        permissionField: WORKSTATION_PERMISSIONS.PERMISSIONS.READ,
      },
    });

    // Separate translation files, sent as a second EVENT_ADD_MODULE_TRANSLATIONS; the host merges them (ADR-007).
    getEventBus().emit(WORKSTATION_HOST_EVENTS.EVENT_ADD_MODULE_TRANSLATIONS, { de, en, fr, cz, it, pl });

    // Provider first: it must watch the store before the session's first snapshot arrives.
    startMarkerProvider();
    startWorkstationSession();
    // View mode "Workstation" (05 ADR-012): remembers the URL's viewMode now, registers once the map context allows it.
    startWorkstationModeController(typeof window === 'undefined' ? '' : window.location.search);
    return true;
  } catch (error) {
    // A failure here must not take the EMT error management down with it.
    console.error('[Emt][Workstations] initialization failed', error);
    return false;
  }
}
