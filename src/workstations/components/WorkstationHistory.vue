<template>
  <!-- Same structure, classes and look as LogHistory.vue of DeviceManager (VIS/device-manager); AMF has no history component. -->
  <div class="history-list">
    <div v-for="(item, index) in sortedHistories" :key="index" class="history-item">
      <div class="history-header">
        <span class="history-date">{{ formatDateTime(item.PerformedDate) }}</span>
        <span v-if="item.UserName" class="history-badge">{{ item.UserName }}</span>
      </div>

      <!-- Type 1: event; one that carries facts lists them like field changes. -->
      <div v-if="item.Type === 1 && item.EventName" class="history-event">
        <div class="history-event-name">{{ $translate(item.EventName) }}</div>
        <div v-if="item.Changes?.length" class="history-changes">
          <div v-for="(change, ci) in item.Changes" :key="ci" class="history-change-row">
            <span class="change-field">{{ $translate(fieldLabel(change.FieldName)) }}</span>
            <span class="change-new">{{ displayValue(change.FieldName, change.NewValue) }}</span>
            <span v-if="change.OldValue !== null && showOldValue(change)" class="change-old">{{ displayValue(change.FieldName, change.OldValue) }}</span>
          </div>
        </div>
      </div>

      <!-- Type 0: field changes; the field name on the left, then the new value and the old one struck through. -->
      <div v-else-if="item.Type === 0 && item.Changes?.length" class="history-changes">
        <div v-for="(change, ci) in item.Changes" :key="ci" class="history-change-row">
          <span class="change-field">{{ $translate(fieldLabel(change.FieldName)) }}</span>
          <div class="change-value">
            <span class="change-new">{{ displayValue(change.FieldName, change.NewValue) }}</span>
            <span v-if="showOldValue(change)" class="change-old">{{ displayValue(change.FieldName, change.OldValue) }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { formatDateTime, useTranslate } from '@/utils/format';
import type { WorkstationHistoryChange, WorkstationHistoryItem } from '../types';

/**
 * History of a workstation (07: `WorkstationDetail.History`), newest first. Without entries the caller leaves the slot of its FlexBox
 * empty, so that the box disables its chevron (as DeviceManager).
 */
const props = defineProps<{
  histories: WorkstationHistoryItem[];
}>();

const translate = useTranslate();

/** Newest first, whatever order the entries come in (as DeviceManager); an entry without date goes last. */
const sortedHistories = computed(() => [...(props.histories ?? [])].sort((a, b) => (b.PerformedDate || 0) - (a.PerformedDate || 0)));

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

/** TemplateSource only names the template (its old value is always empty): no struck-through dash next to it. */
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
/* The rules of LogHistory.vue of DeviceManager, so both histories look alike. */
.history-list {
  display: flex;
  flex-direction: column;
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
  gap: 4px;
}

/* Rows grow with their content: a long value wraps instead of overlapping the next row. */
.history-change-row {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 10px;
  align-self: stretch;
  min-height: 10px;
  font-size: 15.2px;
  font-style: normal;
  font-weight: 400;
  line-height: 1;
  letter-spacing: 0.2px;
}

.change-new,
.change-old {
  min-width: 0;
  word-break: break-word;
}

.change-field {
  color: var(--text-body);
  min-width: 150px;
}

.change-field::after {
  content: ':';
}

.change-value {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1 0 0;
}

.change-new {
  font-weight: 500;
  flex: 2;
  font-size: 15.2px;
  color: var(--text-body);
  letter-spacing: 0.2px;
}

.change-old {
  color: var(--text-placeholder);
  text-decoration: line-through;
  flex: 2;
  font-size: 15.2px;
  letter-spacing: 0.2px;
}
</style>
