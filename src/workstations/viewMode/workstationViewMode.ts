import { FacilityViewerConfigStore, store, type ActionButton, type ViewMode } from '@fsdev/pluginapi';
import { WORKSTATION_ACTION_BUTTONS, WORKSTATION_VIEW_MODE, WORKSTATION_VIEW_MODE_ICON, WORKSTATION_VIEW_MODE_REQUESTED_MODULE_IDS, WORKSTATION_VIEW_MODE_STATUS_CLASS, WORKSTATION_VIEW_SUBMODE } from '../constants';
import type { MapContext } from '../types';
import type { ActionButtonFlags } from './workstationModeState';

/**
 * The view mode object "Workstation" (07 §5.6, 05 ADR-012), registered through the existing custom view mode
 * API of pluginapi 2.1.0 (precedent VIS/Instructions `facilityViewer/index.ts`). No change to pluginapi, the shell
 * or `ViewModeContainer*`. The functions read the live map context, so the object never has to be replaced
 * (the shell has no action to remove or replace a view mode, 05 F1).
 */

/** pluginapi `ActionButton` plus the optional `title` (translation key) that Visualization ≥ 8.1.0 uses for `title`/`aria-label` (OQ-W7). */
export type WorkstationActionButton = ActionButton & { title?: string; showInViewModeMenu?: boolean };

export type WorkstationViewMode = Omit<ViewMode, 'actionButtons'> & { actionButtons?: WorkstationActionButton[] };

export interface WorkstationViewModeDeps {
  /** Last map context, null before the first one. */
  getContext: () => MapContext | null;
  /** Read-Workstations. */
  canRead: () => boolean;
}

const LOG_PREFIX = '[Emt][Workstations][ViewMode]';

/** The object of 07 §5.6 (without action buttons; they are kept in sync after registration). */
export function buildWorkstationViewMode(deps: WorkstationViewModeDeps): WorkstationViewMode {
  return {
    name: WORKSTATION_VIEW_MODE,
    icon: WORKSTATION_VIEW_MODE_ICON,
    RequestedModuleIds: [...WORKSTATION_VIEW_MODE_REQUESTED_MODULE_IDS],
    // Greyed out without a supported hall drawing (EX-07, AC-52) or when the conditions are lost mid-session (R-W2).
    isFeatureAvailable: () => {
      const ctx = deps.getContext();
      return ctx?.available !== false && ctx?.canChangeViewMode !== false && deps.canRead();
    },
    subModes: [
      {
        name: WORKSTATION_VIEW_SUBMODE,
        icon: WORKSTATION_VIEW_MODE_ICON,
        // Neutral colouring (Q-27); live colours where LocationOverview is not active, e.g. FacilityViewer (R-W5).
        getStatusClass: () => WORKSTATION_VIEW_MODE_STATUS_CLASS,
        useDefaultGetStatusClass: () => deps.getContext()?.active !== true,
        // Close to Standard (Reduced): peripherals shown; Lisa, maintenance and diverter details hidden (05 F6).
        isVisible: (type: string) => type === 'Periphery',
        // Not called while Visualization's guard is active (ADR-013); a no-op in case it is not there yet.
        handleClick: () => {},
        isSelectedAvailable: () => false,
        isSelected: () => false,
      },
    ],
  };
}

/** Action buttons for the flags (07 §5.6); `undefined` when there are none, so no empty frame is drawn. */
export function buildActionButtons(flags: ActionButtonFlags, onClick: (name: string) => void): WorkstationActionButton[] | undefined {
  const buttons: WorkstationActionButton[] = [];
  if (flags.add) {
    buttons.push({ ...WORKSTATION_ACTION_BUTTONS.ADD, callbackOnClick: () => onClick(WORKSTATION_ACTION_BUTTONS.ADD.name) });
  }
  return buttons.length > 0 ? buttons : undefined;
}

/** The registered object as the shell keeps it (reactive), or undefined. */
export function getRegisteredViewMode(): WorkstationViewMode | undefined {
  const getViewMode = store?.getters?.['facilityViewerConfigStore/getViewMode'] as ((name: string) => WorkstationViewMode | undefined) | undefined;
  return typeof getViewMode === 'function' ? getViewMode(WORKSTATION_VIEW_MODE) : undefined;
}

/**
 * `addViewMode` once (the shell refuses a second object with the same name, 05 F1). Returns the object as the
 * shell keeps it, so later changes of `actionButtons` go through its reactivity (precedent Instructions
 * `registerOpenSelectionButton`, R-W11).
 */
export function registerWorkstationViewMode(viewMode: WorkstationViewMode): WorkstationViewMode | undefined {
  if (getRegisteredViewMode() === undefined) {
    FacilityViewerConfigStore.addViewMode(viewMode as ViewMode);
  }
  const registered = getRegisteredViewMode();
  if (registered === undefined) {
    console.warn(`${LOG_PREFIX} view mode not registered (shell without facilityViewerConfigStore?)`);
  }
  return registered;
}

/** Replaces the action buttons of the registered object (05 ADR-012 (4)). */
export function applyActionButtons(viewMode: WorkstationViewMode | undefined, buttons: WorkstationActionButton[] | undefined) {
  if (viewMode === undefined) {
    return;
  }
  viewMode.actionButtons = buttons;
}

/** `viewMode` of a URL query string (`?viewMode=…&subMode=…`), null when absent (ADR-012 (6)). */
export function readRouteViewMode(search: string): string | null {
  try {
    const value = new URLSearchParams(search).get('viewMode');
    return value === null || value === '' ? null : value;
  } catch {
    return null;
  }
}
