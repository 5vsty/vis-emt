<template>
  <!-- SPIKE: only the controls of ai-controls, no own styles (layout = FlexStack + FlexScrollArea, label = FlexLabel, confirmation = FlexModal). -->
  <FlexStack ref="pageStack" gap="m">
    <!-- The result of a tap is a toast in the corner of the window (teleported to the body), so that it never pushes the tiles down (a second tap would hit another tile). -->
    <FlexToastStack :items="toasts" position="top-end" :close-label="translate('EMT_CLOSE')" @close="onToastClose" />

    <!-- The workstation of the user replaces the location: shown only, the backend attaches it to the error. One line "Workstation: …". -->
    <!-- Designer review 2026-12-07: the location glyph of AMF (icon-location_ico, in the size of the text), the name of the field in bold, then the workstation as plain text; one FlexLabel, the font of the label. -->
    <FlexStack v-if="loadState === 'ready' && workstation !== null" class="emt-report-workstation" direction="row" align="center" gap="s">
      <FlexLabel as="span" :text="workstationLine" block>
        <template #prefix><FlexAppIcon name="location_ico" size="inherit" /></template>
        <strong>{{ translate('EMT_COL_WORKSTATION') }}:</strong> {{ workstationText }}
      </FlexLabel>
    </FlexStack>

    <!-- The location stays in view above the grid area (it does not scroll with the tiles). -->
    <FlexStack v-else-if="loadState === 'ready' && locationEnabled" gap="xs">
      <FlexLabel :for="locationFieldId" :text="translate('EMT_COL_LOCATION')" block />
      <!-- Big field for a finger; not searchable, so that no on-screen keyboard opens. The order of the locations is the one of the backend. -->
      <FlexInput
        :id="locationFieldId"
        ref="locationField"
        type="select"
        size="l"
        inputmode="none"
        :model-value="locationId"
        :options="locationOptions"
        :sort-options="false"
        :searchable="false"
        :label="translate('EMT_COL_LOCATION')"
        :placeholder="translate('EMT_SELECT_PLACEHOLDER')"
        @update:model-value="setLocation"
      />
    </FlexStack>

    <!-- The grid area: the whole rest of the page; it scrolls by itself when there are more tiles than room. -->
    <FlexScrollArea padding="s" :aria-busy="loadState === 'loading'">
      <FlexEmptyState v-if="loadState === 'loading'" variant="loading" :title="translate('EMT_LOADING')" />

      <FlexEmptyState v-else-if="loadState === 'failed'" variant="error" :title="translate('EMT_REPORT_LOAD_FAILED')" :message="translate('EMT_REASON_Unavailable')" :retry-label="translate('EMT_RETRY')" @retry="loadAll" />

      <template v-else>
        <FlexEmptyState v-if="codes.length === 0" variant="empty" :title="translate('EMT_REPORT_NO_CODES_TITLE')" :message="translate(workstationScoped ? 'EMT_REPORT_NO_WORKSTATION_CODES' : 'EMT_REPORT_NO_CODES')" />
        <ErrorCodeGrid v-else :codes="codes" :error-by-code="errorByCode" :fields="fields" :status-labels="statusLabels" :busy-code-id="busyCodeId" :busy-label="$translate('EMT_REPORT_SENDING')" @select="onSelect" />
      </template>
    </FlexScrollArea>

    <!-- One tap on a tile asks once before the error is reported (FlexModal, confirmation configuration; the facts are its body). -->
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
  </FlexStack>
</template>

<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch, type ComponentPublicInstance, type ComputedRef } from 'vue';
import { v4 as uuidv4 } from 'uuid';
import { FlexEmptyState } from '@fsdev/emptystate';
import { FlexInput } from '@fsdev/input';
import { FlexToastStack, type FlexToastStackItem } from '@fsdev/toast';
import { MESSAGE_ID, STORE_KEY } from '@/constants';
import { mapGetters } from '@/stores/storeLib';
import { sendRequest } from '@/utils/requests';
import { formatDateTime, useTranslate } from '@/utils/format';
import { useFitToViewport } from '@/composables/useFitToViewport';
import { openErrorDetail } from '@/utils/errorTable';
import { fillPlaceholders, gridCodes, latestErrorByCode, loadStoredLocation, openErrorsByCode, storeLocation, TILE_STATUSES, tileFields } from '@/utils/errorCodeGrid';
import type { IFuncResponseGetMyErrors, IFuncResponseGetReportFormData, IFuncResponseSubmitError } from '@/messages/backendToFrontend';
import type { ErrorCodeOption, ErrorSummary, LocationOption, ModuleConfig, ReportWorkstation } from '@/types';
import { moduleConfig } from '@fsdev/pluginapi';
import { FlexAppIcon, FlexDetailPropertyRow, FlexScrollArea, FlexStack } from '@fsdev/base';
import { FlexLabel } from '@fsdev/label';
import { FlexModal } from '@fsdev/overlay';
import ErrorCodeGrid from './ErrorCodeGrid.vue';

/** How often the own errors are read again (the tiles show the status of the newest own error per code). */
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
const locations = ref<LocationOption[]>([]);
const locationEnabled = ref(false);
/** The backend narrowed the codes to the workstation of the user (an empty list then gets its own text). */
const workstationScoped = ref(false);
/** The workstation of the user (null = none: the location is chosen as before). */
const workstation = ref<ReportWorkstation | null>(null);
/** "Code · Name" and where it stands, when it is placed. */
const workstationText = computed(() => (workstation.value === null ? '' : [workstation.value.Code, workstation.value.Name, workstation.value.PlaceText].filter((part) => part).join(' · ')));
const locationId = ref('');
/** The whole line as text: the tooltip / accessible text of the line. */
const workstationLine = computed(() => `${translate('EMT_COL_WORKSTATION')}: ${workstationText.value}`);
const locationFieldId = `emt-report-location-${uuidv4()}`;
/** FlexInput exposes `focus()`; for a select it also opens the menu. */
const locationField = ref<{ focus: () => void; blur: () => void } | null>(null);
const myErrors = ref<ErrorSummary[]>([]);
/** The code of the tile that waits for the confirmation. */
const pendingCode = ref<ErrorCodeOption | null>(null);
/** When the tile was tapped: the dialog shows it as the time of the report. */
const pendingAt = ref(0);
const busyCodeId = ref<string | null>(null);
const pageStack = ref<ComponentPublicInstance | null>(null);
/** The root element of the page (FlexStack): it gets the height that is left on the screen when the page is not embedded. */
const pageElement = computed(() => (pageStack.value?.$el instanceof HTMLElement ? pageStack.value.$el : null));
/** The result of the last tap; at most one toast, a new one replaces the old one. */
const toasts = ref<FlexToastStackItem[]>([]);
let toastSequence = 0;

/** A request id is reused for the same code until the backend answered, so that a tap repeated after a lost answer is not a second error. */
const pendingRequestIds = new Map<string, string>();
let refreshTimer: ReturnType<typeof setInterval> | undefined;

const filterLocationId = computed(() => (locationEnabled.value && locationId.value !== '' ? locationId.value : null));
const filterWorkstationId = computed(() => workstation.value?.WorkstationId ?? null);
const openByCode = computed(() => openErrorsByCode(myErrors.value, filterLocationId.value, filterWorkstationId.value));
const errorByCode = computed(() => latestErrorByCode(myErrors.value, filterLocationId.value, filterWorkstationId.value));
/** What a tile shows (module config ReportPage.TileFields). */
const fields = tileFields((Object.values(moduleConfig)[0] as ModuleConfig | undefined)?.ReportPage?.TileFields);
const statusLabels = computed(() => Object.fromEntries(TILE_STATUSES.map((status) => [status, translate('EMT_STATUS_' + status)])));

// The page fills the visible part of the shell container, so that only the grid area scrolls, never the shell.
useFitToViewport(pageElement, () => !props.embedded, [loadState, locationEnabled, workstation]);

/** The locations as options of the select, in the order of the backend. */
const locationOptions = computed(() => locations.value.map((location) => ({ value: location.LocationId, name: location.Path })));

/** Only a location of the list is taken over: a select that is not searchable still hands typed text to the model. */
function setLocation(value: unknown) {
  if (typeof value === 'string' && locations.value.some((location) => location.LocationId === value)) {
    locationId.value = value;
  }
}

function showNotice(kind: 'success' | 'info' | 'error', text: string) {
  toastSequence += 1;
  toasts.value = [{ id: toastSequence, variant: kind, title: text, duration: NOTICE_MS }];
}

function onToastClose(id: string | number) {
  toasts.value = toasts.value.filter((toast) => toast.id !== id);
}

/** @param restoreStoredLocation false = a missing location stays empty (the reporter has to choose it, BR-05), instead of the one of the last visit. */
async function loadFormData(restoreStoredLocation = true): Promise<boolean> {
  const response = await sendRequest<IFuncResponseGetReportFormData>({ ID: MESSAGE_ID.EMT, funcGetReportFormData: '', RequestId: '' });
  if (response.Successful !== true) {
    return false;
  }
  codes.value = gridCodes(response.ErrorCodes ?? []);
  workstationScoped.value = response.WorkstationScoped === true;
  workstation.value = response.Workstation ?? null;
  locations.value = response.Locations ?? [];
  locationEnabled.value = response.LocationEnabled !== false;
  if (locationEnabled.value && !locations.value.some((location) => location.LocationId === locationId.value)) {
    const stored = restoreStoredLocation ? loadStoredLocation() : '';
    locationId.value = locations.value.some((location) => location.LocationId === stored) ? stored : '';
  }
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

/** One tap on a tile: an open error is shown; otherwise the tap asks once (the dialog) and only the confirmation reports the error. */
function onSelect(code: ErrorCodeOption) {
  if (busyCodeId.value !== null) {
    return;
  }

  // the problem is already reported: a tap opens the newest error of it, to look at it again, instead of saying "already reported".
  // This is the reporter's screen: it is always the read only view, also for somebody who may manage errors (they have the error list for that).
  const open = openByCode.value.get(code.ErrorCodeId);
  if (open !== undefined) {
    openErrorDetail(open.ErrorId, true, open.CodeTitle);
    return;
  }

  if (locationEnabled.value && locationId.value === '') {
    showNotice('error', translate('EMT_REPORT_PICK_LOCATION'));
    // Without any location the menu would only show the control's untranslated "No results".
    if (locations.value.length > 0) {
      locationField.value?.focus();
    }
    return;
  }

  pendingAt.value = Date.now();
  pendingCode.value = code;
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
  busyCodeId.value = code.ErrorCodeId;

  const response = await sendRequest<IFuncResponseSubmitError>({
    ID: MESSAGE_ID.EMT,
    funcSubmitError: '',
    ClientRequestId: requestId,
    ...(locationEnabled.value ? { LocationId: locationId.value } : {}),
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

  // The workstation of the user was taken away between the form and the tap (BR-05): the backend now wants a location, so the form is read again and shows the select.
  // The location of an earlier visit is not filled in: the reporter chooses it.
  if (workstation.value !== null && response.Reason === 'ValidationFailed' && response.ValidationErrors?.some((item) => item.Field === 'LocationId')) {
    pendingRequestIds.delete(code.ErrorCodeId);
    locationId.value = '';
    if (!(await loadFormData(false))) {
      showNotice('error', translate('EMT_REPORT_FAILED'));
      return;
    }
    showNotice('error', translate('EMT_REPORT_WORKSTATION_CHANGED'));
    if (locationEnabled.value && locations.value.length > 0) {
      locationField.value?.focus();
    }
    return;
  }

  if (response.Reason === 'ErrorCodeInactive' || response.Reason === 'ErrorCodeNotAssigned') {
    pendingRequestIds.delete(code.ErrorCodeId);
    await loadFormData();
  }
  showNotice('error', response.Reason === undefined || response.Reason === 'Unavailable' ? translate('EMT_REPORT_FAILED') : translate('EMT_REASON_' + response.Reason));
}

watch(getErrorsVersion, () => {
  if (loadState.value === 'ready') {
    void loadMyErrors();
  }
});

watch(locationId, (value) => {
  if (value !== '') {
    storeLocation(value);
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

// The shell keeps the page alive when another screen opens, but the dialog, the toast and an open location menu sit in the body and would stay: close them.
onDeactivated(() => {
  pendingCode.value = null;
  toasts.value = [];
  locationField.value?.blur();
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
 * The workstation line starts where the first tile starts: the tiles sit in a FlexScrollArea with padding "s" (8px).
 * Above it as much room as below it down to the first tile: the gap "m" of the page stack (12px) + that padding (8px).
 */
.emt-report-workstation {
  padding: 20px 8px 0;
}
</style>
