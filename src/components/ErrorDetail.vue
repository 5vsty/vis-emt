<template>
  <div class="emt-detail" :aria-label="$translate('EMT_DETAIL')">
    <div class="emt-detail__body">
      <div class="col-100 form-horizontal">
        <!-- The reporter's view carries no numbers and codes: the name of the problem is the title. -->
        <h5 class="px-6 window-title">{{ readOnly ? (error?.CodeTitle ?? '') : `${$translate('EMT_DETAIL')} ${error?.ErrorNumber ?? ''}` }}</h5>
        <div class="title pb-05"></div>
      </div>

      <template v-if="error !== undefined">
        <FlexBox :label="$translate('EMT_SECTION_GENERAL')" :initial-expanded="true">
          <dl class="emt-facts">
            <dt>{{ $translate('EMT_COL_STATUS') }}</dt>
            <dd><StatusTag :status="error.Status" :label="$translate('EMT_STATUS_' + error.Status)" /></dd>
            <template v-if="!readOnly">
              <dt>{{ $translate('EMT_COL_SEVERITY') }}</dt>
              <dd>{{ $translate('EMT_SEVERITY_' + error.Severity) }}</dd>
              <dt>{{ $translate('EMT_COL_ERROR_CODE') }}</dt>
              <dd>{{ error.ErrorCode }} - {{ error.CodeTitle }}</dd>
            </template>
            <template v-if="error.LocationPath">
              <dt>{{ $translate('EMT_COL_LOCATION') }}</dt>
              <dd>{{ error.LocationPath }}</dd>
            </template>
            <template v-if="!readOnly">
              <dt>{{ $translate('EMT_COL_REPORTER') }}</dt>
              <dd>{{ error.ReporterName }}</dd>
            </template>
            <dt>{{ $translate('EMT_COL_ASSIGNEE') }}</dt>
            <dd>{{ error.AssigneeName || '-' }}</dd>
            <template v-if="!readOnly && error.TicketNumber">
              <dt>{{ $translate('EMT_COL_TICKET') }}</dt>
              <dd>{{ error.TicketNumber }}<template v-if="error.TicketStatus"> · {{ $translate('EMT_TICKET_STATUS_' + error.TicketStatus) }}</template></dd>
            </template>
            <dt>{{ $translate('EMT_COL_REPORTED_AT') }}</dt>
            <dd>{{ formatDateTime(error.ReportedAt) }}</dd>
            <dt>{{ $translate('EMT_DESCRIPTION') }}</dt>
            <!-- The description of the error code (the catalog, current: a change there shows on every error of the code); the own text of an error of an earlier version comes second. -->
            <dd class="emt-pre">{{ codeDescription || error.Description || '-' }}</dd>
          </dl>
        </FlexBox>

        <FlexBox v-if="hasProcessing" :label="$translate('EMT_SECTION_PROCESSING')" :initial-expanded="true">
          <div class="emt-section">
            <!--
              A manager creates the ticket here (ticketing module, docs/TICKETING-INTEGRATION-PLAN.md) and chooses the assignee in its draft. No status buttons, no assignee and no
              severity here any more. Cancelling the report stays (the reporter or a manager, while the error is new).
            -->
            <div v-if="(showCreateTicket || canCancel) && pendingAction === null" class="emt-actions">
              <FlexButton v-if="showCreateTicket && canCreateTicket()" type="Primary" size="M" icon-type="icon-ticket_add" :text="$translate('EMT_CREATE_TICKET')" :handle-click="openTicketDraft" />
              <FlexButton v-if="canCancel" type="Secondary" size="M" icon-type="icon-cross" :text="$translate('EMT_ACTION_Cancel')" :state="busy ? 'Disabled' : 'Default'" :handle-click="() => startAction('Cancel')" />
            </div>
            <p v-if="showCreateTicket && !canCreateTicket() && pendingAction === null" class="emt-hint">{{ $translate('EMT_CREATE_TICKET_SOON') }}</p>

            <div v-if="pendingAction !== null" class="emt-field">
              <FieldTextarea v-model="actionText" :label="$translate('EMT_ACTION_TEXT')" :required="textRequired" :error-text="actionTextError" />
              <div class="emt-actions">
                <FlexButton type="Primary" size="M" icon-type="icon-check" :text="$translate('EMT_CONFIRM')" :state="busy ? 'Disabled' : 'Default'" :handle-click="confirmAction" />
                <FlexButton type="Secondary" size="M" icon-type="icon-cross" :text="$translate('EMT_CANCEL')" :handle-click="cancelAction" />
              </div>
            </div>

          </div>
        </FlexBox>

        <!-- Closed at first: a long history must not push the rest out of the window. -->
        <FlexBox :label="$translate('EMT_HISTORY')" :initial-expanded="false">
          <div v-if="eventsNewestFirst.length > 0" class="emt-history">
            <div v-for="event in eventsNewestFirst" :key="event.Seq" class="emt-history__item">
              <div class="emt-history__header">
                <span class="emt-history__date">{{ formatDateTime(event.At) }}</span>
                <span v-if="event.UserName" class="emt-history__user">{{ event.UserName }}</span>
              </div>
              <div class="emt-history__event">{{ $translate('EMT_EVENT_' + event.EventType) }}</div>
              <div v-if="event.FromValue || event.ToValue" class="emt-history__change">
                <span class="emt-history__new">{{ event.ToValue ?? '' }}</span>
                <span class="emt-history__old">{{ event.FromValue ?? '' }}</span>
              </div>
              <div v-if="event.Text" class="emt-history__text emt-pre">{{ event.Text }}</div>
            </div>
          </div>
        </FlexBox>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch, type ComputedRef } from 'vue';
import { FlexBox } from '@fsdev/box';
import { FlexButton } from '@fsdev/button';
import { EMT_PERMISSIONS, FINAL_STATUSES, MESSAGE_ID, STORE_KEY } from '@/constants';
import { mapGetters } from '@/stores/storeLib';
import { useHasPermission } from '@/composables/useHasAccess';
import { sendRequest } from '@/utils/requests';
import { canCreateTicket, createTicketForError } from '@/utils/ticketing';
import { formatDateTime, useTranslate } from '@/utils/format';
import type { IFuncErrorChanged, IFuncResponseChangeError, IFuncResponseGetErrorDetail } from '@/messages/backendToFrontend';
import type { ErrorAction, ErrorEvent, ErrorSummary } from '@/types';
import StatusTag from './StatusTag.vue';
import FieldTextarea from './FieldTextarea.vue';

/** Opened as adaptive window from the error list and the report page; the props are the window's Options. */
const props = withDefaults(
  defineProps<{
    errorId?: string;
    /** Reporter view: only the cancel action is offered, no editing. */
    readOnly?: boolean;
  }>(),
  { errorId: '', readOnly: false },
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

const TEXT_REQUIRED: ErrorAction[] = ['Resolve', 'Reopen', 'Reject', 'Cancel'];

const isFinal = computed(() => error.value !== undefined && (FINAL_STATUSES as readonly string[]).includes(error.value.Status));
/** "Create ticket" for those who handle errors, while the error is open (the reporter's view never shows it). */
/** "Create ticket" only while the error has no ticket yet; then the ticket row above shows it. */
const showCreateTicket = computed(() => !props.readOnly && canManage.value && !isFinal.value && !error.value?.TicketNumber);
/** Cancelling the report: the backend offers it to the reporter and to managers while the error is new. */
const canCancel = computed(() => allowedActions.value.includes('Cancel'));
const textRequired = computed(() => pendingAction.value !== null && TEXT_REQUIRED.includes(pendingAction.value));
/** The newest entry first: the history is for looking back, what happened last is what one wants to see. */
const eventsNewestFirst = computed(() => [...events.value].sort((a, b) => b.At - a.At || b.Seq - a.Seq));
const hasProcessing = computed(() => showCreateTicket.value || canCancel.value || pendingAction.value !== null);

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

<style scoped>
.emt-detail {
  display: flex;
  flex-direction: column;
  padding-bottom: 1rem;
}
.emt-detail__body {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.px-6 {
  padding-left: 1.5rem;
  padding-right: 1.5rem;
}
/* Keeps the title clear of the back button of the adaptive window. */
.window-title {
  padding-left: 1.75rem;
}
.pb-05 {
  padding-bottom: 0.25rem;
}
.emt-section {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.emt-facts {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 0.5rem 1rem;
  margin: 0;
}
.emt-facts dt {
  font-weight: 500;
  color: var(--text-placeholder);
}
.emt-facts dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.emt-pre {
  white-space: pre-wrap;
}
.emt-field {
  display: flex;
  flex-direction: column;
  margin: 0.25rem 0;
}
.emt-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0.25rem 0;
}
.emt-hint {
  margin: 0;
  font-size: 0.85em;
  color: var(--text-placeholder, #6b6b6b);
}
.emt-error {
  color: var(--error-color, #c62828);
}

/* The history looks like the one of the device manager (LogHistory). */
.emt-history {
  display: flex;
  flex-direction: column;
}
.emt-history__item {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 0;
  border-bottom: 1px solid var(--outline);
}
.emt-history__item:last-child {
  border-bottom: none;
}
.emt-history__header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.emt-history__date {
  font-size: 13.3px;
  color: var(--text-placeholder);
}
.emt-history__user {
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
.emt-history__event {
  font-weight: 500;
  font-size: 14px;
  color: var(--text-body, #343437);
  letter-spacing: 0.2px;
}
.emt-history__change {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 15.2px;
  letter-spacing: 0.2px;
}
.emt-history__new {
  font-weight: 500;
  color: var(--text-body);
}
.emt-history__old {
  color: var(--text-placeholder);
  text-decoration: line-through;
}
.emt-history__text {
  color: var(--text-placeholder, #888);
  font-size: 13.3px;
  overflow-wrap: anywhere;
}
</style>
