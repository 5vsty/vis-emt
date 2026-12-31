<template>
  <!-- SPIKE: only the controls of ai-controls (layout = FlexStack, label = FlexLabel, dialogs = FlexModal); the own CSS below only fixes the sizes. -->
  <!-- Gap "s" (8px) between the header line and the grid (feedback 16.12, 1.1: less room for the header, more for the tiles). -->
  <FlexStack ref="pageStack" class="emt-report" gap="s">
    <!-- The result of a tap is a toast in the corner of the window (teleported to the body), so that it never pushes the tiles down (a second tap would hit another tile). -->
    <FlexToastStack :items="toasts" position="top-end" :close-label="translate('EMT_CLOSE')" @close="onToastClose" />

    <!--
      Header row of the page (design 2026-12-17): on the left the heading "Report error", on the right how many errors this workstation has reported and
      "Acknowledge all" (feedback 16.12, 1.3). The name of the workstation (FR-A5; the name only) is in the header of the shell (simple layout, see syncShellTitle);
      only when the shell cannot show it does it stay here, after the heading. The row is always there (also while loading) with a fixed height, so the tiles
      stay where they are in every case.
    -->
    <FlexStack class="emt-report__header" direction="row" align="center" justify="between" gap="m">
      <div class="emt-report__heading-group">
        <h2 class="emt-report__heading">{{ translate('EMT_REPORT_HEADING') }}</h2>
        <FlexLabel v-if="!shellShowsTitle && loadState === 'ready' && workstation !== null" class="emt-report__workstation" as="span" :text="workstationText" block truncate>
          <template #prefix><FlexAppIcon name="location_ico" size="inherit" /></template>
          {{ workstationText }}
        </FlexLabel>
      </div>
      <div class="emt-report__actions">
        <!-- Shown once the errors are read; the count is the number of tiles that show a state (the errors of this workstation that are still open). -->
        <span v-if="loadState === 'ready'" class="emt-report__count" aria-live="polite">{{ reportedCountText }}</span>
        <!-- The user guide as PDF (FEATURE-2026-009, FR-03): only when the file is there; also when the errors could not be loaded. Here only when the header of the shell has no help button. -->
        <FlexButton v-if="userGuideUrl !== null && !shellShowsHelp" type="Secondary" size="M" :icon="false" :text="translate('EMT_USER_GUIDE')" :handle-click="openUserGuide" />
        <!-- Size M (32px) without icon, as in the design (FlexButton draws a default icon unless icon is false); Primary = --primary-brand (designer trial 2026-12-17). -->
        <FlexButton
          v-if="loadState === 'ready'"
          class="emt-report__ack-all"
          type="Primary"
          size="M"
          :icon="false"
          :text="translate('EMT_ACK_ALL')"
          :state="closableCount === 0 || ackBusy || busyCodeId !== null ? 'Disabled' : 'Default'"
          :handle-click="openAcknowledgeAll"
        />
      </div>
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
          <ErrorCodeGrid
            :codes="codes"
            :error-by-code="errorByCode"
            :unread-by-error="unreadByError"
            :state-labels="stateLabels"
            :busy-code-id="busyCodeId"
            :busy-label="busyAction === 'report' ? $translate('EMT_REPORT_SENDING') : ''"
            @select="onSelect"
          />
        </template>
      </template>
    </FlexStack>

    <!-- All conversations about the own errors, with the number of unread messages (only when the chat is on); it floats over the grid, so the tiles keep their room. -->
    <ErrorChatFloatButton v-if="loadState === 'ready'" />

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

    <!-- A tap on a Reported tile shows what is known about the error (feedback 2026-12-16) and asks once before the report is cancelled (the reason is not asked for). -->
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
      <ReportedErrorFacts v-if="cancelTarget !== null" :error="cancelTarget" :state-label="stateLabelOf(cancelTarget)" />
    </FlexModal>

    <!--
      "Acknowledge all" asks once (feedback 16.12, 1.3; design 2026-12-17): one sentence, then the workstation (code · name) and how many reported errors are
      closed, as property rows like the report confirmation. Errors with a ticket stay open (EMT never closes a ticket, the technician finishes it): only then
      the callout says how many.
    -->
    <FlexModal
      as-confirm
      confirm-variant="primary"
      :open="ackOpen"
      :title="translate('EMT_ACK_ALL_TITLE')"
      :message="translate('EMT_ACK_ALL_MESSAGE')"
      :confirm-label="translate('EMT_ACK_ALL')"
      :cancel-label="translate('EMT_CANCEL')"
      @confirm="confirmAcknowledgeAll"
      @close="ackOpen = false"
    >
      <FlexStack gap="s">
        <FlexDetailPropertyRow v-if="workstation !== null" :label="translate('EMT_COL_WORKSTATION')" :value="workstationCodeName" />
        <FlexDetailPropertyRow :label="translate('EMT_ACK_ALL_REPORTED')" :value="String(closableCount)" />
        <FlexCallout v-if="keptCount > 0" tone="info" icon="icon-info">{{ countText('EMT_ACK_ALL_KEPT', 'kept', keptCount) }}</FlexCallout>
      </FlexStack>
    </FlexModal>

    <!-- A tap on a tile whose error has a ticket only informs (ticket, waiting time, remarks of the handling side): it cannot be cancelled any more. One button, Close (an empty cancel label hides Cancel). -->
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
      <ReportedErrorFacts v-if="infoTarget !== null" :error="infoTarget" :state-label="stateLabelOf(infoTarget)" />
    </FlexModal>
  </FlexStack>
</template>

<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch, type ComponentPublicInstance, type ComputedRef } from 'vue';
import { v4 as uuidv4 } from 'uuid';
import { store } from '@fsdev/pluginapi';
import { FlexEmptyState } from '@fsdev/emptystate';
import { FlexCallout } from '@fsdev/callout';
import { FlexToastStack, type FlexToastStackItem } from '@fsdev/toast';
import { APP_NAME, MESSAGE_ID, STORE_KEY } from '@/constants';
import { mapGetters } from '@/stores/storeLib';
import { sendRequest } from '@/utils/requests';
import { formatDateTime, useTranslate } from '@/utils/format';
import { useFitToViewport } from '@/composables/useFitToViewport';
import { useUserGuide } from '@/composables/useUserGuide';
import { fillPlaceholders, gridCodes, isReportedAt, latestErrorByCode, TILE_STATE_LABEL_KEY, tileState, type TileState } from '@/utils/errorCodeGrid';
import type { IFuncResponseAcknowledgeAllErrors, IFuncResponseChangeError, IFuncResponseGetMyErrors, IFuncResponseGetReportFormData, IFuncResponseSubmitError } from '@/messages/backendToFrontend';
import type { ErrorCodeOption, ErrorSummary, ReportWorkstation } from '@/types';
import { FlexAppIcon, FlexDetailPropertyRow, FlexStack } from '@fsdev/base';
import { FlexLabel } from '@fsdev/label';
import { FlexModal } from '@fsdev/overlay';
import { FlexButton } from '@fsdev/button';
import ErrorChatFloatButton from '@/chat/integration/ErrorChatFloatButton.vue';
import { useUnreadByError } from '@/chat/integration/errorChat';
import ErrorCodeGrid from './ErrorCodeGrid.vue';
import ReportedErrorFacts from './ReportedErrorFacts.vue';

/** How often the own errors are read again (the tiles show the state of the newest own error per code). */
const REFRESH_INTERVAL_MS = 5000;
/** How long a result text stays on the screen. */
const NOTICE_MS = 8000;

/** `embedded`: shown in the report window next to another screen (the page fills the shell only when it is not embedded). */
const props = withDefaults(defineProps<{ embedded?: boolean }>(), { embedded: false });

const translate = useTranslate();

const { userGuideUrl, openUserGuide } = useUserGuide();
const unreadByError = useUnreadByError();

/** Counts the pushes of the backend about changed errors; the tiles are read again at once when it changes. */
const { getErrorsVersion } = mapGetters<{ getErrorsVersion: ComputedRef<number> }>(STORE_KEY);

type LoadState = 'loading' | 'ready' | 'failed';

const loadState = ref<LoadState>('loading');
const codes = ref<ErrorCodeOption[]>([]);
/** The backend narrowed the codes to the workstation of the user (an empty list then gets its own text). */
const workstationScoped = ref(false);
/** The workstation of the user (null = none). */
const workstation = ref<ReportWorkstation | null>(null);
/** The name of the workstation only (no code, no place): the title in the header of the shell and the fallback line of the page. */
const workstationText = computed(() => workstation.value?.Name ?? '');
/** "Code · Name" of the workstation, for the confirmation of "Acknowledge all" (design 2026-12-17). */
const workstationCodeName = computed(() => (workstation.value === null ? '' : [workstation.value.Code, workstation.value.Name].filter((part) => part).join(' · ')));

/** False while the shell keeps the page alive behind another screen: the header must not name the workstation above that screen. */
const pageActive = ref(true);

/** The shell (WebApplication) has the title API of its simple-layout header (an older shell has not: then nothing is committed and the line of the page stays). */
function shellHasTitleApi(): boolean {
  return store.hasModule('layout') && 'layout/simpleLayoutTitle' in store.getters && 'layout/isSimpleHeaderShown' in store.getters;
}

/**
 * The name is in the header of the shell only while that header is really on screen (isSimpleHeaderShown): the simple layout is not drawn on small
 * screens (≤ 740px, the mobile header has no title), and there the line of the page must stay. The getter is reactive, so a resize across 740px follows.
 */
const shellShowsTitle = computed(() => shellHasTitleApi() && store.getters['layout/isSimpleHeaderShown'] === true);

/** Sets the workstation name as the title of the header of the shell, and clears it (title '') when there is no workstation, the load is not ready, the page is hidden or the header does not show it. */
function syncShellTitle() {
  if (!shellHasTitleApi()) {
    return;
  }
  const title = shellShowsTitle.value && pageActive.value && loadState.value === 'ready' ? workstationText.value : '';
  store.commit('layout/setSimpleLayoutTitle', { id: APP_NAME, title, icon: title === '' ? '' : 'icon-map' });
}

/** The user guide is the help button in the header of the shell (design 2026-12-24); an older shell without that button, or a small screen: the button of the page stays. */
const shellShowsHelp = computed(() => shellShowsTitle.value && 'layout/simpleLayoutHelp' in store.getters);

function syncShellHelp() {
  if (shellShowsHelp.value) {
    store.commit('layout/setSimpleLayoutHelp', { id: APP_NAME, url: pageActive.value ? (userGuideUrl.value ?? '') : '', label: translate('EMT_USER_GUIDE') });
  }
}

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

/** "Acknowledge all": the dialog is open / the request is on its way. */
const ackOpen = ref(false);
/** The workstation the dialog was opened for: what the user confirms, also when a refresh changes the workstation of the page meanwhile. */
let ackWorkstationId = '';
const ackBusy = ref(false);

/** The workstation filter of 006: an error of another workstation does not colour a tile here. */
const filterWorkstationId = computed(() => workstation.value?.WorkstationId ?? null);
const errorByCode = computed(() => latestErrorByCode(myErrors.value, filterWorkstationId.value));
/** The tiles that show a state (Reported, ticket created, in progress): the open errors of this workstation, as counted in the header row. */
/**
 * The errors that are really on a tile: of this workstation (errorByCode) AND with a code that is in the grid. An error of a code that is not in the grid (junk data,
 * a code taken away from the workstation) shows nowhere, so it is not counted: the header, the button state and the "Acknowledge all" dialog count only these.
 */
const gridCodeIds = computed(() => new Set(codes.value.map((code) => code.ErrorCodeId)));
const tileErrors = computed(() => [...errorByCode.value.values()].filter((error) => gridCodeIds.value.has(error.ErrorCodeId) && tileState(error) !== 'Normal'));
const reportedCount = computed(() => tileErrors.value.length);
/**
 * What "Acknowledge all" would do: only the errors reported at this workstation (the rule of the backend; an error without a workstation colours a tile but is not
 * closed), a plain report is closed, an error with a ticket (TICKET_CREATED, IN_PROGRESS) stays.
 */
const ackErrors = computed(() => myErrors.value.filter((error) => gridCodeIds.value.has(error.ErrorCodeId) && isReportedAt(error, filterWorkstationId.value)));
const closableCount = computed(() => ackErrors.value.filter((error) => error.ButtonState === 'REPORTED').length);
const keptCount = computed(() => ackErrors.value.filter((error) => error.ButtonState === 'TICKET_CREATED' || error.ButtonState === 'IN_PROGRESS').length);
/** A text with a number: the key with _ONE for exactly one, else the key itself with its placeholder filled. */
function countText(key: string, placeholder: string, count: number): string {
  return count === 1 ? translate(`${key}_ONE`) : fillPlaceholders(translate(key), { [placeholder]: String(count) });
}
const reportedCountText = computed(() => countText('EMT_REPORTED_COUNT', 'count', reportedCount.value));
const hasRegularCodes = computed(() => codes.value.some((code) => !code.IsOther));
const stateLabels = computed<Record<Exclude<TileState, 'Normal'>, string>>(() => ({
  Reported: translate(TILE_STATE_LABEL_KEY.Reported),
  TicketCreated: translate(TILE_STATE_LABEL_KEY.TicketCreated),
  InProgress: translate(TILE_STATE_LABEL_KEY.InProgress),
}));
/** The translated state of the tile of an error (empty when it is not on a tile). */
function stateLabelOf(error: ErrorSummary): string {
  const state = tileState(error);
  return state === 'Normal' ? '' : stateLabels.value[state];
}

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
  showNotice('error', response.Reason === undefined || response.Reason === 'Unavailable' ? translate('EMT_CANCEL_REPORT_FAILED') : translate('EMT_REASON_' + response.Reason));
}

function openAcknowledgeAll() {
  if (closableCount.value > 0 && !ackBusy.value && busyCodeId.value === null) {
    ackWorkstationId = filterWorkstationId.value ?? '';
    ackOpen.value = true;
  }
}

/** The dialog was confirmed: the backend closes the errors the user reported at this workstation and that have no ticket, and counts what it closed and what it kept. */
async function confirmAcknowledgeAll() {
  ackOpen.value = false;
  if (ackBusy.value) {
    return;
  }

  ackBusy.value = true;
  const response = await sendRequest<IFuncResponseAcknowledgeAllErrors>({ ID: MESSAGE_ID.EMT, funcAcknowledgeAllErrors: '', WorkstationId: ackWorkstationId });
  ackBusy.value = false;

  // The user was moved to another workstation while the dialog was open: nothing was closed, the page shows the new workstation.
  if (response.Reason === 'Conflict') {
    await Promise.all([loadFormData(), loadMyErrors()]);
    showNotice('error', translate('EMT_ACK_ALL_WORKSTATION_CHANGED'));
    return;
  }

  await loadMyErrors();
  if (response.Successful !== true) {
    showNotice('error', response.Reason === undefined || response.Reason === 'Unavailable' ? translate('EMT_ACK_ALL_FAILED') : translate('EMT_REASON_' + response.Reason));
    return;
  }

  const closed = countText('EMT_ACK_ALL_DONE', 'closed', response.Closed ?? 0);
  const kept = response.KeptWithTicket ?? 0;
  showNotice('success', kept > 0 ? `${closed} ${countText('EMT_ACK_ALL_KEPT_DONE', 'kept', kept)}` : closed);
}

watch([shellShowsTitle, pageActive, loadState, workstationText], syncShellTitle, { immediate: true });
watch([shellShowsHelp, pageActive, userGuideUrl, () => translate('EMT_USER_GUIDE')], syncShellHelp, { immediate: true });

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
  pageActive.value = true;
  if (loadState.value === 'ready') {
    void Promise.all([loadFormData(), loadMyErrors()]);
  }
});

// The shell keeps the page alive when another screen opens, but the dialogs and the toast sit in the body and would stay: close them.
onDeactivated(() => {
  pageActive.value = false;
  pendingCode.value = null;
  cancelTarget.value = null;
  infoTarget.value = null;
  ackOpen.value = false;
  toasts.value = [];
});

onBeforeUnmount(() => {
  if (shellHasTitleApi()) {
    store.commit('layout/setSimpleLayoutTitle', { id: APP_NAME, title: '' });
  }
  if ('layout/simpleLayoutHelp' in store.getters) {
    store.commit('layout/setSimpleLayoutHelp', { id: APP_NAME, url: '' });
  }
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
  /* the chat button floats in the corner of the page */
  position: relative;
  min-height: 0;
  overflow: hidden;
}

/*
 * The header row (design 2026-12-17): heading left, count + "Acknowledge all" (32px) right; always 32px high, also while loading. It starts where the first
 * tile starts (16px from the sides, as the grid) and 16px from the top; header + gap "s" (8px) + the 8px on top of the grid = 16px down to the tiles.
 */
.emt-report__header {
  box-sizing: border-box;
  min-height: 32px;
  padding: 16px 16px 0;
  min-width: 0;
  white-space: nowrap;
}

.emt-report__heading-group {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.emt-report__heading {
  flex: 0 0 auto;
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  line-height: 32px;
  color: var(--text-body, #343437);
}

/* Only when the shell cannot show the name: it gives way before the actions do; FlexLabel truncate cuts it with "…" and shows the whole text as tooltip. */
.emt-report__workstation {
  min-width: 0;
}

/* No overflow:hidden here: it would clip the focus ring of the button. */
.emt-report__actions {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 12px;
  margin-left: auto;
}

/* The mobile layout of the shell: heading, count and both buttons do not fit in one line, the actions go under the heading; the grid takes what is left. */
@media (max-width: 740px) {
  .emt-report__header {
    flex-wrap: wrap;
  }

  .emt-report__actions {
    flex: 1 1 100%;
    flex-wrap: wrap;
    justify-content: flex-end;
  }
}

/* Quiet supporting text (#5c5c5c on #fff = 6.7:1). */
.emt-report__count {
  color: var(--gray-5c5c5c, #5c5c5c);
}

.emt-report__hint {
  margin: 8px 16px 0;
}
</style>
