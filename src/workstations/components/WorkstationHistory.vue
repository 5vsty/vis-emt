<template>
  <!-- Same structure, classes and look as LogHistory.vue of DeviceManager (VIS/device-manager); AMF has no history component. -->
  <div class="history-list">
    <div v-if="histories.length === 0" class="history-empty">-</div>
    <div v-for="(item, index) in histories" :key="index" class="history-item">
      <div class="history-header">
        <span class="history-date">{{ formatDateTime(item.PerformedDate) }}</span>
        <span class="history-badge">{{ item.UserName || $translate('WORKSTATION_UNKNOWN_USER') }}</span>
      </div>

      <!-- Type 1: event -->
      <div v-if="item.Type === 1 && item.EventName" class="history-event">
        <div class="history-event-name">{{ $translate(item.EventName) }}</div>
      </div>

      <!-- Type 0: field changes, new value first, the old one struck through -->
      <div v-else-if="item.Type === 0 && item.Changes?.length" class="history-changes">
        <div v-for="(change, ci) in item.Changes" :key="ci" class="history-change-row">
          <span class="change-field">{{ $translate(fieldLabel(change.FieldName)) }}</span>
          <span class="change-new">{{ displayValue(change.FieldName, change.NewValue) }}</span>
          <span class="change-old">{{ displayValue(change.FieldName, change.OldValue) }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { formatDateTime, useTranslate } from '@/utils/format';
import type { WorkstationHistoryItem } from '../types';

/** History of a workstation, newest first as the backend sends it (07: `WorkstationDetail.History`). */
defineProps<{
  histories: WorkstationHistoryItem[];
}>();

const translate = useTranslate();

/** FieldName of a change (WorkstationConstants.History) -> label of the field in the window. */
const FIELD_LABELS: Record<string, string> = {
  Name: 'WORKSTATION_NAME',
  Active: 'WORKSTATION_COL_ACTIVE',
  Position: 'WORKSTATION_LOCATION',
  Description: 'WORKSTATION_DESCRIPTION',
  ErrorCodes: 'WORKSTATION_ERROR_CODES',
  CurrentUser: 'WORKSTATION_CURRENT_USER',
};

function fieldLabel(fieldName: string): string {
  return FIELD_LABELS[fieldName] ?? fieldName;
}

/** Translation keys the backend may put into a value instead of a text it does not have (removed code, unknown user). */
const VALUE_KEYS = ['WORKSTATION_ERROR_CODE_REMOVED', 'WORKSTATION_UNKNOWN_USER'];

function displayValue(fieldName: string, value: string | null): string {
  if (value === null || value === '') {
    return fieldName === 'CurrentUser' ? translate('WORKSTATION_NO_USER') : '-';
  }
  if (fieldName === 'Active') {
    return translate(value === 'True' ? 'WORKSTATION_ACTIVE' : 'WORKSTATION_INACTIVE');
  }
  return VALUE_KEYS.reduce((text, key) => text.split(key).join(translate(key)), value);
}
</script>

<style scoped>
.history-list {
  display: flex;
  flex-direction: column;
}

.history-empty {
  color: var(--text-placeholder);
}

.history-item {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 0;
  border-bottom: 1px solid var(--outline);
}

.history-item:last-child {
  border-bottom: none;
}

.history-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.history-date {
  font-size: 13.3px;
  color: var(--text-placeholder);
}

.history-badge {
  height: 24px;
  background: var(--background-inverted);
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 13.3px;
  color: var(--text-placeholder);
  white-space: nowrap;
  letter-spacing: 0.2px;
}

.history-event {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.history-event-name {
  font-weight: 500;
  font-size: 14px;
  color: var(--text-body, #343437);
  letter-spacing: 0.2px;
}

.history-changes {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* DeviceManager fixes the row height at 10px; a description or a list of codes needs more, so the row grows here. */
.history-change-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.change-field {
  color: var(--text-body);
  font-size: 15.2px;
  min-width: 150px;
  letter-spacing: 0.2px;
}

.change-field::after {
  content: ':';
}

.change-new {
  font-weight: 500;
  flex: 2;
  font-size: 15.2px;
  color: var(--text-body);
  letter-spacing: 0.2px;
  word-break: break-word;
}

.change-old {
  color: var(--text-placeholder);
  text-decoration: line-through;
  flex: 2;
  font-size: 15.2px;
  letter-spacing: 0.2px;
  word-break: break-word;
}
</style>
