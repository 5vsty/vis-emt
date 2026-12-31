<template>
  <!--
    What the reporter knows about an own error that is on a tile (feedback 2026-12-16: the tile shows the title and the state only, the rest is here).
    The reporter's view carries no numbers and codes. The remarks of the handling side are listed so that the reporter can follow the error.
  -->
  <FlexStack class="emt-facts" gap="s">
    <FlexDetailPropertyRow :label="translate('EMT_REPORT_CONFIRM_ERROR')">
      <template #value><span class="emt-facts__text">{{ error.CodeTitle }}</span></template>
    </FlexDetailPropertyRow>
    <FlexDetailPropertyRow v-if="stateLabel !== ''" :label="translate('EMT_COL_STATUS')">
      <template #value><FlexTag :tone="stateTone" :text="stateLabel" /></template>
    </FlexDetailPropertyRow>
    <FlexDetailPropertyRow v-if="workstationText !== ''" :label="translate('EMT_COL_WORKSTATION')" :value="workstationText" />
    <FlexDetailPropertyRow v-if="error.TicketNumber" :label="translate('EMT_COL_TICKET')" :value="error.TicketNumber" />
    <!-- Who handles the ticket (read from the ticketing module by the backend); a backend without the name gets no row. -->
    <FlexDetailPropertyRow v-if="error.TicketNumber && ticketAssignee !== undefined" :label="translate('EMT_COL_ASSIGNEE')" :value="ticketAssignee || translate('EMT_UNASSIGNED')" />
    <!-- What the technician added to the description of the ticket (read from the ticketing module by the backend), without the lines EMT put there; only shown when there is a text. -->
    <FlexDetailPropertyRow v-if="error.TicketNumber && addedText !== ''" :label="translate('EMT_INFO_TICKET_DESCRIPTION')">
      <template #value><span class="emt-facts__text">{{ addedText }}</span></template>
    </FlexDetailPropertyRow>
    <FlexDetailPropertyRow :label="translate('EMT_COL_REPORTED_AT')" :value="formatDateTime(error.ReportedAt)" />
    <FlexDetailPropertyRow :label="translate('EMT_INFO_WAITING')" :value="waitingText" />
    <!-- Without a text the slot is left out, so that the row shows a dash. -->
    <FlexDetailPropertyRow :label="translate('EMT_DESCRIPTION')">
      <template v-if="description !== ''" #value><span class="emt-facts__text">{{ description }}</span></template>
    </FlexDetailPropertyRow>
    <!-- Every remark of the handling side, newest first: the text, under it who wrote it and when. No row at all while there is none (feedback 2026-12-16). -->
    <FlexDetailPropertyRow v-for="remark in remarks" :key="remark.Seq" :label="translate('EMT_COL_NOTE')" :description="remarkByline(remark)">
      <template #value><span class="emt-facts__text">{{ remark.Text }}</span></template>
    </FlexDetailPropertyRow>
  </FlexStack>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { FlexDetailPropertyRow, FlexStack } from '@fsdev/base';
import { FlexTag } from '@fsdev/tag';
import { MESSAGE_ID } from '@/constants';
import { sendRequest } from '@/utils/requests';
import { formatDateTime, useTranslate } from '@/utils/format';
import { elapsedText, reporterRemarks, TILE_STATE_TONE_STATUS, tileState } from '@/utils/errorCodeGrid';
import { statusTone } from '@/utils/statusTone';
import { addedTicketText } from '@/utils/ticketing';
import type { IFuncResponseGetErrorDetail } from '@/messages/backendToFrontend';
import type { ErrorEvent, ErrorSummary } from '@/types';

const props = defineProps<{
  error: ErrorSummary;
  /** Translated label of the state of the tile (empty for an error that is not on a tile). */
  stateLabel: string;
}>();

const translate = useTranslate();

/** Description of the error code and the remarks: only the detail of the error has them, it is read when the dialog opens and when the error changes. */
const codeDescription = ref('');
const events = ref<ErrorEvent[]>([]);
const ticketDescription = ref('');
const ticketAssignee = ref<string>();

const remarks = computed(() => reporterRemarks(events.value));
const description = computed(() => codeDescription.value || props.error.Description || '');
const addedText = computed(() => addedTicketText(ticketDescription.value, props.error, description.value));
const workstationText = computed(() => [props.error.WorkstationCode, props.error.WorkstationName].filter((part) => part).join(' · '));
/** The tone of the tag: the same as the tag on a white tile. */
const stateTone = computed(() => {
  const state = tileState(props.error);
  return statusTone(state === 'Normal' ? '' : TILE_STATE_TONE_STATUS[state]);
});

/** The clock of the waiting time; a minute is the finest unit shown, so every 30 s is enough. */
const now = ref(Date.now());
const clock = window.setInterval(() => {
  now.value = Date.now();
}, 30_000);
onBeforeUnmount(() => window.clearInterval(clock));

const waitingText = computed(() => {
  if (!props.error.ReportedAt) {
    return '';
  }
  return elapsedText(now.value - props.error.ReportedAt, translate) || translate('EMT_TILE_JUST_NOW');
});

function remarkByline(remark: ErrorEvent): string {
  return [remark.UserName, formatDateTime(remark.At)].filter((part) => part).join(' · ');
}

async function load() {
  const errorId = props.error.ErrorId;
  const response = await sendRequest<IFuncResponseGetErrorDetail>({ ID: MESSAGE_ID.EMT, funcGetErrorDetail: '', ErrorId: errorId });
  if (errorId !== props.error.ErrorId || response.Successful !== true) {
    return;
  }
  codeDescription.value = response.CodeDescription ?? '';
  events.value = response.Events ?? [];
  ticketDescription.value = response.TicketDescription ?? '';
  ticketAssignee.value = response.TicketAssigneeName;
}

watch(
  () => [props.error.ErrorId, props.error.Version],
  () => void load(),
  { immediate: true },
);
</script>

<style scoped>
/* A remark or a description may have line breaks and long words: kept and wrapped inside the dialog. */
.emt-facts__text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
