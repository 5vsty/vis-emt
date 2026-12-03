<template>
  <div ref="pageElement" class="emt-page" :class="{ 'emt-page--fit': !embedded }">
    <!-- Always rendered so that a screen reader announces the text when it changes. -->
    <!-- The result of a tap floats above the tiles (absolute inside the page), so that the tiles do not move down when it appears (a second tap would hit another tile). -->
    <div class="emt-notice-wrap">
      <div class="emt-notice" :class="notice ? `emt-notice--${notice.kind}` : ''" role="status" aria-live="polite">{{ notice?.text ?? '' }}</div>
    </div>

    <!-- The location stays in view above the grid area (it does not scroll with the tiles). -->
    <div v-if="loadState === 'ready' && locationEnabled" class="emt-location">
      <label for="emt-report-location">{{ $translate('EMT_COL_LOCATION') }}</label>
      <select id="emt-report-location" ref="locationSelect" v-model="locationId">
        <option value="" disabled>{{ $translate('EMT_SELECT_PLACEHOLDER') }}</option>
        <option v-for="location in locations" :key="location.LocationId" :value="location.LocationId">{{ location.Path }}</option>
      </select>
    </div>

    <!-- The grid area: the whole rest of the page; it scrolls by itself when there are more tiles than room. -->
    <div class="emt-top">
      <p v-if="loadState === 'loading'" class="emt-state">{{ $translate('EMT_REPORT_SENDING') }}</p>

      <div v-else-if="loadState === 'failed'" class="emt-state" role="alert">
        <p>{{ $translate('EMT_REASON_Unavailable') }}</p>
        <FlexButton type="Primary" size="M" :icon="false" :text="$translate('EMT_RETRY')" :handle-click="loadAll" />
      </div>

      <template v-else>
        <p v-if="codes.length === 0" class="emt-state">{{ $translate(workstationScoped ? 'EMT_REPORT_NO_WORKSTATION_CODES' : 'EMT_REPORT_NO_CODES') }}</p>
        <ErrorCodeGrid v-else :codes="codes" :error-by-code="errorByCode" :fields="fields" :status-labels="statusLabels" :busy-code-id="busyCodeId" :busy-label="$translate('EMT_REPORT_SENDING')" @select="onSelect" />
      </template>
    </div>

    <!-- One tap on a tile asks once before the error is reported. -->
    <ConfirmReportDialog
      v-if="pendingCode !== null"
      :title="translate('EMT_REPORT_CONFIRM')"
      :error-label="translate('EMT_REPORT_CONFIRM_ERROR')"
      :error-text="pendingCode.Title"
      :time-label="translate('EMT_REPORT_CONFIRM_TIME')"
      :time-text="formatDateTime(pendingAt)"
      :confirm-label="translate('EMT_CONFIRM')"
      :close-label="translate('EMT_CANCEL')"
      @confirm="confirmReport"
      @cancel="pendingCode = null"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onDeactivated, onMounted, ref, watch, type ComputedRef } from 'vue';
import { v4 as uuidv4 } from 'uuid';
import { FlexButton } from '@fsdev/button';
import { MESSAGE_ID, STORE_KEY } from '@/constants';
import { mapGetters } from '@/stores/storeLib';
import { sendRequest } from '@/utils/requests';
import { formatDateTime, useTranslate } from '@/utils/format';
import { useFitToViewport } from '@/composables/useFitToViewport';
import { openErrorDetail } from '@/utils/errorTable';
import { fillPlaceholders, gridCodes, latestErrorByCode, loadStoredLocation, openErrorsByCode, storeLocation, TILE_STATUSES, tileFields } from '@/utils/errorCodeGrid';
import type { IFuncResponseGetMyErrors, IFuncResponseGetReportFormData, IFuncResponseSubmitError } from '@/messages/backendToFrontend';
import type { ErrorCodeOption, ErrorSummary, LocationOption, ModuleConfig } from '@/types';
import { moduleConfig } from '@fsdev/pluginapi';
import ErrorCodeGrid from './ErrorCodeGrid.vue';
import ConfirmReportDialog from './ConfirmReportDialog.vue';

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
const locationId = ref('');
const locationSelect = ref<HTMLSelectElement | null>(null);
const myErrors = ref<ErrorSummary[]>([]);
/** The code of the tile that waits for the confirmation. */
const pendingCode = ref<ErrorCodeOption | null>(null);
/** When the tile was tapped: the dialog shows it as the time of the report. */
const pendingAt = ref(0);
const busyCodeId = ref<string | null>(null);
const pageElement = ref<HTMLElement | null>(null);
const notice = ref<{ kind: 'success' | 'info' | 'error'; text: string } | null>(null);

/** A request id is reused for the same code until the backend answered, so that a tap repeated after a lost answer is not a second error. */
const pendingRequestIds = new Map<string, string>();
let noticeTimer: ReturnType<typeof setTimeout> | undefined;
let refreshTimer: ReturnType<typeof setInterval> | undefined;

const openByCode = computed(() => openErrorsByCode(myErrors.value, locationEnabled.value && locationId.value !== '' ? locationId.value : null));
const errorByCode = computed(() => latestErrorByCode(myErrors.value, locationEnabled.value && locationId.value !== '' ? locationId.value : null));
/** What a tile shows (module config ReportPage.TileFields). */
const fields = tileFields((Object.values(moduleConfig)[0] as ModuleConfig | undefined)?.ReportPage?.TileFields);
const statusLabels = computed(() => Object.fromEntries(TILE_STATUSES.map((status) => [status, translate('EMT_STATUS_' + status)])));

// The page fills the visible part of the shell container, so that only the grid area scrolls, never the shell.
useFitToViewport(pageElement, () => !props.embedded, [loadState, locationEnabled]);

function showNotice(kind: 'success' | 'info' | 'error', text: string) {
  notice.value = { kind, text };
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (notice.value = null), NOTICE_MS);
}

async function loadFormData(): Promise<boolean> {
  const response = await sendRequest<IFuncResponseGetReportFormData>({ ID: MESSAGE_ID.EMT, funcGetReportFormData: '', RequestId: '' });
  if (response.Successful !== true) {
    return false;
  }
  codes.value = gridCodes(response.ErrorCodes ?? []);
  workstationScoped.value = response.WorkstationScoped === true;
  locations.value = response.Locations ?? [];
  locationEnabled.value = response.LocationEnabled !== false;
  if (locationEnabled.value && !locations.value.some((location) => location.LocationId === locationId.value)) {
    const stored = loadStoredLocation();
    locationId.value = locations.value.some((location) => location.LocationId === stored) ? stored : '';
  }
  return true;
}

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
    await loadMyErrors();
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
    openErrorDetail(open.ErrorId, true);
    return;
  }

  if (locationEnabled.value && locationId.value === '') {
    showNotice('error', translate('EMT_REPORT_PICK_LOCATION'));
    locationSelect.value?.focus();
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
    await loadMyErrors();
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

// The shell keeps the page alive when another screen opens, but the dialog sits in the body and would stay: close it.
onDeactivated(() => {
  pendingCode.value = null;
});

onBeforeUnmount(() => {
  clearInterval(refreshTimer);
  clearTimeout(noticeTimer);
  document.removeEventListener('visibilitychange', onVisibilityChange);
});

function onVisibilityChange() {
  if (document.visibilityState === 'visible') {
    void refreshQuietly();
  }
}
</script>

<style scoped>
.emt-page {
  padding: 1rem;
}

/*
 * Not embedded: the page is as high as the visible part of the shell container (see useFitToViewport) and never scrolls itself;
 * the grid area takes the rest and scrolls on its own when there are more tiles than room.
 */
.emt-page--fit {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  position: relative;
  overflow: hidden;
}

/* The result of a tap floats above the top of the grid and never pushes the tiles. */
.emt-page--fit .emt-notice-wrap {
  position: static;
  flex: none;
}

.emt-page--fit .emt-notice {
  top: 0.5rem;
  left: 1rem;
  right: 1rem;
  z-index: 10;
}

.emt-page--fit .emt-location {
  flex: none;
}

.emt-page--fit .emt-top {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  /* room for the shadow of the tiles, which the scroll area would cut off */
  padding: 0.25rem;
}

.emt-notice-wrap {
  position: sticky;
  top: 0;
  z-index: 10;
  height: 0;
}

.emt-notice {
  position: absolute;
  top: 0.25rem;
  left: 0;
  right: 0;
  padding: 0.75rem 1rem;
  border-radius: 6px;
  font-size: 1.1rem;
  font-weight: 600;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
}

.emt-notice:empty {
  visibility: hidden;
}

.emt-notice--success {
  background: #e3f1c8;
  color: #1a1a1a;
}

.emt-notice--info {
  background: #dbe8fb;
  color: #1a1a1a;
}

.emt-notice--error {
  background: #fbdcdc;
  color: #7a1010;
}

.emt-state {
  margin: 1rem 0;
}

.emt-location {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  max-width: 28rem;
  margin-bottom: 1rem;
}

.emt-location select {
  min-height: 2.75rem;
  font-size: 1rem;
}

@media (max-width: 519px) {
  .emt-page {
    padding: 0.5rem;
  }

  .emt-page--fit .emt-notice {
    left: 0.5rem;
    right: 0.5rem;
  }
}
</style>
