<template>
  <!-- SPIKE: only the controls of ai-controls (layout = FlexStack, label = FlexLabel, dialogs = FlexModal); the own CSS below only fixes the sizes. -->
  <FlexStack ref="pageStack" class="emt-report" gap="m">
    <!-- The result of a tap is a toast in the corner of the window (teleported to the body), so that it never pushes the tiles down (a second tap would hit another tile). -->
    <FlexToastStack :items="toasts" position="top-end" :close-label="translate('EMT_CLOSE')" @close="onToastClose" />

    <!--
      One line "Workstation: code · name · where it stands" (FR-A5). The line is always there (also while loading and without a workstation), so the height
      of the header never changes and the tiles stay where they are. The workstation of the user is shown only, the backend attaches it to the error.
    -->
    <FlexStack class="emt-report__header" direction="row" align="center" gap="s">
      <FlexLabel v-if="loadState === 'ready' && workstation !== null" as="span" :text="workstationLine" block>
        <template #prefix><FlexAppIcon name="location_ico" size="inherit" /></template>
        <strong>{{ translate('EMT_COL_WORKSTATION') }}:</strong> {{ workstationText }}
      </FlexLabel>
    </FlexStack>

    <!-- The grid area: the whole rest of the page. It is fixed and never scrolls (see ErrorCodeGrid). -->
    <FlexStack fill gap="none" :aria-busy="loadState === 'loading'">
      <FlexEmptyState v-if="loadState === 'loading'" variant="loading" :title="translate('EMT_LOADING')" />

      <FlexEmptyState v-else-if="loadState === 'failed'" variant="error" :title="translate('EMT_REPORT_LOAD_FAILED')" :message="translate('EMT_REASON_Unavailable')" :retry-label="translate('EMT_RETRY')" @retry="loadAll" />

      <template v-else>
        <FlexEmptyState v-if="codes.length === 0" variant="empty" :title="translate('EMT_REPORT_NO_CODES_TITLE')" :message="translate(workstationScoped ? 'EMT_REPORT_NO_WORKSTATION_CODES' : 'EMT_REPORT_NO_CODES')" />
        <template v-else>
          <!-- A workstation without codes: only "Other" is left, this line tells why (FR-A8). -->
          <FlexCallout v-if="!hasRegularCodes" class="emt-report__hint" tone="info" icon="icon-info">{{ translate(workstationScoped ? 'EMT_REPORT_NO_WORKSTATION_CODES' : 'EMT_REPORT_NO_CODES') }}</FlexCallout>
          <ErrorCodeGrid :codes="codes" :error-by-code="errorByCode" :state-labels="stateLabels" :busy-code-id="busyCodeId" :busy-label="busyAction === 'report' ? $translate('EMT_REPORT_SENDING') : ''" @select="onSelect" />
        </template>
      </template>
    </FlexStack>

    <!-- A tap on a Normal tile asks once before the error is reported (FlexModal, confirmation configuration; the facts are its body). -->
    <FlexModal
      as-confirm
      confirm-variant="primary"
      :open="pendingCode !== null"
      :title="translate('EMT_REPORT_CONFIRM')"
      :confirm-label="translate('EMT_CONFIRM')"
      :cancel-label="translate('EMT_CANCEL')"
      @confirm="confirmReport"
      @close="pendingCode = null"
    >
      <FlexStack gap="s">
        <FlexDetailPropertyRow :label="translate('EMT_REPORT_CONFIRM_ERROR')" :value="pendingCode?.Title ?? ''" />
        <FlexDetailPropertyRow :label="translate('EMT_REPORT_CONFIRM_TIME')" :value="formatDateTime(pendingAt)" />
      </FlexStack>
    </FlexModal>

    <!-- A tap on a Reported tile asks once before the report is cancelled (the reason is not asked for). -->
    <FlexModal
      as-confirm
      confirm-variant="error"
      :open="cancelTarget !== null"
      :title="translate('EMT_CANCEL_REPORT_TITLE')"
      :message="translate('EMT_CANCEL_REPORT_MESSAGE')"
      :confirm-label="translate('EMT_ACTION_Cancel')"
      :cancel-label="translate('EMT_CLOSE')"
      @confirm="confirmCancel"
      @close="cancelTarget = null"
    >
      <FlexStack gap="s">
        <FlexDetailPropertyRow :label="translate('EMT_REPORT_CONFIRM_ERROR')" :value="cancelTarget?.CodeTitle ?? ''" />
        <FlexDetailPropertyRow :label="translate('EMT_REPORT_CONFIRM_TIME')" :value="formatDateTime(cancelTarget?.ReportedAt ?? 0)" />
      </FlexStack>
    </FlexModal>

    <!-- A tap on a tile whose error has a ticket only informs: it cannot be cancelled any more. One button, Close (an empty cancel label hides Cancel). -->
    <FlexModal
      as-confirm
      confirm-variant="primary"
      :open="infoTarget !== null"
      :title="translate('EMT_TICKET_INFO_TITLE')"
      :message="translate('EMT_TICKET_INFO_MESSAGE')"
      :confirm-label="translate('EMT_CLOSE')"
      cancel-label=""
      @confirm="infoTarget = null"
      @close="infoTarget = null"
    >
      <FlexStack gap="s">
        <FlexDetailPropertyRow :label="translate('EMT_REPORT_CONFIRM_ERROR')" :value="infoTarget?.CodeTitle ?? ''" />
        <FlexDetailPropertyRow :label="translate('EMT_COL_STATUS')" :value="infoStateLabel" />
        <FlexDetailPropertyRow v-if="infoTarget?.TicketNumber" :label="translate('EMT_COL_TICKET')" :value="infoTarget.TicketNumber" />
        <FlexDetailPropertyRow :label="translate('EMT_REPORT_CONFIRM_TIME')" :value="formatDateTime(infoTarget?.ReportedAt ?? 0)" />
      </FlexStack>
    </FlexModal>
  </FlexStack>
</template>

<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch, type ComponentPublicInstance, type ComputedRef } from 'vue';
import { v4 as uuidv4 } from 'uuid';
import { FlexEmptyState } from '@fsdev/emptystate';
import { FlexCallout } from '@fsdev/callout';
import { FlexToastStack, type FlexToastStackItem } from '@fsdev/toast';
import { MESSAGE_ID, STORE_KEY } from '@/constants';
import { mapGetters } from '@/stores/storeLib';
import { sendRequest } from '@/utils/requests';
import { formatDateTime, useTranslate } from '@/utils/format';
import { useFitToViewport } from '@/composables/useFitToViewport';
import { fillPlaceholders, gridCodes, latestErrorByCode, tileState, type TileState } from '@/utils/errorCodeGrid';
import type { IFuncResponseChangeError, IFuncResponseGetMyErrors, IFuncResponseGetReportFormData, IFuncResponseSubmitError } from '@/messages/backendToFrontend';
import type { ErrorCodeOption, ErrorSummary, ReportWorkstation } from '@/types';
import { FlexAppIcon, FlexDetailPropertyRow, FlexStack } from '@fsdev/base';
import { FlexLabel } from '@fsdev/label';
import { FlexModal } from '@fsdev/overlay';
import ErrorCodeGrid from './ErrorCodeGrid.vue';

/** How often the own errors are read again (the tiles show the state of the newest own error per code). */
const REFRESH_INTERVAL_MS = 5000;
/** How long a result text stays on the screen. */
const NOTICE_MS = 8000;

/** `embedded`: shown in the report window next to another screen (the page fills the shell only when it is not embedded). */
const props = withDefaults(defineProps<{ embedded?: boolean }>(), { embedded: false });

const translate = useTranslate();

/** Counts the pushes of the backend about changed errors; the tiles are read again at once when it changes. */
const { getErrorsVersion } = mapGetters<{ getErrorsVersion: ComputedRef<number> }>(STORE_KEY);

type LoadState = 'loading' | 'ready' | 'failed';

const loadState = ref<LoadState>('loading');
const codes = ref<ErrorCodeOption[]>([]);
/** The backend narrowed the codes to the workstation of the user (an empty list then gets its own text). */
const workstationScoped = ref(false);
/** The workstation of the user (null = none). */
const workstation = ref<ReportWorkstation | null>(null);
/** "Code · Name" and where it stands, when it is placed. */
const workstationText = computed(() => (workstation.value === null ? '' : [workstation.value.Code, workstation.value.Name, workstation.value.PlaceText].filter((part) => part).join(' · ')));
/** The whole line as text: the tooltip / accessible text of the line. */
const workstationLine = computed(() => `${translate('EMT_COL_WORKSTATION')}: ${workstationText.value}`);
const myErrors = ref<ErrorSummary[]>([]);
/** The code of the tile that waits for the confirmation of the report. */
const pendingCode = ref<ErrorCodeOption | null>(null);
/** The error of a Reported tile that waits for the confirmation of the cancel. */
const cancelTarget = ref<ErrorSummary | null>(null);
/** The error of a tile with a ticket: the information dialog (no cancel). */
const infoTarget = ref<ErrorSummary | null>(null);
/** When the tile was tapped: the dialog shows it as the time of the report. */
const pendingAt = ref(0);
const busyCodeId = ref<string | null>(null);
/** What the busy tile is doing: only a report shows "Sending …" on the tile, a cancel just dims it (neutral busy state). */
const busyAction = ref<'report' | 'cancel'>('report');
const pageStack = ref<ComponentPublicInstance | null>(null);
/** The root element of the page (FlexStack): it gets the height that is left on the screen when the page is not embedded. */
const pageElement = computed(() => (pageStack.value?.$el instanceof HTMLElement ? pageStack.value.$el : null));
/** The result of the last tap; at most one toast, a new one replaces the old one. */
const toasts = ref<FlexToastStackItem[]>([]);
let toastSequence = 0;

/** A request id is reused for the same code until the backend answered, so that a tap repeated after a lost answer is not a second error. */
const pendingRequestIds = new Map<string, string>();
let refreshTimer: ReturnType<typeof setInterval> | undefined;

/** The workstation filter of 006: an error of another workstation does not colour a tile here. */
const filterWorkstationId = computed(() => workstation.value?.WorkstationId ?? null);
const errorByCode = computed(() => latestErrorByCode(myErrors.value, filterWorkstationId.value));
const hasRegularCodes = computed(() => codes.value.some((code) => !code.IsOther));
const stateLabels = computed<Record<Exclude<TileState, 'Normal'>, string>>(() => ({
  Reported: translate('EMT_BTN_REPORTED'),
  TicketCreated: translate('EMT_BTN_TICKET_CREATED'),
  InProgress: translate('EMT_BTN_IN_PROGRESS'),
}));
const infoStateLabel = computed(() => {
  const state = tileState(infoTarget.value ?? undefined);
  return state === 'Normal' ? '' : stateLabels.value[state];
});

// The page fills the visible part of the shell container, so that nothing scrolls, neither the page nor the shell; the grid shares that height.
useFitToViewport(pageElement, () => !props.embedded, [loadState, workstation]);

function showNotice(kind: 'success' | 'info' | 'error', text: string) {
  toastSequence += 1;
  toasts.value = [{ id: toastSequence, variant: kind, title: text, duration: NOTICE_MS }];
}

function onToastClose(id: string | number) {
  toasts.value = toasts.value.filter((toast) => toast.id !== id);
}

async function loadFormData(): Promise<boolean> {
  const response = await sendRequest<IFuncResponseGetReportFormData>({ ID: MESSAGE_ID.EMT, funcGetReportFormData: '', RequestId: '' });
  if (response.Successful !== true) {
    return false;
  }
  codes.value = gridCodes(response.ErrorCodes ?? []);
  workstationScoped.value = response.WorkstationScoped === true;
  workstation.value = response.Workstation ?? null;
  return true;
}

/**
 * The backend decides the workstation when an error is reported, so the page reads it again (FR-02, FR-07): after every report, when the page is shown
 * again and every FORM_REFRESH_TICKS quiet refresh. Otherwise a tablet open all shift would keep showing (and filtering the tiles by) the workstation
 * of the start, and a tap could report the same problem again.
 */
const FORM_REFRESH_TICKS = 6;
let refreshTicks = 0;

/** Reads the own errors (to highlight the tiles). */
async function loadMyErrors(): Promise<boolean> {
  const response = await sendRequest<IFuncResponseGetMyErrors>({ ID: MESSAGE_ID.EMT, funcGetMyErrors: '', RequestId: '' });
  if (response.Successful !== true) {
    return false;
  }
  myErrors.value = response.Errors ?? [];
  return true;
}

async function loadAll() {
  loadState.value = 'loading';
  const [formOk, errorsOk] = await Promise.all([loadFormData(), loadMyErrors()]);
  loadState.value = formOk && errorsOk ? 'ready' : 'failed';
}

async function refreshQuietly() {
  if (loadState.value === 'ready' && busyCodeId.value === null && document.visibilityState !== 'hidden') {
    refreshTicks = (refreshTicks + 1) % FORM_REFRESH_TICKS;
    await (refreshTicks === 0 ? Promise.all([loadFormData(), loadMyErrors()]) : loadMyErrors());
  }
}

/** One tap on a tile: what happens depends on its state only (design 4.1). The right sheet with the error detail is not opened from here (FR-A1). */
function onSelect(code: ErrorCodeOption) {
  if (busyCodeId.value !== null) {
    return;
  }

  const error = errorByCode.value.get(code.ErrorCodeId);
  switch (tileState(error)) {
    case 'Reported':
      cancelTarget.value = error ?? null;
      break;
    case 'TicketCreated':
    case 'InProgress':
      infoTarget.value = error ?? null;
      break;
    default:
      // Normal: the tap asks once (the dialog) and only the confirmation reports the error ("Other" too, without a description).
      pendingAt.value = Date.now();
      pendingCode.value = code;
  }
}

/** The dialog was confirmed: report the error of the tile, no description. */
async function confirmReport() {
  const code = pendingCode.value;
  pendingCode.value = null;
  if (code === null || busyCodeId.value !== null) {
    return;
  }

  const requestId = pendingRequestIds.get(code.ErrorCodeId) ?? uuidv4();
  pendingRequestIds.set(code.ErrorCodeId, requestId);
  busyAction.value = 'report';
  busyCodeId.value = code.ErrorCodeId;

  const response = await sendRequest<IFuncResponseSubmitError>({
    ID: MESSAGE_ID.EMT,
    funcSubmitError: '',
    ClientRequestId: requestId,
    ErrorCodeId: code.ErrorCodeId,
  });
  busyCodeId.value = null;

  if (response.Successful === true) {
    pendingRequestIds.delete(code.ErrorCodeId);
    const key = response.Duplicate === true ? 'EMT_REPORT_ALREADY' : 'EMT_REPORT_SENT';
    showNotice('success', fillPlaceholders(translate(key), { ErrorNumber: response.ErrorNumber ?? '' }));
    await Promise.all([loadFormData(), loadMyErrors()]);
    return;
  }

  if (response.Reason === 'ErrorCodeInactive' || response.Reason === 'ErrorCodeNotAssigned') {
    pendingRequestIds.delete(code.ErrorCodeId);
    await loadFormData();
  }
  showNotice('error', response.Reason === undefined || response.Reason === 'Unavailable' ? translate('EMT_REPORT_FAILED') : translate('EMT_REASON_' + response.Reason));
}

/** The cancel dialog was confirmed: the reporter takes the report back (no reason). An error that got a ticket meanwhile only informs. */
async function confirmCancel() {
  const target = cancelTarget.value;
  cancelTarget.value = null;
  if (target === null || busyCodeId.value !== null) {
    return;
  }

  busyAction.value = 'cancel';
  busyCodeId.value = target.ErrorCodeId;
  const response = await sendRequest<IFuncResponseChangeError>({ ID: MESSAGE_ID.EMT, funcCancelError: '', ErrorId: target.ErrorId, ExpectedVersion: target.Version, Text: '' });
  busyCodeId.value = null;

  if (response.Successful === true) {
    showNotice('success', translate('EMT_REPORT_CANCELLED'));
    await loadMyErrors();
    return;
  }

  // The ticket was created while the dialog was open: the tile shows it now and the information dialog explains why the report stays.
  if (response.Reason === 'HasTicket') {
    await loadMyErrors();
    infoTarget.value = errorByCode.value.get(target.ErrorCodeId) ?? target;
    return;
  }
  // The error changed meanwhile: when it is no longer a plain report (a ticket was created, the work started) the tile shows that and the information dialog
  // explains why it cannot be cancelled; when it is still a plain report, only the toast below tells about the conflict.
  if (response.Reason === 'Conflict') {
    await loadMyErrors();
    const current = response.Error ?? errorByCode.value.get(target.ErrorCodeId);
    if (current !== undefined && (current.ButtonState === 'TICKET_CREATED' || current.ButtonState === 'IN_PROGRESS')) {
      infoTarget.value = current;
      return;
    }
  } else if (response.Reason === 'InvalidTransition' || response.Reason === 'FinalState') {
    await loadMyErrors();
  }
  showNotice('error', response.Reason === undefined || response.Reason === 'Unavailable' ? translate('EMT_REPORT_FAILED') : translate('EMT_REASON_' + response.Reason));
}

watch(getErrorsVersion, () => {
  if (loadState.value === 'ready') {
    void loadMyErrors();
  }
});

onMounted(() => {
  void loadAll();
  refreshTimer = setInterval(() => void refreshQuietly(), REFRESH_INTERVAL_MS);
  document.addEventListener('visibilitychange', onVisibilityChange);
});

// Shown again after another screen: the workstation may have changed meanwhile.
onActivated(() => {
  if (loadState.value === 'ready') {
    void Promise.all([loadFormData(), loadMyErrors()]);
  }
});

// The shell keeps the page alive when another screen opens, but the dialogs and the toast sit in the body and would stay: close them.
onDeactivated(() => {
  pendingCode.value = null;
  cancelTarget.value = null;
  infoTarget.value = null;
  toasts.value = [];
});

onBeforeUnmount(() => {
  clearInterval(refreshTimer);
  document.removeEventListener('visibilitychange', onVisibilityChange);
});

function onVisibilityChange() {
  if (document.visibilityState === 'visible') {
    void refreshQuietly();
  }
}
</script>

<style scoped>
/*
 * The page is a column of exactly the screen height (useFitToViewport sets it): the header line and the grid area; the grid area takes the rest
 * (FlexStack fill) and nothing scrolls, so no height may depend on the state of a tile, a dialog or a toast.
 */
.emt-report {
  min-height: 0;
  overflow: hidden;
}

/*
 * One line, always the same height: the line starts where the first tile starts (the grid has padding 8px) and is clipped (no wrapping) when it is too long.
 * Above it as much room as below it down to the first tile: the gap "m" of the page stack (12px) + that padding (8px).
 */
.emt-report__header {
  box-sizing: border-box;
  min-height: 2.5rem;
  padding: 20px 8px 0;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
}

.emt-report__hint {
  margin: 0 8px;
}
</style>
