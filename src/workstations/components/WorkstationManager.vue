<template>
  <div class="ws-page">
    <h5 class="title pb-05">{{ $translate('WORKSTATION_MENU') }}</h5>

    <!-- Opened without Read-Workstations (e.g. direct link): no table, no data (EX-05). -->
    <p v-if="!canRead" class="ws-notice" role="alert">{{ $translate('WORKSTATION_NO_PERMISSION') }}</p>

    <template v-else>
      <p v-if="snapshotState === 'unavailable'" class="ws-notice ws-notice-warning" role="status">{{ $translate('WORKSTATION_UNAVAILABLE') }}</p>

      <p v-if="isEmpty" class="ws-notice" role="status">
        {{ $translate('WORKSTATION_EMPTY') }}
        <span v-if="canCreate">{{ $translate('WORKSTATION_EMPTY_CREATE_HINT') }}</span>
      </p>

      <Table
        class="flexlog-table"
        :columns="columns"
        :rowHeight="48"
        :modelId="WORKSTATION_TABLE_MODEL_ID"
        :defaultSorting="defaultSorting"
        :CSVExport="false"
        scrollTarget="DynamicWindow"
        :selectRowCallback="selectRow"
        :deselectRowCallback="closeWorkstationWindows"
        :deselectBeforeSelect="false"
      >
        <template #headerButtons>
          <FlexButton v-if="canCreate" class="add-button" type="Primary" size="M" icon-type="icon-plus" :text="$translate('WORKSTATION_NEW')" :handle-click="newWorkstation" />
        </template>

        <template v-for="slot of textSlots" :key="slot" v-slot:[slot]="{ objectId }">
          <div class="table-column">
            <span>{{ cellText(slot, objectId) }}</span>
          </div>
        </template>

        <template #HallFloor="{ objectId }">
          <div class="table-column">
            <span v-if="locationOf(objectId).invalid" class="ws-invalid" :title="$translate('WORKSTATION_POSITION_INVALID_IN_BUILD')">
              <span class="icon icon-warning" aria-hidden="true"></span>
              {{ $translate('WORKSTATION_LOCATION_UNKNOWN') }}
              <span class="ws-sr-only">({{ $translate('WORKSTATION_POSITION_INVALID_IN_BUILD') }})</span>
            </span>
            <span v-else>{{ locationOf(objectId).text }}</span>
          </div>
        </template>

        <template #Button_Column="{ objectId }">
          <div class="table-column btn-column">
            <FlexButton v-if="canEdit" type="Secondary" size="M" :label="false" icon-type="icon-pencil" :title="$translate('WORKSTATION_EDIT')" :aria-label="$translate('WORKSTATION_EDIT')" :handle-click="editHandler(objectId)" />
            <FlexButton v-if="canDelete" type="Secondary" size="M" :label="false" icon-type="icon-trash" :title="$translate('WORKSTATION_DELETE')" :aria-label="$translate('WORKSTATION_DELETE')" :handle-click="deleteHandler(objectId)" />
          </div>
        </template>
      </Table>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onActivated, onMounted, ref, type ComputedRef } from 'vue';
import { FlexButton } from '@fsdev/button';
import Table, { type Column, type DefaultSorting } from '@fsdev/table';
import { mapGetters } from '@/stores/storeLib';
import { useTranslate } from '@/utils/format';
import { WORKSTATION_PERMISSIONS, WORKSTATION_STORE_KEY, WORKSTATION_TABLE_MODEL_ID } from '../constants';
import { closeWorkstationWindows, openWorkstationWindow, requestHallCatalog } from '../hostEvents';
import { getPositionValidity, positionFromRow } from '../position';
import { confirmDeleteWorkstation } from '../confirmDeleteWorkstation';
import { useWorkstationPermission } from '../useWorkstationPermission';
import { openWorkstationModeOnMap } from '../viewMode/workstationModeController';
import type { SnapshotState } from '../store';
import type { HallCatalog, WorkstationSummary } from '../types';

/** Settings > Data Management > Workstations (FR-01): backend-driven table 07 §4, no CSV (BR-24). */

const translate = useTranslate();

const canRead = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.READ);
const canCreate = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.CREATE);
const canEdit = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.EDIT);
const canDelete = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.DELETE);

const { getObject } = mapGetters<{
  getObject: ComputedRef<(objectId: string) => Record<string, unknown> | undefined>;
}>('objectStore');

const { getWorkstations, getSnapshotState, getCatalog } = mapGetters<{
  getWorkstations: ComputedRef<WorkstationSummary[]>;
  getSnapshotState: ComputedRef<SnapshotState>;
  getCatalog: ComputedRef<HallCatalog | null>;
}>(WORKSTATION_STORE_KEY);

const snapshotState = computed(() => getSnapshotState.value);

/** EX-20: no workstation at all (the snapshot is the full list of the site). */
const isEmpty = computed(() => snapshotState.value === 'loaded' && getWorkstations.value.length === 0);

const textSlots = ['Code', 'Name', 'Active'];

function yesNoLabels(trueKey: string, falseKey: string) {
  return [
    { value: 'True', label: translate(trueKey) },
    { value: 'False', label: translate(falseKey) },
  ];
}

/** Filter values come from the backend (ManualDictTable defined filters); the labels translate them. */
function buildColumns(): Column[] {
  return [
    { name: 'WORKSTATION_COL_CODE', slotName: 'Code', sorting: { keySelector: 'Code' } },
    { name: 'WORKSTATION_COL_NAME', slotName: 'Name', sorting: { keySelector: 'Name' } },
    // Sorted by the "Hall / floor" text, filtered by hall (AC-02 step 5).
    { name: 'WORKSTATION_COL_HALL_FLOOR', slotName: 'HallFloor', sorting: { keySelector: 'HallFloor' }, filter: { type: 'Multiselect', keySelector: 'Hall' } },
    { name: 'WORKSTATION_COL_ACTIVE', slotName: 'Active', sorting: { keySelector: 'Active' }, filter: { type: 'Multiselect', keySelector: 'Active', labelValues: yesNoLabels('WORKSTATION_YES', 'WORKSTATION_NO') } },
    { name: '', slotName: 'Button_Column', sorting: false },
  ] as Column[];
}

const columns = ref<Column[]>(buildColumns());

const defaultSorting: DefaultSorting = {
  columnName: 'WORKSTATION_COL_CODE',
  direction: 'Ascending',
};

function row(objectId: string): Record<string, unknown> | undefined {
  return getObject.value(objectId);
}

/** Active arrives as the string "True"/"False" (07 §4: the AMF multiselect filter only matches string cells). */
function isTrueCell(value: unknown): boolean {
  return value === true || value === 'True';
}

function cellText(keySelector: string, objectId: string): string {
  const value = row(objectId)?.[keySelector];
  if (keySelector === 'Active') {
    return isTrueCell(value) ? translate('WORKSTATION_YES') : translate('WORKSTATION_NO');
  }
  if (value === undefined || value === null || value === '') {
    return '-';
  }
  return String(value);
}

/** Backend label "Hall / floor"; "unknown" + warning when the position does not fit the current build (BR-12). */
function locationOf(objectId: string): { text: string; invalid: boolean } {
  const value = row(objectId);
  const text = typeof value?.HallFloor === 'string' ? value.HallFloor : '';
  const position = positionFromRow(value);
  if (position === null) {
    return { text, invalid: false };
  }
  return { text, invalid: getPositionValidity(position, getCatalog.value) === 'invalid' };
}

/** "Create": the position is picked on the map, so go to Visualization, Workstation mode, "Add workstation" started. */
function newWorkstation() {
  openWorkstationModeOnMap({ startAdd: true });
}

/** @fsdev/table calls this with (objectId, modelId). Read-only users get the window read-only (FR-03). */
function selectRow(objectId: string) {
  if (objectId) {
    openWorkstationWindow(objectId, { context: 'settings' });
  }
}

/** FlexButton takes a handler, not a listener, so the click is stopped here — otherwise the row's selectRowCallback fires too. */
function editHandler(objectId: string) {
  return (event: MouseEvent) => {
    event.stopPropagation();
    openWorkstationWindow(objectId, { context: 'settings' });
  };
}

/** The deleted workstation may still be open in the window, so that is closed too. */
function deleteHandler(objectId: string) {
  return (event: MouseEvent) => {
    event.stopPropagation();
    confirmDeleteWorkstation(objectId, String(row(objectId)?.Code ?? ''), closeWorkstationWindows);
  };
}

/*
 * Hall catalog for the "invalid position" warning of the table (BR-12): asked for each time the page is shown
 * (07 §5.2: only here and when entering the mode, not at plugin start; Visualization keeps no cache for us).
 * Positions are set in the Workstation mode only (v0.7).
 */
onMounted(requestHallCatalog);
onActivated(requestHallCatalog);
</script>

<style scoped>
.ws-page {
  padding: 1rem;
}
.flexlog-table :deep(.table-header .header-row) {
  gap: 8px;
}
.add-button {
  flex-shrink: 0;
  white-space: nowrap;
}
.ws-notice {
  margin: 0 0 1rem;
  padding: 0.75rem 1rem;
  border: 1px solid rgba(128, 128, 128, 0.3);
}
.ws-notice-warning {
  border-color: #fcaf17;
}
.table-column {
  align-content: center;
  height: 100%;
  overflow: hidden;
  display: inline-block;
  text-overflow: ellipsis;
  width: 100%;
}
.btn-column {
  display: flex;
  flex-direction: row;
  gap: 8px;
  align-items: center;
  justify-content: flex-end;
  padding-right: 8px;
}
.ws-invalid {
  color: var(--color-error, #c62828);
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
