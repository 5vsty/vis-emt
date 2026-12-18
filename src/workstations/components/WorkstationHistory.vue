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
          <div class="change-values">
            <span class="change-new">{{ displayValue(change.FieldName, change.NewValue) }}</span>
            <span v-if="showOldValue(change)" class="change-old">{{ displayValue(change.FieldName, change.OldValue) }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { formatDateTime, useTranslate } from '@/utils/format';
import type { WorkstationHistoryChange, WorkstationHistoryItem } from '../types';

/** History of a workstation, newest first as the backend sends it (07: `WorkstationDetail.History`). */
defineProps<{
  histories: WorkstationHistoryItem[];
}>();

const translate = useTranslate();

/** FieldName of a change (WorkstationConstants.History) -> label of the field in the window. */
const FIELD_LABELS: Record<string, string> = {
  Name: 'WORKSTATION_NAME',
  Active: 'WORKSTATION_COL_ACTIVE',
  // the drawing position; LocationId is the location of the GroupManager catalog (values = names)
  Position: 'WORKSTATION_HISTORY_POSITION',
  LocationId: 'WORKSTATION_LOCATION',
  Description: 'WORKSTATION_DESCRIPTION',
  ErrorCodes: 'WORKSTATION_ERROR_CODES',
  // FEATURE-2026-006: the user of a workstation is its account
  CurrentUser: 'WORKSTATION_ACCOUNT',
  // FEATURE-2026-007 (07 §6): linked / unlinked template (values = names), and the template that changed the codes of the same entry
  Template: 'WORKSTATION_TEMPLATE',
  TemplateSource: 'WORKSTATION_HISTORY_TEMPLATE_SOURCE',
};

function fieldLabel(fieldName: string): string {
  return FIELD_LABELS[fieldName] ?? fieldName;
}

/** TemplateSource only names the template (its old value is always empty): no struck-through dash under it. */
function showOldValue(change: WorkstationHistoryChange): boolean {
  return !(change.FieldName === 'TemplateSource' && (change.OldValue === null || change.OldValue === ''));
}

/** Translation keys the backend may put into a value instead of a text it does not have (removed code, unknown user). */
const VALUE_KEYS = ['WORKSTATION_ERROR_CODE_REMOVED', 'WORKSTATION_UNKNOWN_USER'];

function displayValue(fieldName: string, value: string | null): string {
  if (value === null || value === '') {
    if (fieldName === 'Template') {
      return translate('WORKSTATION_TEMPLATE_NONE');
    }
    return fieldName === 'CurrentUser' ? translate('WORKSTATION_NO_ACCOUNT') : '-';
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
  gap: 8px;
}

/* Date and old value share colour and weight. */
.history-date {
  font-size: 13.3px;
  font-weight: 400;
  color: var(--text-placeholder);
}

.history-badge {
  height: 24px;
  display: inline-flex;
  align-items: center;
  background: var(--background-inverted);
  padding: 0 8px;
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

/* Field name on top, the changed values below it (new value first, the old one struck through). */
.history-change-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

/* Field name black and bold, the new value grey, the old one a lighter grey (struck through). */
.change-field {
  color: var(--text-body);
  font-weight: 700;
  font-size: 13.3px;
  letter-spacing: 0.2px;
}

.change-values {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
}

.change-new {
  font-weight: 500;
  font-size: 15.2px;
  /* The host has no grey between --text-body and --text-placeholder: half of each (#717172 in the light theme). */
  color: color-mix(in srgb, var(--text-body) 50%, var(--text-placeholder));
  letter-spacing: 0.2px;
  word-break: break-word;
}

.change-old {
  color: var(--text-placeholder);
  font-weight: 400;
  text-decoration: line-through;
  font-size: 15.2px;
  letter-spacing: 0.2px;
  word-break: break-word;
}
</style>
