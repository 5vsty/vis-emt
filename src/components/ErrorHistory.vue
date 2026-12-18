<template>
  <!--
    History of an error with the same structure, classes and look as the history of the workstation window (WorkstationHistory.vue, which follows
    LogHistory.vue of DeviceManager; feedback 2026-12-16). Per entry: date and who did it, the event, a change of a value (new value first, the old one
    struck through) and the text of the entry.
  -->
  <div class="history-list">
    <div v-if="events.length === 0" class="history-empty">-</div>
    <div v-for="event in events" :key="event.Seq" class="history-item">
      <div class="history-header">
        <span class="history-date">{{ formatDateTime(event.At) }}</span>
        <span v-if="event.UserName" class="history-badge">{{ event.UserName }}</span>
      </div>

      <div class="history-event">
        <div class="history-event-name">{{ $translate('EMT_EVENT_' + event.EventType) }}</div>
      </div>

      <div v-if="hasChange(event)" class="history-changes">
        <div class="history-change-row">
          <span class="change-field">{{ $translate(changeLabel(event)) }}</span>
          <div class="change-values">
            <span class="change-new">{{ displayValue(event, event.ToValue) }}</span>
            <span class="change-old">{{ displayValue(event, event.FromValue) }}</span>
          </div>
        </div>
      </div>

      <div v-if="event.Text" class="history-text">{{ historyText(event.Text) }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { formatDateTime, useTranslate } from '@/utils/format';
import type { ErrorEvent } from '@/types';

/** The events of the error, in the order they are shown (the caller sorts them, newest first). */
defineProps<{
  events: ErrorEvent[];
}>();

const translate = useTranslate();

/** The backend stores "Acknowledge all" as the reason of the errors it closed that way (feedback 16.12, 1.3); shown in the language of the user. Other texts are what a person typed. */
function historyText(text: string): string {
  return text === 'Acknowledge all' ? translate('EMT_ACK_ALL') : text;
}

function hasChange(event: ErrorEvent): boolean {
  return Boolean(event.FromValue || event.ToValue);
}

/** The value that changed: the status for a status change, the severity for a change of the severity, else the name of the event. */
function changeLabel(event: ErrorEvent): string {
  switch (event.EventType) {
    case 'StatusChanged':
      return 'EMT_COL_STATUS';
    case 'SeverityChanged':
      return 'EMT_COL_SEVERITY';
    default:
      return 'EMT_EVENT_' + event.EventType;
  }
}

/** Status and severity are wire values: shown with their translated names; an empty value is a dash. */
function displayValue(event: ErrorEvent, value: string | undefined): string {
  if (value === undefined || value === '') {
    return '-';
  }
  if (event.EventType === 'StatusChanged') {
    return translate('EMT_STATUS_' + value);
  }
  if (event.EventType === 'SeverityChanged') {
    return translate('EMT_SEVERITY_' + value);
  }
  return value;
}
</script>

<style scoped>
/* The same rules as WorkstationHistory.vue, so both histories of the right sheet look alike. */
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

/* The text of the entry (a note, the reason of a status change, the ticket number): as the new value, line breaks kept. */
.history-text {
  font-size: 13.3px;
  color: var(--text-body);
  letter-spacing: 0.2px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
