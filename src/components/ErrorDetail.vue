<template>
  <!-- SPIKE: only the controls of ai-controls, no own styles (rows = FlexDetailPropertyRow, layout = FlexStack). -->
  <!-- gap none: FlexBox keeps 12px to the next box itself. -->
  <FlexStack gap="none" :aria-label="$translate('EMT_DETAIL')">
    <!--
      The title is in the header of the right sheet (headerTitle of the opener). The shell cannot change it after the window is open,
      so what the title used to say is a row now: the number for a manager; the name of the problem for the reporter, unless it is the title already.
      The reporter's view carries no numbers and codes.
    -->
    <template v-if="error !== undefined">
      <FlexBox :label="$translate('EMT_SECTION_GENERAL')" :initial-expanded="true">
        <FlexStack gap="none">
          <FlexDetailPropertyRow v-if="!readOnly" :label="$translate('EMT_COL_ERROR_NUMBER')" :value="error.ErrorNumber" />
          <FlexDetailPropertyRow v-else-if="headerTitle !== error.CodeTitle" :label="$translate('EMT_REPORT_CONFIRM_ERROR')" :value="error.CodeTitle" />
          <FlexDetailPropertyRow :label="$translate('EMT_COL_STATUS')">
            <template #value><FlexTag :tone="statusTone(error.Status)" :text="$translate('EMT_STATUS_' + error.Status)" /></template>
          </FlexDetailPropertyRow>
          <template v-if="!readOnly">
            <FlexDetailPropertyRow :label="$translate('EMT_COL_SEVERITY')" :value="$translate('EMT_SEVERITY_' + error.Severity)" />
            <FlexDetailPropertyRow :label="$translate('EMT_COL_ERROR_CODE')" :value="`${error.ErrorCode} - ${error.CodeTitle}`" />
          </template>
          <FlexDetailPropertyRow v-if="workstationText" :label="$translate('EMT_COL_WORKSTATION')" :value="workstationText" />
          <FlexDetailPropertyRow v-else-if="error.LocationPath" :label="$translate('EMT_COL_LOCATION')" :value="error.LocationPath" />
          <FlexDetailPropertyRow v-if="!readOnly" :label="$translate('EMT_COL_REPORTER')" :value="error.ReporterName" />
          <!-- No assignee: the row shows a dash by itself. -->
          <FlexDetailPropertyRow :label="$translate('EMT_COL_ASSIGNEE')" :value="error.AssigneeName ?? ''" />
          <FlexDetailPropertyRow v-if="!readOnly && error.TicketNumber" :label="$translate('EMT_COL_TICKET')" :value="ticketText" />
          <FlexDetailPropertyRow :label="$translate('EMT_COL_REPORTED_AT')" :value="formatDateTime(error.ReportedAt)" />
          <!-- The description of the error code (the catalog, current), else the own text of an error of an earlier version; empty shows a dash.
               SPIKE: the row shows the text on one paragraph (line breaks of the text are not kept without an own style). -->
          <FlexDetailPropertyRow :label="$translate('EMT_DESCRIPTION')" :value="description" />
        </FlexStack>
      </FlexBox>

      <FlexBox v-if="hasProcessing" :label="$translate('EMT_SECTION_PROCESSING')" :initial-expanded="true">
        <FlexStack gap="s">
          <!--
            A manager creates the ticket here (ticketing module, docs/TICKETING-INTEGRATION-PLAN.md) and chooses the assignee in its draft. No status buttons, no assignee and no
            severity here any more. Cancelling the report stays (the reporter or a manager, while the error is new).
          -->
          <FlexStack v-if="(showCreateTicket || canCancel) && pendingAction === null" direction="row" gap="s" wrap>
            <FlexButton v-if="showCreateTicket && canCreateTicket()" type="Primary" size="M" icon-type="icon-ticket_add" :text="$translate('EMT_CREATE_TICKET')" :handle-click="openTicketDraft" />
            <FlexButton v-if="canCancel" type="Secondary" size="M" icon-type="icon-cross" :text="$translate('EMT_ACTION_Cancel')" :state="busy ? 'Disabled' : 'Default'" :handle-click="() => startAction('Cancel')" />
          </FlexStack>
          <FlexCallout v-if="showCreateTicket && !canCreateTicket() && pendingAction === null" tone="info" icon="icon-info">{{ $translate('EMT_CREATE_TICKET_SOON') }}</FlexCallout>

          <FlexStack v-if="pendingAction !== null" gap="xs">
            <FlexLabel :for="actionFieldId" :text="$translate('EMT_ACTION_TEXT')" block>
              <template v-if="textRequired" #suffix><span aria-hidden="true">*</span></template>
            </FlexLabel>
            <FlexInput :id="actionFieldId" v-model="actionText" type="textarea" :rows="3" :required="textRequired" :invalid="actionTextError !== ''" />
            <FlexCallout v-if="actionTextError !== ''" tone="error" icon="icon-warning">{{ actionTextError }}</FlexCallout>
            <FlexStack direction="row" gap="s" wrap>
              <FlexButton type="Primary" size="M" icon-type="icon-check" :text="$translate('EMT_CONFIRM')" :state="busy ? 'Disabled' : 'Default'" :handle-click="confirmAction" />
              <FlexButton type="Secondary" size="M" icon-type="icon-cross" :text="$translate('EMT_CANCEL')" :handle-click="cancelAction" />
            </FlexStack>
          </FlexStack>
        </FlexStack>
      </FlexBox>

      <!-- Closed at first: a long history must not push the rest out of the window. The newest entry first.
           SPIKE: one property row per entry (event; date; who, change and note as the description) instead of the own history layout. -->
      <FlexBox :label="$translate('EMT_HISTORY')" :initial-expanded="false">
        <FlexStack v-if="eventsNewestFirst.length > 0" gap="none">
          <FlexDetailPropertyRow v-for="event in eventsNewestFirst" :key="event.Seq" :label="$translate('EMT_EVENT_' + event.EventType)" :value="formatDateTime(event.At)" :description="historyText(event)" />
        </FlexStack>
      </FlexBox>
    </template>
  </FlexStack>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch, type ComputedRef } from 'vue';
import { v4 as uuidv4 } from 'uuid';
import { FlexBox } from '@fsdev/box';
import { FlexButton } from '@fsdev/button';
import { FlexDetailPropertyRow, FlexStack } from '@fsdev/base';
import { FlexCallout } from '@fsdev/callout';
import { FlexLabel } from '@fsdev/label';
import { FlexInput } from '@fsdev/input';
import { FlexTag } from '@fsdev/tag';
import { EMT_PERMISSIONS, MESSAGE_ID, STORE_KEY } from '@/constants';
import { mapGetters } from '@/stores/storeLib';
import { useHasPermission } from '@/composables/useHasAccess';
import { sendRequest } from '@/utils/requests';
import { canCreateTicket, canOfferTicket, createTicketForError } from '@/utils/ticketing';
import { formatDateTime, useTranslate } from '@/utils/format';
import type { IFuncErrorChanged, IFuncResponseChangeError, IFuncResponseGetErrorDetail } from '@/messages/backendToFrontend';
import type { ErrorAction, ErrorEvent, ErrorSummary } from '@/types';
import { statusTone } from '@/utils/statusTone';

/** Opened as adaptive window from the error list and the report page; the props are the window's Options. */
const props = withDefaults(
  defineProps<{
    errorId?: string;
    /** Reporter view: only the cancel action is offered, no editing. */
    readOnly?: boolean;
    /** The title in the header of the right sheet (set by the opener, see openErrorDetail); taken here so that it does not land on the root element. */
    headerTitle?: string;
  }>(),
  { errorId: '', readOnly: false, headerTitle: '' },
);

const translate = useTranslate();
const canManage = useHasPermission(EMT_PERMISSIONS.PERMISSIONS.MANAGE_ERRORS);

/** The last push about a changed error (somebody else changed it, or an action of this window came back). */
const { getLastErrorChanged } = mapGetters<{ getLastErrorChanged: ComputedRef<IFuncErrorChanged | null> }>(STORE_KEY);

const error = ref<ErrorSummary>();
const events = ref<ErrorEvent[]>([]);
const allowedActions = ref<ErrorAction[]>([]);
const codeDescription = ref('');

const busy = ref(false);
/** Field error under the action text (required for some actions). */
const actionTextError = ref('');
const pendingAction = ref<ErrorAction | null>(null);
const actionText = ref('');
/** Id of the text field of the pending action; the label and the error line refer to it. */
const actionFieldId = `emt-action-text-${uuidv4()}`;

const TEXT_REQUIRED: ErrorAction[] = ['Resolve', 'Reopen', 'Reject', 'Cancel'];

/**
 * "Create ticket" for those who handle errors (the reporter's view never shows it), only while the error has no ticket yet (the ticket row above shows it).
 * A ticket that was archived or removed no longer counts once the error was reopened: a resolved error would not follow a new ticket, so it is reopened first.
 */
const showCreateTicket = computed(() => !props.readOnly && canManage.value && canOfferTicket(error.value));
/** Cancelling the report: the backend offers it to the reporter and to managers while the error is new. */
const canCancel = computed(() => allowedActions.value.includes('Cancel'));
const textRequired = computed(() => pendingAction.value !== null && TEXT_REQUIRED.includes(pendingAction.value));
/** The newest entry first: the history is for looking back, what happened last is what one wants to see. */
const eventsNewestFirst = computed(() => [...events.value].sort((a, b) => b.At - a.At || b.Seq - a.Seq));
const hasProcessing = computed(() => showCreateTicket.value || canCancel.value || pendingAction.value !== null);
/** The ticket number with its last known status. */
const ticketText = computed(() => {
  const current = error.value;
  if (current === undefined) {
    return '';
  }
  return current.TicketStatus ? `${current.TicketNumber} · ${translate('EMT_TICKET_STATUS_' + current.TicketStatus)}` : current.TicketNumber;
});
/** The name of the workstation of the error as it was when it was reported (its code if it had no name); empty for an error without one. It replaces the place row. */
const workstationText = computed(() => error.value?.WorkstationName || error.value?.WorkstationCode || '');
/** The description of the error code (current), else the own text of an error of an earlier version. */
const description = computed(() => codeDescription.value || error.value?.Description || '');

/** Description of a history row: who, the change (new ← old) and the note, in that order. */
function historyText(event: ErrorEvent): string {
  const change = event.FromValue || event.ToValue ? `${event.ToValue ?? ''} ← ${event.FromValue ?? ''}` : '';
  return [event.UserName, change, event.Text].filter((part) => part !== undefined && part !== null && part !== '').join(' · ');
}

/** Opens the pre-filled ticket draft of the ticketing module; the manager chooses the assignee there. */
function openTicketDraft() {
  if (error.value) {
    createTicketForError(error.value, codeDescription.value);
  }
}

async function load() {
  if (props.errorId === '') {
    return;
  }
  const response = await sendRequest<IFuncResponseGetErrorDetail>({ ID: MESSAGE_ID.EMT, funcGetErrorDetail: '', ErrorId: props.errorId });
  if (response.Successful === true && response.Error !== undefined) {
    error.value = response.Error;
    events.value = response.Events ?? [];
    allowedActions.value = response.AllowedActions ?? [];
    codeDescription.value = response.CodeDescription ?? '';
  }
}

/** Applies the shared change response at once, then reloads the detail (timeline, allowed actions); on a version conflict it is only reloaded. */
async function applyChange(response: IFuncResponseChangeError) {
  if (response.Successful === true) {
    if (response.Error !== undefined && response.Error.ErrorId === props.errorId) {
      error.value = response.Error;
    }
    await load();
    return;
  }
  if (response.Reason === 'Conflict') {
    await load();
  }
}

function startAction(action: ErrorAction) {
  actionTextError.value = '';
  actionText.value = '';
  if (TEXT_REQUIRED.includes(action)) {
    pendingAction.value = action;
    return;
  }
  void runAction(action, '');
}

function cancelAction() {
  pendingAction.value = null;
  actionText.value = '';
}

async function confirmAction() {
  const action = pendingAction.value;
  if (action === null) {
    return;
  }
  if (textRequired.value && actionText.value.trim() === '') {
    actionTextError.value = translate('EMT_VALIDATION_REQUIRED');
    return;
  }
  await runAction(action, actionText.value.trim());
}

async function runAction(action: ErrorAction, text: string) {
  if (error.value === undefined || busy.value) {
    return;
  }
  busy.value = true;
  const response =
    action === 'Cancel'
      ? await sendRequest<IFuncResponseChangeError>({ ID: MESSAGE_ID.EMT, funcCancelError: '', ErrorId: error.value.ErrorId, ExpectedVersion: error.value.Version, Text: text })
      : await sendRequest<IFuncResponseChangeError>({
          ID: MESSAGE_ID.EMT,
          funcChangeErrorStatus: '',
          ErrorId: error.value.ErrorId,
          Action: action,
          ExpectedVersion: error.value.Version,
          ...(text !== '' ? { Text: text } : {}),
        });
  busy.value = false;
  pendingAction.value = null;
  actionText.value = '';
  await applyChange(response);
}

onMounted(load);

// A change of the shown error by somebody else (assignee, status, note) shows up without closing and opening the window.
watch(getLastErrorChanged, (change) => {
  if (change !== null && change.ErrorId === props.errorId) {
    void load();
  }
});
watch(
  () => props.errorId,
  () => {
    pendingAction.value = null;
    void load();
  },
);
</script>
