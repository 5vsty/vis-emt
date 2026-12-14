import { computed, ref, watch, type Ref } from 'vue';
import { store } from '@fsdev/pluginapi';
import { WORKSTATION_MESSAGE_ID, WORKSTATION_PERMISSIONS, WORKSTATION_STORE_KEY } from './constants';
import { newWorkstationToken, sendWorkstationRequest } from './requests';
import { useWorkstationPermission } from './useWorkstationPermission';
import type { IFuncResponseGetWorkstation, IFuncResponseUpdateWorkstation } from './messages';
import type { SnapshotState } from './store';
import type { WorkstationSummary } from './types';

/**
 * The "Workstation" section of the error code window: which workstations use the code (read from the
 * workstation snapshot, whose summaries carry their ErrorCodeIds), adding the code to more of them and taking it off.
 * The workstation stays the only place that stores the assignment: a change means saving the workstation with the code
 * added to or removed from its list (same request as the workstation form, so the history and the report filter follow).
 */
export interface WorkstationChoice {
  value: string;
  name: string;
}

export interface WorkstationSaveFailure {
  /** The workstation code (WS-...). */
  Code: string;
  /** Reason of the backend (Conflict, Forbidden, NotFound, ValidationFailed, Unavailable, ...). */
  Reason: string;
}

export function useErrorCodeWorkstations(errorCodeId: Ref<string>, inactiveSuffix: () => string) {
  const canRead = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.READ);
  const canEdit = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.EDIT);

  const workstations = computed<WorkstationSummary[]>(() => (store.getters[`${WORKSTATION_STORE_KEY}/getWorkstations`] as WorkstationSummary[] | undefined) ?? []);
  const snapshotState = computed<SnapshotState>(() => (store.getters[`${WORKSTATION_STORE_KEY}/getSnapshotState`] as SnapshotState | undefined) ?? 'idle');

  /** Shown only to people who may read workstations and once the workstation data is there (site without the feature or without permission: no section). */
  const visible = computed(() => canRead.value && snapshotState.value === 'loaded');

  const assignedIds = computed(() =>
    errorCodeId.value === ''
      ? []
      : workstations.value
          .filter((ws) => ws.ErrorCodeIds?.includes(errorCodeId.value) === true)
          .map((ws) => ws.Id)
          .sort(),
  );

  const selected = ref<string[]>([]);
  const dirty = ref(false);

  watch(
    assignedIds,
    (ids) => {
      // a change from another session is taken over unless the user already picked something
      if (!dirty.value) {
        selected.value = [...ids];
      }
    },
    { immediate: true },
  );

  watch(errorCodeId, () => {
    dirty.value = false;
    selected.value = [...assignedIds.value];
  });

  const choices = computed<WorkstationChoice[]>(() =>
    workstations.value
      .filter((ws) => ws.Active || assignedIds.value.includes(ws.Id))
      .map((ws) => ({ value: ws.Id, name: ws.Active ? ws.Code : `${ws.Code} ${inactiveSuffix()}` }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  );

  /** What save would add: picked, not yet assigned. */
  const addedIds = computed(() => selected.value.filter((id) => !assignedIds.value.includes(id)));
  /** What save would take off: assigned, no longer picked. */
  const removedIds = computed(() => assignedIds.value.filter((id) => !selected.value.includes(id)));
  const hasChanges = computed(() => addedIds.value.length > 0 || removedIds.value.length > 0);

  function setSelected(value: unknown) {
    selected.value = Array.isArray(value) ? [...new Set(value.map((id) => String(id)))] : [];
    dirty.value = true;
  }

  /**
   * Adds the code to every newly picked workstation and takes it off every unpicked one, one by one;
   * returns the ones that could not be saved.
   */
  async function saveWorkstations(codeId: string): Promise<WorkstationSaveFailure[]> {
    const failures: WorkstationSaveFailure[] = [];
    const changes = [...addedIds.value.map((id) => ({ id, add: true })), ...removedIds.value.map((id) => ({ id, add: false }))];
    for (const { id, add } of changes) {
      const code = workstations.value.find((ws) => ws.Id === id)?.Code ?? id;
      // the current version and list come from the backend, not from the snapshot, so nothing saved in between is overwritten
      const current = await sendWorkstationRequest<IFuncResponseGetWorkstation>({ ID: WORKSTATION_MESSAGE_ID, funcGetWorkstation: '' }, id);
      if (current.Successful !== true || current.Workstation === undefined) {
        failures.push({ Code: code, Reason: current.Reason ?? 'Internal' });
        continue;
      }
      const detail = current.Workstation;
      // already as wanted (changed in between by someone else): nothing to save
      if (detail.ErrorCodeIds.includes(codeId) === add) {
        continue;
      }
      const response = await sendWorkstationRequest<IFuncResponseUpdateWorkstation>(
        {
          ID: WORKSTATION_MESSAGE_ID,
          funcUpdateWorkstation: '',
          WorkstationId: id,
          ExpectedVersion: detail.Version,
          Name: detail.Name ?? '',
          Active: detail.Active,
          Position: detail.Position ?? null,
          Description: detail.Description ?? '',
          ErrorCodeIds: add ? [...detail.ErrorCodeIds, codeId] : detail.ErrorCodeIds.filter((existing) => existing !== codeId),
          CurrentUserId: detail.CurrentUserId ?? null,
          // the stored location goes back unchanged (also an id that left the GroupManager catalog), so this save does not clear it
          LocationId: detail.LocationId ?? null,
        },
        newWorkstationToken(),
      );
      if (response.Successful === true) {
        if (response.Workstation !== undefined) {
          store.commit(`${WORKSTATION_STORE_KEY}/upsertWorkstation`, response.Workstation);
        }
        continue;
      }
      failures.push({ Code: code, Reason: response.Reason ?? 'Internal' });
    }
    return failures;
  }

  return { visible, canEdit, choices, selected, hasChanges, setSelected, saveWorkstations };
}
