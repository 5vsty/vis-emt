<template>
  <!-- "Not placed" (FR-22, ADR-015): content of the AMF overlay; only AMF controls (RV-14), data from the store (RV-19). -->
  <div class="ws-unplaced">
    <FlexInput control-type="input" type="text" icon="icon-search" :clearable="true" :model-value="query" :placeholder="$translate('WORKSTATION_UNPLACED_SEARCH')" @update:model-value="setQuery($event)" />

    <FlexCallout v-if="!catalogUsable" tone="info" icon="icon-info">{{ $translate('WORKSTATION_UNPLACED_CATALOG_PENDING') }}</FlexCallout>

    <FlexCallout v-if="list.total === 0" tone="info" icon="icon-info">
      {{ $translate('WORKSTATION_UNPLACED_EMPTY') }}
      <template v-if="canCreate"> {{ $translate('WORKSTATION_UNPLACED_EMPTY_ADD_HINT') }}</template>
    </FlexCallout>
    <FlexCallout v-else-if="list.entries.length === 0" tone="info" icon="icon-info">{{ $translate('WORKSTATION_UNPLACED_NO_MATCH') }}</FlexCallout>

    <div v-else class="ws-unplaced__list" role="list" :aria-label="$translate('WORKSTATION_MODE_UNPLACED')">
      <div v-for="entry in list.entries" :key="entry.id" class="ws-unplaced__row" role="listitem">
        <div class="ws-unplaced__text">
          <div class="ws-unplaced__title">{{ subjectLabel(entry) }}</div>
          <div class="ws-unplaced__meta">
            {{ $translate(entry.reason === 'notPlaced' ? 'WORKSTATION_UNPLACED_REASON_NOT_PLACED' : 'WORKSTATION_UNPLACED_REASON_INVALID') }}
            <template v-if="!entry.active"> · {{ $translate('WORKSTATION_INACTIVE') }}</template>
          </div>
        </div>
        <FlexButton
          type="Secondary"
          size="M"
          :icon="false"
          :text="$translate('WORKSTATION_UNPLACED_CHOOSE')"
          :aria-label="`${$translate('WORKSTATION_UNPLACED_CHOOSE')}: ${subjectLabel(entry)}`"
          :state="canEdit ? 'Default' : 'Disabled'"
          :handle-click="() => choose(entry)"
        />
      </div>
    </div>

    <div class="ws-unplaced__footer">
      <FlexButton type="Secondary" size="M" :icon="false" :text="$translate('WORKSTATION_CLOSE')" :handle-click="close" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, type ComputedRef } from 'vue';
import { FlexButton } from '@fsdev/button';
import { FlexCallout } from '@fsdev/callout';
import { FlexInput } from '@fsdev/input';
import { closeOverlay } from '@fsdev/overlay';
import { mapGetters } from '@/stores/storeLib';
import { WORKSTATION_PERMISSIONS, WORKSTATION_STORE_KEY } from '../constants';
import { getPositionValidity, isCatalogUsable } from '../position';
import { buildUnplacedList, unplacedSubjectLabel, type UnplacedEntry } from '../unplaced';
import { useWorkstationPermission } from '../useWorkstationPermission';
import type { HallCatalog, WorkstationSummary } from '../types';

/**
 * List of the workstations without a valid position (FR-22, BR-30, AC-81, AC-96): not placed or invalid in the
 * current build, Inactive ones marked, reason per row, search by code/name, no "create" entry. Follows the
 * store, so a workstation leaves the list as soon as it got a position or was deleted (A-47). Shown with
 * `showOverlay` by the mode controller; the handlers come in as props (`contentProps`).
 */
const props = defineProps<{
  /** The user picked a workstation: the controller starts the placement step for it. */
  chooseHandler: (workstationId: string, label: string) => void;
  /** The list is gone (overlay closed by button, Escape or the controller). */
  closedHandler?: () => void;
}>();

const canCreate = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.CREATE);
const canEdit = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.EDIT);

const { getWorkstations, getCatalog } = mapGetters<{
  getWorkstations: ComputedRef<WorkstationSummary[]>;
  getCatalog: ComputedRef<HallCatalog | null>;
}>(WORKSTATION_STORE_KEY);

const query = ref('');

const catalogUsable = computed(() => isCatalogUsable(getCatalog.value));

const list = computed(() => buildUnplacedList(getWorkstations.value ?? [], (position) => getPositionValidity(position, getCatalog.value), query.value));

function setQuery(value: unknown) {
  query.value = String(value ?? '');
}

function subjectLabel(entry: UnplacedEntry): string {
  return unplacedSubjectLabel(entry);
}

function choose(entry: UnplacedEntry) {
  if (!canEdit.value) {
    return;
  }
  props.chooseHandler(entry.id, unplacedSubjectLabel(entry));
}

function close() {
  closeOverlay();
}

onUnmounted(() => {
  props.closedHandler?.();
});
</script>

<style scoped>
.ws-unplaced {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: min(480px, 80vw);
}
.ws-unplaced__list {
  display: flex;
  flex-direction: column;
  max-height: 50vh;
  overflow-y: auto;
}
.ws-unplaced__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.5rem 0;
  border-bottom: 1px solid var(--outline, #e3e3e3);
}
.ws-unplaced__text {
  min-width: 0;
}
.ws-unplaced__title {
  font-size: 15.2px;
  line-height: 20px;
  color: var(--text-body, #343437);
  overflow-wrap: anywhere;
}
.ws-unplaced__meta {
  font-size: 13.3px;
  line-height: 16px;
  color: var(--text-secondary, #616161);
}
.ws-unplaced__footer {
  display: flex;
  justify-content: flex-end;
}
</style>
