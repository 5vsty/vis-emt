<template>
  <div class="ws-page">
    <!-- Opened without Read-Workstations (e.g. direct link): no table, no data (EX-05). -->
    <FlexEmptyState v-if="!canRead" variant="empty" icon="icon-warning" :title="translate('WORKSTATION_NO_PERMISSION')" message="" />

    <!-- Loading, empty and failed states are shown by the table itself. -->
    <FlexTable
      v-else
      v-model:sort="sort"
      :columns="columns"
      :rows="rows"
      row-key="Id"
      header="inline"
      scroll="overlay"
      search
      :loading="snapshotState === 'loading'"
      :error="snapshotState === 'unavailable' ? translate('WORKSTATION_UNAVAILABLE') : null"
      :empty-text="emptyText"
      :row-actions="rowActions"
      @open="openRow"
      @row-action="onRowAction"
      @retry="loadWorkstationSnapshot"
    >
      <template #actions>
        <FlexButton v-if="canCreate" type="Primary" size="S" icon-type="icon-plus" :text="$translate('WORKSTATION_NEW')" :handle-click="newWorkstation" />
      </template>

      <!-- A position that does not fit the current build: a warning tag "unknown" (BR-12); the reason is its title and is read out. -->
      <template #cell-HallFloor="{ row }">
        <template v-if="row.invalid">
          <FlexTag tone="warning" icon="icon-warning" :text="$translate('WORKSTATION_LOCATION_UNKNOWN')" :title="$translate('WORKSTATION_POSITION_INVALID_IN_BUILD')" />
          <span class="ws-sr-only">({{ $translate('WORKSTATION_POSITION_INVALID_IN_BUILD') }})</span>
        </template>
        <span v-else>{{ row.HallFloor || '-' }}</span>
      </template>

      <template #cell-Location="{ row }">
        <span>{{ row.Location || '-' }}</span>
      </template>

      <template #cell-Active="{ row }">
        <span>{{ row.Active === 'true' ? translate('WORKSTATION_YES') : translate('WORKSTATION_NO') }}</span>
      </template>
    </FlexTable>

    <!-- Asks once before a workstation is deleted; the cancel button has the focus first. -->
    <FlexModal
      as-confirm
      confirm-variant="error"
      :open="confirmDelete.open.value"
      :title="translate('WORKSTATION_DELETE_TITLE')"
      :message="confirmDelete.message.value"
      :confirm-label="translate('WORKSTATION_DELETE')"
      :cancel-label="translate('WORKSTATION_CANCEL')"
      @confirm="confirmDelete.confirm"
      @close="confirmDelete.cancel"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onActivated, onMounted, ref, type ComputedRef } from 'vue';
import { FlexButton } from '@fsdev/button';
import { FlexEmptyState } from '@fsdev/emptystate';
import { FlexModal } from '@fsdev/overlay';
import { FlexTable, type FlexTableColumn, type FlexTableRow, type FlexTableRowAction, type FlexTableSort } from '@fsdev/table';
import { FlexTag } from '@fsdev/tag';
import { mapGetters } from '@/stores/storeLib';
import { useTranslate } from '@/utils/format';
import { WORKSTATION_PERMISSIONS, WORKSTATION_STORE_KEY } from '../constants';
import { closeWorkstationWindows, openWorkstationWindow, requestHallCatalog } from '../hostEvents';
import { formatLocation, getPositionValidity } from '../position';
import { loadWorkstationSnapshot } from '../session';
import { useConfirmDeleteWorkstation } from '../useConfirmDeleteWorkstation';
import { useWorkstationPermission } from '../useWorkstationPermission';
import { openWorkstationModeOnMap } from '../viewMode/workstationModeController';
import type { SnapshotState } from '../store';
import type { HallCatalog, WorkstationSummary } from '../types';

/** Settings > Data Management > Workstations (FR-01): `FlexTable` over the snapshot of the workstation store, no CSV (BR-24). */

const translate = useTranslate();
const confirmDelete = useConfirmDeleteWorkstation();

const canRead = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.READ);
const canCreate = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.CREATE);
const canEdit = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.EDIT);
const canDelete = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.DELETE);

const { getWorkstations, getSnapshotState, getCatalog } = mapGetters<{
  getWorkstations: ComputedRef<WorkstationSummary[]>;
  getSnapshotState: ComputedRef<SnapshotState>;
  getCatalog: ComputedRef<HallCatalog | null>;
}>(WORKSTATION_STORE_KEY);

const snapshotState = computed(() => getSnapshotState.value);

/** EX-20: no workstation at all (the snapshot is the full list of the site); says how to add the first one when the user may. */
const emptyText = computed(() => (canCreate.value ? `${translate('WORKSTATION_EMPTY')} ${translate('WORKSTATION_EMPTY_CREATE_HINT')}` : translate('WORKSTATION_EMPTY')));

/** Active is the string "true"/"false" so that the filter list (values as text) and the cell agree. */
const rows = computed<FlexTableRow[]>(() =>
  getWorkstations.value.map((ws) => ({
    Id: ws.Id,
    Code: ws.Code,
    // name of the GroupManager location, resolved by the backend; '' when none or no longer resolvable
    Location: ws.LocationName ?? '',
    HallFloor: formatLocation(ws.HallLabel, ws.FloorLabel),
    Active: String(ws.Active),
    // BR-12: a placed workstation whose position does not fit the current build
    invalid: ws.Position !== null && getPositionValidity(ws.Position, getCatalog.value) === 'invalid',
  })),
);

const columns = computed<FlexTableColumn[]>(() => [
  { key: 'Code', label: translate('WORKSTATION_COL_CODE'), sortable: true },
  { key: 'Location', label: translate('WORKSTATION_LOCATION'), sortable: true, filterable: true },
  // Sorted and filtered by the "Hall / floor" text: a list filter of FlexTable matches the value of the column itself.
  { key: 'HallFloor', label: translate('WORKSTATION_COL_HALL_FLOOR'), sortable: true, filterable: true },
  {
    key: 'Active',
    label: translate('WORKSTATION_COL_ACTIVE'),
    sortable: true,
    filterable: true,
    options: [
      { value: 'true', label: translate('WORKSTATION_YES') },
      { value: 'false', label: translate('WORKSTATION_NO') },
    ],
  },
]);

const sort = ref<FlexTableSort | null>({ key: 'Code', dir: 'asc' });

/** Edit and delete depend on the permissions of the user. */
function rowActions(): FlexTableRowAction[] {
  const actions: FlexTableRowAction[] = [];
  if (canEdit.value) {
    actions.push({ id: 'edit', label: translate('WORKSTATION_EDIT'), icon: 'icon-pencil' });
  }
  if (canDelete.value) {
    actions.push({ id: 'delete', label: translate('WORKSTATION_DELETE'), icon: 'icon-trash' });
  }
  return actions;
}

/** "Create": the position is picked on the map, so go to Visualization (Standard) and start picking the point of the new workstation. */
function newWorkstation() {
  openWorkstationModeOnMap({ startAdd: true });
}

/** Row click. Read-only users get the window read-only (FR-03). */
function openRow(row: FlexTableRow) {
  openWorkstationWindow(String(row.Id), { context: 'settings' });
}

function onRowAction({ id, row }: { id: string; row: FlexTableRow }) {
  if (id === 'edit') {
    openWorkstationWindow(String(row.Id), { context: 'settings' });
  } else if (id === 'delete') {
    // The deleted workstation may still be open in the window, so that is closed too.
    confirmDelete.ask(String(row.Id), String(row.Code ?? ''), closeWorkstationWindows);
  }
}

/*
 * Hall catalog for the "invalid position" warning of the table (BR-12): asked for each time the page is shown
 * (07 §5.2: only here and when the map shows Standard, not at plugin start; Visualization keeps no cache for us).
 * Positions are set on the map only ("Create" / "Open in Visualization").
 */
onMounted(requestHallCatalog);
onActivated(requestHallCatalog);
</script>

<style scoped>
/* No padding: the table runs edge to edge in the page. */
.ws-page {
  padding: 0;
}
.ws-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
