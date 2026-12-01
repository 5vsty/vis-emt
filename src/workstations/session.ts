import { store } from '@fsdev/pluginapi';
import { getEventBus } from '@fsdev/eventbus/eventBus.js';
import { WORKSTATION_HOST_EVENTS, WORKSTATION_MESSAGE_ID, WORKSTATION_PERMISSIONS, WORKSTATION_STORE_KEY } from './constants';
import { sendWorkstationRequest } from './requests';
import { hasWorkstationPermission } from './useWorkstationPermission';
import type { IFuncResponseGetWorkstationSnapshot } from './messages';

/**
 * Snapshot lifecycle (05 ADR-005 step 1): the snapshot is asked for only while the user has
 * Read-Workstations; the permission is watched because UserManager may answer late. It is asked
 * again after a reconnect (A-52). Losing the permission clears the data (FR-17). The marker provider
 * watches the store, so every snapshot and push reaches the markers in the mode (ADR-016).
 */

let started = false;
let requestSerial = 0;

export async function loadWorkstationSnapshot(): Promise<void> {
  if (!hasWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.READ)) {
    return;
  }
  const serial = ++requestSerial;
  store.commit(`${WORKSTATION_STORE_KEY}/snapshotLoading`);
  const response = await sendWorkstationRequest<IFuncResponseGetWorkstationSnapshot>({ ID: WORKSTATION_MESSAGE_ID, funcGetWorkstationSnapshot: '' });
  if (serial !== requestSerial) {
    return; // a newer request (reconnect, permission change) is on its way
  }
  if (!hasWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.READ)) {
    store.commit(`${WORKSTATION_STORE_KEY}/clear`);
    return;
  }
  if (response.Successful === true) {
    store.commit(`${WORKSTATION_STORE_KEY}/snapshotLoaded`, response.Workstations ?? []);
    return;
  }
  store.commit(`${WORKSTATION_STORE_KEY}/snapshotFailed`, response.Reason === 'Forbidden' ? 'forbidden' : 'unavailable');
}

function onConnectionState(connectionState: unknown) {
  if (connectionState === WORKSTATION_HOST_EVENTS.CONNECTED) {
    void loadWorkstationSnapshot();
  }
}

export function startWorkstationSession() {
  if (started) {
    return;
  }
  started = true;

  store.watch(
    () => hasWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.READ),
    (canRead: boolean) => {
      if (canRead) {
        void loadWorkstationSnapshot();
      } else {
        requestSerial++;
        store.commit(`${WORKSTATION_STORE_KEY}/clear`);
      }
    },
    { immediate: true },
  );

  getEventBus().on(WORKSTATION_HOST_EVENTS.CONFIGURATOR_CONNECTION_STATE_EVENT, onConnectionState as (payload: never) => void);
}
