import { computed, type ComputedRef } from 'vue';
import { store } from '@fsdev/pluginapi';
import { WORKSTATION_PERMISSIONS, type WorkstationPermission } from './constants';
import type { HasAccessFn } from '@/types';

/**
 * Permission check against the EMT module and the Workstation scope (07 §2). UserManager not running
 * means false for everyone (AC-50). Create/Edit/Delete only count together with Read (A-21).
 */
export function hasWorkstationPermission(permission: WorkstationPermission): boolean {
  const hasAccess = store?.getters?.['accessControl/hasAccess'] as HasAccessFn | undefined;
  if (typeof hasAccess !== 'function') {
    return false;
  }
  const check = (perm: string) => hasAccess('customizable', WORKSTATION_PERMISSIONS.MODULE_ID, WORKSTATION_PERMISSIONS.SCOPE_ID, perm) === true;
  if (permission === WORKSTATION_PERMISSIONS.PERMISSIONS.READ) {
    return check(permission);
  }
  return check(WORKSTATION_PERMISSIONS.PERMISSIONS.READ) && check(permission);
}

/** Reactive variant for components. */
export function useWorkstationPermission(permission: WorkstationPermission): ComputedRef<boolean> {
  return computed(() => hasWorkstationPermission(permission));
}
