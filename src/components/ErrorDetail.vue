<template>
  <!--
    Sections in FlexBox, the rows of a section one under the other with 8px between them, in the small size of the control (FlexDetailPropertyRow size s:
    24px rows, small muted label; feedback 2026-12-17). The sections scroll; the actions are docked at the bottom of the right sheet (it is a right sheet).
    FlexBox keeps 12px to the next box itself.
  -->
  <section class="emt-detail" :aria-label="$translate('EMT_DETAIL')">
    <!--
      The title is in the header of the right sheet (headerTitle of the opener). The shell cannot change it after the window is open,
      so what the title used to say is a row now: the number for a manager; the name of the problem for the reporter, unless it is the title already.
      The reporter's view carries no numbers and codes.
    -->
    <template v-if="error !== undefined">
      <div class="emt-detail__body">
        <div v-if="actionError !== ''" class="emt-detail__notices">
          <FlexCallout tone="error" icon="icon-warning">{{ actionError }}</FlexCallout>
        </div>
        <FlexBox :label="$translate('EMT_SECTION_GENERAL')" :initial-expanded="true">
          <div class="emt-detail__rows">
            <FlexDetailPropertyRow size="s" v-if="!readOnly" :label="$translate('EMT_COL_ERROR_NUMBER')" :value="error.ErrorNumber" />
            <FlexDetailPropertyRow size="s" v-else-if="headerTitle !== error.CodeTitle" :label="$translate('EMT_REPORT_CONFIRM_ERROR')" :value="error.CodeTitle" />
            <FlexDetailPropertyRow size="s" :label="$translate('EMT_COL_STATUS')">
              <template #value><FlexTag :tone="statusTone(error.Status)" :text="$translate('EMT_STATUS_' + error.Status)" /></template>
            </FlexDetailPropertyRow>
            <template v-if="!readOnly">
              <FlexDetailPropertyRow size="s" :label="$translate('EMT_COL_SEVERITY')" :value="$translate('EMT_SEVERITY_' + error.Severity)" />
              <FlexDetailPropertyRow size="s" :label="$translate('EMT_COL_ERROR_CODE')" :value="`${error.ErrorCode} - ${error.CodeTitle}`" />
            </template>
            <FlexDetailPropertyRow size="s" v-if="workstationText" :label="$translate('EMT_COL_WORKSTATION')" :value="workstationText" />
            <FlexDetailPropertyRow size="s" v-else-if="error.LocationPath" :label="$translate('EMT_COL_LOCATION')" :value="error.LocationPath" />
            <FlexDetailPropertyRow size="s" v-if="!readOnly" :label="$translate('EMT_COL_REPORTER')" :value="error.ReporterName" />
            <!-- The ticket and its status are read directly from the ticketing module (the status is empty without a snapshot: the row shows a dash). -->
            <template v-if="!readOnly && error.TicketNumber">
              <FlexDetailPropertyRow size="s" :label="$translate('EMT_COL_TICKET')" :value="error.TicketNumber" />
              <FlexDetailPropertyRow size="s" :label="$translate('EMT_COL_TICKET_STATUS')" :value="ticketStatusText" />
            </template>
            <FlexDetailPropertyRow size="s" :label="$translate('EMT_COL_REPORTED_AT')" :value="formatDateTime(error.ReportedAt)" />
            <!-- The description of the error code (the catalog, current), else the own text of an error of an earlier version; without a text the slot is left out, so that the row shows a dash. -->
            <FlexDetailPropertyRow size="s" :label="$translate('EMT_DESCRIPTION')">
              <template v-if="description !== ''" #value
                ><span class="emt-detail__pre">{{ description }}</span></template
              >
            </FlexDetailPropertyRow>
          </div>
        </FlexBox>

        <!-- Without the ticketing module the section only says that tickets come later; the actions themselves are in the footer. -->
        <FlexBox v-if="showCreateTicket && !canCreateTicket()" :label="$translate('EMT_SECTION_PROCESSING')" :initial-expanded="true">
          <FlexCallout tone="info" icon="icon-info">{{ $translate('EMT_CREATE_TICKET_SOON') }}</FlexCallout>
        </FlexBox>

        <!-- Closed at first: a long history must not push the rest out of the window. The newest entry first, drawn as the history of the workstation window. -->
        <FlexBox :label="$translate('EMT_HISTORY')" :initial-expanded="false">
          <ErrorHistory :events="eventsNewestFirst" />
        </FlexBox>
      </div>

      <!--
        Docked at the bottom of the right sheet (feedback 2026-12-17). A manager creates the ticket here (ticketing module, docs/TICKETING-INTEGRATION-PLAN.md)
        and chooses the assignee in its draft, or closes the error (the reason is optional). Nothing else: no status buttons, no assignee, no severity, no note,
        no cancel (cancelling is the reporter's, on the tile).
      -->
      <div v-if="hasActions" class="emt-detail__footer">
        <!-- From the left, the main action first (feedback 2026-12-30). -->
        <FlexButton v-if="showCreateTicket && canCreateTicket()" type="Primary" size="M" icon-type="icon-floppy-o" :text="$translate('EMT_CREATE_TICKET')" :handle-click="openTicketDraft" />
        <ErrorChatButton v-if="showChat" :error-id="error.ErrorId" />
        <FlexButton v-if="canResolve" type="Secondary" size="M" icon-type="icon-cross" :text="$translate('EMT_CLOSE_ERROR')" :state="busy ? 'Disabled' : 'Default'" :handle-click="openResolve" />
      </div>
    </template>

    <!-- The error cannot be read (e.g. deleted after its retention period, opened from an old notification): a clear message, never an empty window. -->
    <div v-else-if="loadFailure !== ''" class="emt-detail__body">
      <FlexCallout tone="info" icon="icon-info">{{ loadFailure }}</FlexCallout>
    </div>

    <!-- Closing the error asks once; the reason is optional (FlexModal, confirmation configuration, the field is its body). -->
    <FlexModal
      as-confirm
      confirm-variant="primary"
      :open="resolveOpen"
      :title="$translate('EMT_CLOSE_ERROR')"
      :message="$translate('EMT_CLOSE_ERROR_MESSAGE')"
      :confirm-label="$translate('EMT_CLOSE_ERROR')"
      :cancel-label="$translate('EMT_CANCEL')"
      @confirm="confirmResolve"
      @close="resolveOpen = false"
    >
      <FlexStack gap="xs">
        <FlexLabel class="emt-detail__field-label" :for="actionFieldId" :text="$translate('EMT_ACTION_TEXT')" block />
        <FlexInput :id="actionFieldId" v-model="actionText" type="textarea" :rows="3" />
        <!-- A refusal of the backend (also a version conflict) is told here; the typed reason stays and the dialog stays open. -->
        <FlexCallout v-if="resolveError !== ''" tone="error" icon="icon-warning">{{ resolveError }}</FlexCallout>
      </FlexStack>
    </FlexModal>
  </section>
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
import { FlexModal } from '@fsdev/overlay';
import { FlexTag } from '@fsdev/tag';
import { EMT_PERMISSIONS, MESSAGE_ID, STORE_KEY } from '@/constants';
import { mapGetters } from '@/stores/storeLib';
import { useHasPermission } from '@/composables/useHasAccess';
import { sendRequest } from '@/utils/requests';
import { canCreateTicket, createTicketForError } from '@/utils/ticketing';
import { formatDateTime, useTranslate } from '@/utils/format';
import type { IFuncErrorChanged, IFuncResponseChangeError, IFuncResponseGetErrorDetail } from '@/messages/backendToFrontend';
import type { ErrorAction, ErrorEvent, ErrorSummary } from '@/types';
import { statusTone } from '@/utils/statusTone';
import ErrorChatButton from '@/chat/integration/ErrorChatButton.vue';
import { isErrorOpen, useChatAvailable } from '@/chat/integration/errorChat';
import ErrorHistory from './ErrorHistory.vue';

/** Opened as adaptive window from the Open button of a notification; the props are the window's Options. */
const props = withDefaults(
  defineProps<{
    errorId?: string;
    /** Reporter view: read only, no actions. */
    readOnly?: boolean;
    /** The title in the header of the right sheet (set by the opener, see openErrorDetail); taken here so that it does not land on the root element. */
    headerTitle?: string;
  }>(),
  { errorId: '', readOnly: false, headerTitle: '' },
);

const translate = useTranslate();
const canManage = useHasPermission(EMT_PERMISSIONS.PERMISSIONS.MANAGE_ERRORS);
const chatAvailable = useChatAvailable();

/** The last push about a changed error (somebody else changed it, or an action of this window came back). */
const { getLastErrorChanged } = mapGetters<{ getLastErrorChanged: ComputedRef<IFuncErrorChanged | null> }>(STORE_KEY);

const error = ref<ErrorSummary>();
const events = ref<ErrorEvent[]>([]);
const allowedActions = ref<ErrorAction[]>([]);
const codeDescription = ref('');
/** Why the error could not be read (translated); empty while it is loading or shown. */
const loadFailure = ref('');

const busy = ref(false);
/** The confirmation of "Close error" is open. */
const resolveOpen = ref(false);
/** Why the last attempt to close the error failed (translated); empty while there is none. */
const resolveError = ref('');
/** A refusal of "close error" that trying again cannot change (the error ended meanwhile, no permission, …): shown in the window, not in the dialog. */
const actionError = ref('');
/** The optional reason of closing the error. */
const actionText = ref('');
/** Id of the reason field of the dialog; the label refers to it. */
const actionFieldId = `emt-action-text-${uuidv4()}`;

/**
 * "Create ticket" for those who handle errors (the reporter's view never shows it): the backend offers it (AllowedActions) only for an Active error without a ticket,
 * and the ticketing module must be loaded and allow the user to create (canCreateTicket).
 */
const showCreateTicket = computed(() => !props.readOnly && canManage.value && allowedActions.value.includes('CreateTicket'));
/** "Close error" (resolve): the backend offers it to managers while the error is Active. */
const canResolve = computed(() => !props.readOnly && canManage.value && allowedActions.value.includes('Resolve'));
/** The newest entry first: the history is for looking back, what happened last is what one wants to see. */
const eventsNewestFirst = computed(() => [...events.value].sort((a, b) => b.At - a.At || b.Seq - a.Seq));
/** The chat with the reporter, while the error is open (its conversation is deleted when it ends). */
const showChat = computed(() => !props.readOnly && canManage.value && chatAvailable.value && error.value !== undefined && isErrorOpen(error.value.Status));
/** The footer is shown only when it holds a button. */
const hasActions = computed(() => showChat.value || (showCreateTicket.value && canCreateTicket()) || canResolve.value);
/** The current status of the ticket (read directly from the ticketing module); empty when it is not known. */
const ticketStatusText = computed(() => (error.value?.TicketStatus ? translate('EMT_TICKET_STATUS_' + error.value.TicketStatus) : ''));
/** The name of the workstation of the error as it was when it was reported (its code if it had no name); empty for an error without one. It replaces the place row. */
const workstationText = computed(() => error.value?.WorkstationName || error.value?.WorkstationCode || '');
/** The description of the error code (current), else the own text of an error of an earlier version. */
const description = computed(() => codeDescription.value || error.value?.Description || '');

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
    loadFailure.value = '';
  } else if (error.value === undefined) {
    // NotFound = purged after the retention period; the other reasons (no permission, service unavailable) have their own text
    loadFailure.value = translate(response.Reason === 'NotFound' ? 'EMT_DETAIL_GONE' : 'EMT_REASON_' + (response.Reason ?? 'Internal'));
  }
}

/** Applies the shared change response at once, then reloads the detail (timeline, allowed actions); after a refusal it is reloaded too, so that the state is current. */
async function applyChange(response: IFuncResponseChangeError) {
  if (response.Successful === true) {
    if (response.Error !== undefined && response.Error.ErrorId === props.errorId) {
      error.value = response.Error;
    }
    await load();
    return;
  }
  await load();
}

function openResolve() {
  actionText.value = '';
  resolveError.value = '';
  actionError.value = '';
  resolveOpen.value = true;
}

/**
 * Closes the error as resolved. The detail is read again after every answer so that what the window shows is current. Only a version conflict can succeed when
 * tried again: then the dialog opens again (after the detail was read, so a second try sends the new version) with the reason and the typed text kept, as long as
 * the error can still be closed. Any other refusal closes the dialog and is shown in the window.
 */
async function confirmResolve() {
  resolveOpen.value = false;
  if (error.value === undefined || busy.value) {
    return;
  }
  busy.value = true;
  const text = actionText.value.trim();
  const response = await sendRequest<IFuncResponseChangeError>({
    ID: MESSAGE_ID.EMT,
    funcResolveError: '',
    ErrorId: error.value.ErrorId,
    ExpectedVersion: error.value.Version,
    ...(text !== '' ? { Text: text } : {}),
  });
  busy.value = false;
  actionError.value = '';
  await applyChange(response);
  if (response.Successful === true) {
    actionText.value = '';
    return;
  }
  const message = translate('EMT_REASON_' + (response.Reason ?? 'Internal'));
  if (response.Reason === 'Conflict' && canResolve.value) {
    resolveError.value = message;
    resolveOpen.value = true;
  } else {
    actionError.value = message;
  }
}

onMounted(load);

// A change of the shown error by somebody else (ticket, status) shows up without closing and opening the window.
watch(getLastErrorChanged, (change) => {
  if (change !== null && change.ErrorId === props.errorId) {
    void load();
  }
});
watch(
  () => props.errorId,
  () => {
    resolveOpen.value = false;
    void load();
  },
);
</script>

<style scoped>
/* The window fills the height of the panel of the right sheet: the sections scroll, the actions stay docked at the bottom. */
.emt-detail {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-height: 0;
}
.emt-detail__body {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: none;
}
/*
 * The label of the reason (feedback 2026-12-17): the label size of the AMF controls (13.3px, as the floating label of FlexInput and the small rows of
 * FlexDetailPropertyRow) in the muted colour of those rows, like the fields of the error code window (EmtField size s). On the root of FlexLabel, as its rules allow.
 */
.emt-detail__field-label {
  font-size: 13.3px;
  line-height: 1.4;
  color: var(--gray-5c5c5c, #5c5c5c);
}
/* Same bar as the error code window: a 1px divider above the buttons (feedback 2026-12-17), 8px between the buttons, from the left (feedback 2026-12-30). */
.emt-detail__footer {
  flex: 0 0 auto;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-start;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--outline, #e3e3e3);
  background: var(--background-primary-interface, #ffffff);
}
.emt-detail__notices {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
}
/* The rows of a section sit one under the other; the rows draw themselves (as the read-only rows of the workstation window). */
.emt-detail__rows {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.emt-detail__pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
