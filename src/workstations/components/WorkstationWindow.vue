<template>
  <!-- The title (new workstation / workstation) is in the header of the right sheet: headerTitle of the opener (hostEvents.openWorkstationWindow). -->
  <section class="ws-window" :aria-label="title">
    <FlexEmptyState v-if="!canRead" variant="empty" icon="icon-warning" :title="translate('WORKSTATION_NO_PERMISSION')" message="" />
    <FlexEmptyState v-else-if="loadState === 'loading'" variant="loading" :title="translate('WORKSTATION_LOADING')" />
    <FlexEmptyState v-else-if="loadState === 'error'" variant="error" :title="translate(loadErrorKey)" message="" :retry-label="translate('WORKSTATION_RETRY')" @retry="reload" />
    <FlexEmptyState v-else-if="loadState !== 'loaded'" variant="empty" icon="icon-warning" :title="translate(loadErrorKey)" message="" />

    <!-- The whole form scrolls in the panel; the buttons follow the last section (not pinned to the bottom). -->
    <form v-else class="ws-form" novalidate @submit.prevent="save">
        <div v-if="hasNotices" class="ws-notices">
          <!-- Removed by someone else while open (EX-11, EX-42, AC-95): nothing can be saved any more. -->
          <FlexCallout v-if="removed" tone="error" icon="icon-warning">{{ $translate('WORKSTATION_NOT_AVAILABLE') }}</FlexCallout>

          <FlexCallout v-if="conflictByName !== null" tone="error" icon="icon-warning">
            {{ conflictText }}
            <template #end>
              <FlexButton type="Secondary" size="M" :icon="false" :text="$translate('WORKSTATION_RELOAD')" :handle-click="reload" />
            </template>
          </FlexCallout>

          <FlexCallout v-if="saveErrorKey !== ''" tone="error" icon="icon-warning">{{ $translate(saveErrorKey) }}</FlexCallout>

          <FlexCallout v-for="error in generalErrors" :key="error.Field + error.MessageKey" tone="error" icon="icon-warning">{{ $translate(error.MessageKey) }}</FlexCallout>

          <!-- FEATURE-2026-006: a saved workstation without account (older one, or its account could not be made): create it here. -->
          <FlexCallout v-if="showAccountNotice" :tone="accountErrorText !== '' ? 'error' : 'info'" :icon="accountErrorText !== '' ? 'icon-warning' : 'icon-info'">
            {{ accountErrorText || $translate('WORKSTATION_ACCOUNT_MISSING') }}
            <template #end>
              <FlexButton type="Secondary" size="M" :icon="false" :text="$translate('WORKSTATION_ACCOUNT_CREATE')" :state="busy ? 'Disabled' : 'Default'" :handle-click="createAccountNow" />
            </template>
          </FlexCallout>
        </div>

        <!-- General: code, name, location, description, error codes, account and, last, active (everything but the history). Labels on the left, fields on the right. -->
        <FlexBox :label="$translate('WORKSTATION_SECTION_GENERAL')">
          <!-- Edit / create: the form fields. -->
          <div v-if="editable" class="ws-fields">
            <!-- Code: never typed and hidden while creating; a new workstation gets the next number of the IdManager series WS when it is saved. -->
            <EmtField v-if="!isNew" :id="ids.code" inline :label="$translate('WORKSTATION_CODE')" :error="fieldError('Code')">
              <template #default="{ describedBy }">
                <FlexInput :id="ids.code" :model-value="form.Code" :readonly="true" :invalid="fieldError('Code') !== ''" :aria-describedby="describedBy" />
              </template>
            </EmtField>

            <!-- Name: free text, optional. The clear button of the field is off: its name is a text of the control that exists in English only. -->
            <EmtField :id="ids.name" inline :label="$translate('WORKSTATION_NAME')" :error="fieldError('Name')">
              <template #default="{ describedBy }">
                <FlexInput :id="ids.name" :model-value="form.Name" :disabled="busy" :clearable="false" :invalid="fieldError('Name') !== ''" :aria-describedby="describedBy" @update:model-value="setText('Name', $event)" />
              </template>
            </EmtField>

            <!--
              Location of the GroupManager catalog, as the assignment of DeviceManager: searchable, optional, can be cleared.
              A stored id that is no longer listed shows empty and is kept. Without the catalog the field is disabled and the id is sent back unchanged.
            -->
            <EmtField :id="ids.locationId" inline :label="$translate('WORKSTATION_LOCATION')" :error="fieldError('LocationId')" :hint="locationHint">
              <template #default="{ describedBy }">
                <FlexInput
                  :id="ids.locationId"
                  type="select"
                  :model-value="locationSelectValue"
                  :options="locationOptions"
                  :sort-options="false"
                  :searchable="true"
                  :clearable="true"
                  :label="$translate('WORKSTATION_LOCATION')"
                  :title="locationsUnavailable ? $translate('WORKSTATION_LOCATIONS_NOT_LOADED') : undefined"
                  :disabled="busy || optionsState !== 'loaded' || locationsUnavailable"
                  :invalid="fieldError('LocationId') !== ''"
                  :aria-describedby="describedBy"
                  @update:model-value="setLocation($event)"
                />
              </template>
            </EmtField>

            <!--
              Drawing position: no hall / floor field in the form any more (the map shows it). Settings: "Open in Visualization" (FR-03):
              the map shows the workstation and the next click there is saved as its position, without a form on the map (2026-12-15).
              Map (mode): "Change position", then a click on the map moves the point (ADR-015); a new workstation needs no button. No picker (RV-15).
              A position error is shown with the general notices above.
            -->
            <FlexCallout v-if="positionInvalid" tone="warning" icon="icon-warning">{{ $translate('WORKSTATION_POSITION_INVALID_IN_BUILD') }}</FlexCallout>
            <FlexCallout v-if="positionUnsaved" tone="info" icon="icon-info">{{ $translate('WORKSTATION_PLACEMENT_UNSAVED') }}</FlexCallout>
            <template v-if="canChangePosition">
              <FlexCallout v-if="isPickingPosition" tone="info" icon="icon-info">{{ $translate('WORKSTATION_MOVE_POSITION_HINT') }}</FlexCallout>
              <div class="ws-inline-actions ws-field-column">
                <FlexButton type="Secondary" size="M" icon-type="icon-location_ico" :text="$translate('WORKSTATION_MOVE_POSITION')" :state="busy || isPickingPosition ? 'Disabled' : 'Default'" :handle-click="startChangePosition" />
              </div>
            </template>
            <!-- Settings: "Open in Visualization" sits in the footer next to Save / Cancel; without a drawing only this hint is shown. -->
            <FlexCallout v-if="isSettings && noDrawing" tone="info" icon="icon-info">{{ $translate('WORKSTATION_PLACEMENT_NO_DRAWING') }}</FlexCallout>

            <!-- Description (FR-08). -->
            <EmtField :id="ids.description" inline :label="$translate('WORKSTATION_DESCRIPTION')" :error="fieldError('Description')">
              <template #default="{ describedBy }">
                <FlexInput
                  :id="ids.description"
                  type="textarea"
                  :rows="3"
                  :model-value="form.Description"
                  :disabled="busy"
                  :invalid="fieldError('Description') !== ''"
                  :aria-describedby="describedBy"
                  @update:model-value="setText('Description', $event)"
                />
              </template>
            </EmtField>

            <!--
              Error codes of the EMT catalog used at this workstation: a select of @fsdev/input whose flyout holds a filter field and a
              FlexMultiselectList ("Select all" on top). The closed field shows the chosen codes as text. With a filter active, only the
              visible rows change; chosen codes that are filtered out stay chosen. At most WORKSTATION_LIMITS.ERROR_CODES_MAX codes: then the
              other rows are locked; "Select all" is only there when the whole list fits into the limit.
            -->
            <EmtField :id="ids.errorCodes" inline :label="$translate('WORKSTATION_ERROR_CODES')" :error="fieldError('ErrorCodeIds')" :hint="errorCodesHint">
              <template #default="{ describedBy }">
                <FlexInput
                  :id="ids.errorCodes"
                  type="select"
                  :model-value="form.ErrorCodeIds"
                  :display-value="errorCodesDisplay"
                  :label="$translate('WORKSTATION_ERROR_CODES')"
                  :disabled="optionsDisabled"
                  :invalid="fieldError('ErrorCodeIds') !== ''"
                  :aria-describedby="describedBy"
                  @update:model-value="setErrorCodes($event)"
                >
                  <template #flyout="{ value, setValue }">
                    <FlexInput type="search" size="m" :label="$translate('WORKSTATION_ERROR_CODES')" :model-value="errorCodeFilter.query.value" @update:model-value="errorCodeFilter.setQuery($event)" />
                    <FlexMultiselectList
                      :options="errorCodeFilter.visibleOptions.value"
                      :model-value="errorCodeFilter.visibleSelected(value)"
                      :select-all="errorCodeOptions.length <= WORKSTATION_LIMITS.ERROR_CODES_MAX"
                      :item-props="errorCodeRowProps"
                      @update:model-value="setValue(errorCodeFilter.merge(value, $event))"
                    />
                  </template>
                </FlexInput>
              </template>
            </EmtField>

            <!--
              Account (FEATURE-2026-006): no user is picked any more. The workstation is saved first, then it gets its own login-only
              account in UserManager (login = its code, the default password) with Report-Errors. A new workstation only says so; a saved
              one shows its account read-only (password and removal in UserManager). Without account: the notice above offers to create it.
            -->
            <FlexCallout v-if="isNew" tone="info" icon="icon-info">{{ $translate('WORKSTATION_ACCOUNT_NEW_HINT') }}</FlexCallout>
            <EmtField v-else :id="ids.user" inline :label="$translate('WORKSTATION_ACCOUNT')" :error="fieldError('CurrentUserId')">
              <template #default="{ describedBy }">
                <FlexInput :id="ids.user" :model-value="accountText" :disabled="true" :invalid="fieldError('CurrentUserId') !== ''" :aria-describedby="describedBy" />
              </template>
            </EmtField>

            <!-- Active, last field of the section; flush left, aligned with the labels of the fields above. -->
            <FlexCheckbox :id="ids.active" :model-value="form.Active" :label="$translate('WORKSTATION_ACTIVE')" :disabled="busy" @update:model-value="setActive($event)" />
          </div>

          <!-- Read-only (no Edit permission, or removed): the facts as rows, like the error detail window. -->
          <div v-else class="ws-rows">
            <FlexDetailPropertyRow :label="$translate('WORKSTATION_CODE')" :value="form.Code" />
            <FlexDetailPropertyRow :label="$translate('WORKSTATION_NAME')" :value="form.Name" />
            <FlexDetailPropertyRow :label="$translate('WORKSTATION_LOCATION')" :value="locationNameText" />
            <!-- Without a text the slot is left out, so that the row shows a dash. -->
            <FlexDetailPropertyRow :label="$translate('WORKSTATION_DESCRIPTION')">
              <template v-if="form.Description !== ''" #value
                ><span class="ws-pre">{{ form.Description }}</span></template
              >
            </FlexDetailPropertyRow>
            <FlexDetailPropertyRow :label="$translate('WORKSTATION_ERROR_CODES')" :value="errorCodesText" />
            <FlexDetailPropertyRow :label="$translate('WORKSTATION_ACCOUNT')" :value="accountText" />
            <FlexDetailPropertyRow :label="$translate('WORKSTATION_COL_ACTIVE')">
              <template #value><FlexTag :tone="form.Active ? 'success' : 'neutral'" :text="$translate(form.Active ? 'WORKSTATION_ACTIVE' : 'WORKSTATION_INACTIVE')" /></template>
            </FlexDetailPropertyRow>
          </div>
        </FlexBox>

        <FlexCallout v-if="optionsState === 'error'" tone="warning" icon="icon-warning">{{ $translate('WORKSTATION_OPTIONS_UNAVAILABLE') }}</FlexCallout>

        <!-- History (FR-09), read-only; closed at first like the history of the error detail: a long history must not push the rest out of the window. -->
        <FlexBox v-if="detail !== undefined" :label="$translate('WORKSTATION_SECTION_HISTORY')" :initial-expanded="false">
          <WorkstationHistory :histories="detail.History ?? []" />
        </FlexBox>

      <!-- One Save for every change incl. the position (A-46); Delete only in the form on the map (A-48, A-25: not in Settings); "Open in Visualization" only in Settings. No wrapper around the buttons: they follow the last section directly. -->
          <FlexButton v-if="editable" class="ws-action-button" type="Primary" size="M" icon-type="icon-floppy-o" :text="$translate('WORKSTATION_SAVE')" :state="busy || removed ? 'Disabled' : 'Default'" :handle-click="save" />
          <FlexButton v-if="editable && isSettings && !noDrawing" class="ws-action-button" type="Secondary" size="M" icon-type="icon-location_ico" :text="$translate('WORKSTATION_OPEN_IN_VISUALIZATION')" :state="busy ? 'Disabled' : 'Default'" :handle-click="openInVisualization" />
          <FlexButton v-if="canDeleteHere" class="ws-action-button" type="Secondary" size="M" icon-type="icon-trash" :text="$translate('WORKSTATION_DELETE')" :state="busy ? 'Disabled' : 'Default'" :handle-click="deleteWorkstation" />
          <FlexButton class="ws-action-button" type="Secondary" size="M" icon-type="icon-cross" :text="$translate(editable ? 'WORKSTATION_CANCEL' : 'WORKSTATION_CLOSE')" :handle-click="closeWorkstationWindows" />
    </form>

    <!-- Asks once before the workstation is deleted; the cancel button has the focus first. -->
    <FlexModal
      as-confirm
      confirm-variant="error"
      :open="confirmDelete.open.value"
      :title="translate('WORKSTATION_DELETE_TITLE')"
      :message="confirmDelete.message.value"
      :confirm-label="translate('WORKSTATION_DELETE')"
      :cancel-label="translate('WORKSTATION_CANCEL')"
      @confirm="confirmDelete.confirm"
      @close="confirmDelete.cancel"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch, type ComputedRef } from 'vue';
import { store } from '@fsdev/pluginapi';
import { FlexDetailPropertyRow } from '@fsdev/base';
import { FlexBox } from '@fsdev/box';
import { FlexButton } from '@fsdev/button';
import { FlexCallout } from '@fsdev/callout';
import { FlexEmptyState } from '@fsdev/emptystate';
import { FlexInput, FlexMultiselectList } from '@fsdev/input';
import { useMultiselectFilter } from '@/composables/useMultiselectFilter';
import { FlexCheckbox } from '@fsdev/checkbox';
import { FlexModal } from '@fsdev/overlay';
import { FlexTag } from '@fsdev/tag';
import { v4 as uuidv4 } from 'uuid';
// FlexCheckbox draws an element-plus ElCheckbox but ships none of its CSS (same as the EMT code editor).
import 'element-plus/es/components/checkbox/style/css';
import EmtField from '@/components/EmtField.vue';
import { mapGetters } from '@/stores/storeLib';
import { useTranslate } from '@/utils/format';
import WorkstationHistory from './WorkstationHistory.vue';
import { WORKSTATION_LIMITS, WORKSTATION_MESSAGE_ID, WORKSTATION_PERMISSIONS, WORKSTATION_STORE_KEY } from '../constants';
import { provisionWorkstationAccount, type ProvisionResult } from '../account/workstationAccount';
import { useConfirmDeleteWorkstation } from '../useConfirmDeleteWorkstation';
import { closeWorkstationWindows, requestHallCatalog } from '../hostEvents';
import { getPositionValidity, samePosition } from '../position';
import { newWorkstationToken, sendWorkstationRequest } from '../requests';
import { useWorkstationPermission } from '../useWorkstationPermission';
import { setPendingMarker } from '../markerProvider';
import { changePosition, isPickingPosition, onFormPositionPicked, openWorkstationModeOnMap } from '../viewMode/workstationModeController';
import type { IFuncResponseCreateWorkstation, IFuncResponseGetWorkstation, IFuncResponseGetWorkstationOptions, IFuncResponseUpdateWorkstation, IFuncWorkstationChanged } from '../messages';
import type { HallCatalog, WorkstationDetail, WorkstationErrorCodeOption, WorkstationFormState, WorkstationLocationOption, WorkstationPosition, WorkstationUserOption, WorkstationValidationError, WorkstationWindowContext } from '../types';

/**
 * Adaptive window of one workstation (FR-03); the props are the window's Options (07 §5.7). The same component is
 * the Settings window (`context: 'settings'`, opened from the table) and the form on the
 * map (`context: 'map'`, opened by the mode controller; ADR-015, NFR-09, BR-34): same sections, fields and checks.
 */
const props = withDefaults(
  defineProps<{
    /** Workstation to show; empty creates a new one. */
    workstationId?: string;
    /** 'settings': position read-only + hint; 'map': also "Change position" and Delete. */
    context?: WorkstationWindowContext;
    /** Map only: point picked in the placement step ("Add workstation"); put into the form, not saved yet. */
    position?: WorkstationPosition;
    /** The title in the header of the right sheet (set by the opener); taken here so that it does not land on the root element. */
    headerTitle?: string;
  }>(),
  { workstationId: '', context: 'settings', position: undefined, headerTitle: '' },
);

const translate = useTranslate();
const confirmDelete = useConfirmDeleteWorkstation();

const canRead = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.READ);
const canCreate = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.CREATE);
const canEdit = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.EDIT);
const canDelete = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.DELETE);

const { getCatalog, getLastChanged } = mapGetters<{
  getCatalog: ComputedRef<HallCatalog | null>;
  getLastChanged: ComputedRef<IFuncWorkstationChanged | null>;
}>(WORKSTATION_STORE_KEY);

/** Ids of the fields: the labels and the error lines refer to them. */
const idPrefix = `ws-${uuidv4()}`;
const ids = {
  code: `${idPrefix}-code`,
  name: `${idPrefix}-name`,
  locationId: `${idPrefix}-location-id`,
  description: `${idPrefix}-description`,
  active: `${idPrefix}-active`,
  errorCodes: `${idPrefix}-error-codes`,
  user: `${idPrefix}-user`,
};

type LoadState = 'loading' | 'loaded' | 'notFound' | 'forbidden' | 'error';
type TextField = 'Name' | 'Description';

const isNew = computed(() => props.workstationId === '');
const isSettings = computed(() => props.context !== 'map');

const detail = ref<WorkstationDetail>();
const loadState = ref<LoadState>('loading');
const form = reactive<WorkstationFormState>(emptyForm());

/** True once the user changed something (or a picked point was put in); from then on pushes no longer reload the form. */
const dirty = ref(false);
const busy = ref(false);
const removed = ref(false);
const validationErrors = ref<WorkstationValidationError[]>([]);
const saveErrorKey = ref('');
const conflictByName = ref<string | null>(null);
/** "<code> <name>" of the workstation the chosen user is already assigned to (fills %workstation%). */
const assignedWorkstation = ref('');

/**
 * Idempotency (NFR-07, EX-17, EX-48): the ClientRequestId is kept while the same form is sent again (e.g. after
 * a timeout), so the backend answers with the first result instead of creating twice.
 */
let saveToken: string | null = null;
let saveSignature = '';
/** Guards against answers of an older load (other row picked). */
let loadSequence = 0;

function emptyForm(): WorkstationFormState {
  return { Code: '', Name: '', Active: true, ErrorCodeIds: [], CurrentUserId: '', LocationId: null, Position: null, Description: '' };
}

/** Edit needs Edit (+Read); create needs Create (+Read); otherwise read-only (FR-03, EX-24, AC-104). */
const editable = computed(() => {
  if (isNew.value) {
    // saved already, only its account is missing (FEATURE-2026-006): no second create
    return canCreate.value && createdWorkstation.value === null;
  }
  return canEdit.value && loadState.value === 'loaded' && !removed.value;
});

const title = computed(() => {
  if (isNew.value) {
    return translate('WORKSTATION_NEW');
  }
  return `${translate('WORKSTATION_TITLE')} ${form.Code}`.trim();
});

const loadErrorKey = computed(() => {
  switch (loadState.value) {
    case 'notFound':
      return 'WORKSTATION_NOT_AVAILABLE';
    case 'forbidden':
      return 'WORKSTATION_REASON_Forbidden';
    default:
      return 'WORKSTATION_REASON_Unavailable';
  }
});

const conflictText = computed(() => translate('WORKSTATION_REASON_Conflict').replace('%name%', conflictByName.value ?? ''));

/* ---------------- error codes / current user / location ---------------- */

type OptionsState = 'loading' | 'loaded' | 'error';

const optionsState = ref<OptionsState>('loading');
const errorCodeChoices = ref<WorkstationErrorCodeOption[]>([]);
const userChoices = ref<WorkstationUserOption[]>([]);
const locationChoices = ref<WorkstationLocationOption[]>([]);
/** false: the backend could not read the locations of GroupManager; the rest of the options is still there. */
const locationsAvailable = ref(true);

/** Loaded once per window, also for read-only users (to show the code labels). */
async function loadOptions() {
  optionsState.value = 'loading';
  const response = await sendWorkstationRequest<IFuncResponseGetWorkstationOptions>({ ID: WORKSTATION_MESSAGE_ID, funcGetWorkstationOptions: '' });
  if (response.Successful === true) {
    errorCodeChoices.value = response.ErrorCodes ?? [];
    userChoices.value = response.Users ?? [];
    locationChoices.value = response.Locations ?? [];
    locationsAvailable.value = response.LocationsAvailable !== false;
    takenLogins.value = response.Logins ?? [];
    optionsState.value = 'loaded';
    return;
  }
  optionsState.value = 'error';
}

/** Error codes and current user wait for the options (and are locked while saving). */
const optionsDisabled = computed(() => busy.value || optionsState.value !== 'loaded');

function errorCodeLabel(code: WorkstationErrorCodeOption): string {
  const text = code.Title ? `${code.Code} – ${code.Title}` : code.Code;
  return code.Active ? text : `${text} ${translate('WORKSTATION_ERROR_CODE_INACTIVE')}`;
}

/** Active codes, plus the ones the workstation already has (a deactivated or removed code stays visible until it is taken out). */
const errorCodeOptions = computed(() => {
  const options = errorCodeChoices.value.filter((code) => code.Active || form.ErrorCodeIds.includes(code.ErrorCodeId)).map((code) => ({ value: code.ErrorCodeId, name: errorCodeLabel(code) }));
  if (optionsState.value === 'loaded') {
    for (const id of form.ErrorCodeIds) {
      if (!errorCodeChoices.value.some((code) => code.ErrorCodeId === id)) {
        options.push({ value: id, name: translate('WORKSTATION_ERROR_CODE_REMOVED') });
      }
    }
  }
  return options;
});

const errorCodesText = computed(() => {
  if (form.ErrorCodeIds.length === 0) {
    return '-';
  }
  return form.ErrorCodeIds.map((id) => {
    const code = errorCodeChoices.value.find((choice) => choice.ErrorCodeId === id);
    return code !== undefined ? errorCodeLabel(code) : translate('WORKSTATION_ERROR_CODE_REMOVED');
  }).join(', ');
});

/** Text of the closed error code field; empty shows the placeholder of the field. */
const errorCodesDisplay = computed(() => (form.ErrorCodeIds.length === 0 ? '' : errorCodesText.value));

/** Filter of the error code flyout: matches the shown name (code and title). */
const errorCodeFilter = useMultiselectFilter(errorCodeOptions);

const errorCodesHint = computed(() =>
  translate('WORKSTATION_ERROR_CODES_COUNT').replace('%count%', String(form.ErrorCodeIds.length)).replace('%max%', String(WORKSTATION_LIMITS.ERROR_CODES_MAX)),
);

/** Locks the look of the rows that cannot be added any more; FlexMultiselectList has no disabled option, setErrorCodes refuses the click. */
function errorCodeRowProps(option: { value: unknown }): Record<string, unknown> {
  const locked = form.ErrorCodeIds.length >= WORKSTATION_LIMITS.ERROR_CODES_MAX && !form.ErrorCodeIds.includes(String(option.value));
  return locked ? { 'aria-disabled': true, style: { opacity: 0.4, cursor: 'not-allowed' } } : {};
}

/** Never adds beyond the limit; taking codes out always works, also for a workstation that has more from before the limit. */
function setErrorCodes(value: unknown) {
  const codeIds = Array.isArray(value) ? value.map((id) => String(id)) : [];
  if (codeIds.length > WORKSTATION_LIMITS.ERROR_CODES_MAX && codeIds.length >= form.ErrorCodeIds.length) {
    return;
  }
  form.ErrorCodeIds = codeIds;
  validationErrors.value = validationErrors.value.filter((error) => error.Field !== 'ErrorCodeIds');
  dirty.value = true;
}

/* ---------------- account (FEATURE-2026-006) ---------------- */

/** Logins already used in UserManager (options; empty without Create/Edit-Workstations or when UserManager is not readable). */
const takenLogins = ref<string[]>([]);

/**
 * A new workstation that was saved, but whose account could not be made: the window then shows that workstation (read-only) with the
 * notice to create the account, instead of the empty form (Save would create a second workstation).
 */
const createdWorkstation = ref<WorkstationDetail | null>(null);
/** An account that was created in UserManager but not assigned yet: the next attempt assigns it instead of creating another one. */
let pendingAccountUserId: string | undefined;
/** Why the last attempt failed ('' = none yet). */
const accountErrorKey = ref('');

/** The saved workstation the account belongs to: the created one (new window) or the loaded one. */
const accountWorkstation = computed(() => createdWorkstation.value ?? detail.value ?? null);

/** Whoever may create or edit a workstation may give it its account (backend: Read + Create or Edit). */
const canAssignAccount = computed(() => canRead.value && (canCreate.value || canEdit.value));

const showAccountNotice = computed(() => accountWorkstation.value !== null && loadState.value === 'loaded' && !removed.value && form.CurrentUserId === '' && canAssignAccount.value && (!isNew.value || createdWorkstation.value !== null));

const accountErrorText = computed(() => {
  if (accountErrorKey.value === '') {
    return '';
  }
  const code = accountWorkstation.value?.Code ?? '';
  const reason = translate(accountErrorKey.value).replace('%login%', code);
  return createdWorkstation.value !== null ? `${translate('WORKSTATION_SAVED_WITHOUT_ACCOUNT').replace('%code%', code)} ${reason}` : reason;
});

const accountText = computed(() => {
  if (form.CurrentUserId === '') {
    return translate('WORKSTATION_NO_ACCOUNT');
  }
  const listed = userChoices.value.find((user) => user.UserId === form.CurrentUserId)?.DisplayName;
  return listed || detail.value?.CurrentUserName || translate('WORKSTATION_UNKNOWN_USER');
});

function resetAccount() {
  createdWorkstation.value = null;
  pendingAccountUserId = undefined;
  accountErrorKey.value = '';
}

function accountFailureKey(result: Exclude<ProvisionResult, { ok: true }>): string {
  switch (result.reason) {
    case 'LoginTaken':
      return 'WORKSTATION_ACCOUNT_LOGIN_TAKEN';
    case 'AccountFailed':
      return 'WORKSTATION_ACCOUNT_FAILED';
    default: {
      const key = result.response?.ValidationErrors?.[0]?.MessageKey;
      if (key !== undefined) {
        return key;
      }
      return result.response?.Reason === 'Forbidden' ? 'WORKSTATION_REASON_Forbidden' : 'WORKSTATION_ACCOUNT_ASSIGN_FAILED';
    }
  }
}

/**
 * Creates the account of a saved workstation (login = code, default password, Report-Errors) and assigns it. true when it worked; the
 * stored workstation (new version, the account) is then in the store and in `detail`, the other fields of the form are left as they are.
 */
async function provisionAccount(workstation: WorkstationDetail): Promise<boolean> {
  const result = await provisionWorkstationAccount(workstation, takenLogins.value, pendingAccountUserId);
  if (result.ok) {
    pendingAccountUserId = undefined;
    accountErrorKey.value = '';
    store.commit(`${WORKSTATION_STORE_KEY}/upsertWorkstation`, result.workstation);
    detail.value = result.workstation;
    form.CurrentUserId = result.workstation.CurrentUserId ?? '';
    return true;
  }
  if (result.userId !== undefined) {
    pendingAccountUserId = result.userId;
    takenLogins.value = [...takenLogins.value, workstation.Code];
  }
  accountErrorKey.value = accountFailureKey(result);
  return false;
}

/** "Create account" of the notice: a workstation without account, or the new one whose account failed. */
async function createAccountNow() {
  const workstation = accountWorkstation.value;
  if (busy.value || workstation === null || !canAssignAccount.value) {
    return;
  }
  busy.value = true;
  const done = await provisionAccount(workstation);
  busy.value = false;
  if (done && createdWorkstation.value !== null) {
    closeWorkstationWindows();
  }
}

/** The locations of GroupManager as select options, in the order of the backend (sorted by name), as in DeviceManager. */
const locationOptions = computed(() => locationChoices.value.map((location) => ({ value: location.LocationId, name: location.Name })));

/** Options loaded, but GroupManager could not be read: the field is disabled and says so; the stored id stays in the form. */
const locationsUnavailable = computed(() => optionsState.value === 'loaded' && !locationsAvailable.value);

const locationHint = computed(() => (locationsUnavailable.value ? translate('WORKSTATION_LOCATIONS_NOT_LOADED') : ''));

/**
 * As `resolveAssignmentValue` of DeviceManager: a stored id that is not in the options (e.g. the location was
 * deleted) shows empty instead of the raw id, without a warning. `form.LocationId` keeps the id and is saved as it is.
 */
const locationSelectValue = computed(() => (form.LocationId !== null && locationOptions.value.some((option) => option.value === form.LocationId) ? form.LocationId : ''));

/** Read-only: the name the backend resolved; '' (the row shows a dash) when none or no longer resolvable. */
const locationNameText = computed(() => detail.value?.LocationName ?? '');

/** Cleared (or nothing chosen) = null; a stored id is replaced only by a choice of the user. */
function setLocation(value: unknown) {
  const next = value === null || value === undefined || value === '' ? null : String(value);
  // the field shows empty for a stored id that left the catalog: an empty update for it is no change of the user
  if (next === null && form.LocationId !== null && locationSelectValue.value === '') {
    return;
  }
  if (next === form.LocationId) {
    return;
  }
  form.LocationId = next;
  dirty.value = true;
}

/* ---------------- position ---------------- */

const catalog = computed(() => getCatalog.value);

const positionInvalid = computed(() => form.Position !== null && getPositionValidity(form.Position, catalog.value) === 'invalid');

/** The site has no supported hall drawing (EX-07): Settings says so instead of the hint to the map. */
const noDrawing = computed(() => catalog.value?.available === false);

/** The position differs from the stored one (picked on the map) and is not saved yet (A-46, AC-105). */
const positionUnsaved = computed(() => editable.value && !samePosition(form.Position, detail.value?.Position ?? null));

/** Delete in the form on the map only (A-48, AC-108); Settings deletes from the table (A-25). */
const canDeleteHere = computed(() => !isSettings.value && !isNew.value && canDelete.value && loadState.value === 'loaded' && !removed.value);

/** "Change position": form on the map, existing workstation (a new one takes every click on the map anyway). */
const canChangePosition = computed(() => !isSettings.value && !isNew.value && editable.value);

function startChangePosition() {
  if (!canChangePosition.value || busy.value) {
    return;
  }
  changePosition(props.workstationId);
}

/**
 * Settings: go to the Visualization page in Standard (the window closes), bring this workstation into view and let the
 * next click on the map set its position (saved at once; Escape keeps the old one). No form opens on the map.
 */
function openInVisualization() {
  if (busy.value) {
    return;
  }
  // the stored position as loaded here: the map does not depend on the workstation snapshot of the store
  openWorkstationModeOnMap(isNew.value ? {} : { moveWorkstationId: props.workstationId, position: detail.value?.Position ?? null });
}

/**
 * Map: the picked, not yet saved point of this form is drawn as a marker (replaces the stored marker of the
 * workstation); removed when the form closes or the point is saved / removed.
 */
const pendingOwner = {};
const pendingMarker = computed(() => {
  if (isSettings.value || form.Position === null || !positionUnsaved.value) {
    return null;
  }
  // a new workstation has no code before it is saved: its name labels the pending marker then
  return { workstationId: props.workstationId, position: { ...form.Position }, label: form.Code.trim() || form.Name.trim() };
});
watch(pendingMarker, (pending) => setPendingMarker(pending, pendingOwner), { immediate: true });

/**
 * Map: while the mode controller runs a placement step for this form (new workstation: as long as it is open;
 * existing one: after "Change position"), a click on the map moves its point. Saved only with Save; closing the
 * form drops it.
 */
const stopFormPositionPicked = !isSettings.value
  ? onFormPositionPicked((position) => {
      if (busy.value || removed.value || !editable.value || loadState.value !== 'loaded') {
        return;
      }
      form.Position = { ...position };
      dirty.value = true;
    })
  : null;

onBeforeUnmount(() => {
  stopFormPositionPicked?.();
  setPendingMarker(null, pendingOwner);
});

/** Delete with the confirmation of EMT (FR-07, BR-08, A-48); the form closes after the deletion. */
function deleteWorkstation() {
  if (!canDeleteHere.value || busy.value) {
    return;
  }
  confirmDelete.ask(props.workstationId, form.Code, closeWorkstationWindows);
}

/** Map: the point picked in the placement step goes into the form, marked as not saved (AC-105, AC-79). */
function applyPickedPosition() {
  if (isSettings.value || props.position === undefined || props.position === null) {
    return;
  }
  form.Position = { ...props.position };
  dirty.value = true;
}

/* ---------------- form ---------------- */

function fillForm(value: WorkstationDetail) {
  form.Code = value.Code;
  form.Name = value.Name ?? '';
  form.Active = value.Active;
  form.Position = value.Position ?? null;
  form.Description = value.Description ?? '';
  form.ErrorCodeIds = [...(value.ErrorCodeIds ?? [])];
  form.CurrentUserId = value.CurrentUserId ?? '';
  form.LocationId = value.LocationId ?? null;
}

function resetState() {
  validationErrors.value = [];
  saveErrorKey.value = '';
  conflictByName.value = null;
  assignedWorkstation.value = '';
  dirty.value = false;
  removed.value = false;
  saveToken = null;
  saveSignature = '';
}

function setText(field: TextField, value: unknown) {
  form[field] = String(value ?? '');
  dirty.value = true;
}

function setActive(value: boolean) {
  form.Active = value;
  dirty.value = true;
}

const FIELDS = ['Code', 'Name', 'LocationId', 'Description', 'ErrorCodeIds', 'CurrentUserId'];

function fieldError(field: string): string {
  const found = validationErrors.value.find((error) => error.Field === field);
  if (found === undefined) {
    return '';
  }
  return found.MessageKey === 'WORKSTATION_USER_ALREADY_ASSIGNED' ? translate(found.MessageKey).replace('%workstation%', assignedWorkstation.value) : translate(found.MessageKey);
}

/** Errors the form cannot place next to a field. */
const generalErrors = computed(() => validationErrors.value.filter((error) => !FIELDS.includes(error.Field)));

/** Something to say above the sections (removed, conflict, save failed, errors without a field). */
const hasNotices = computed(() => removed.value || conflictByName.value !== null || saveErrorKey.value !== '' || generalErrors.value.length > 0 || showAccountNotice.value);

/** Same rules as the server (07 §3.3), so most mistakes are shown without a round trip. */
function validate(): WorkstationValidationError[] {
  const errors: WorkstationValidationError[] = [];
  if (form.Name.trim().length > WORKSTATION_LIMITS.NAME_MAX) {
    errors.push({ Field: 'Name', MessageKey: 'WORKSTATION_NAME_TOO_LONG' });
  }
  if (form.Description.trim().length > WORKSTATION_LIMITS.DESCRIPTION_MAX) {
    errors.push({ Field: 'Description', MessageKey: 'WORKSTATION_DESCRIPTION_TOO_LONG' });
  }
  if (form.ErrorCodeIds.length > WORKSTATION_LIMITS.ERROR_CODES_MAX) {
    errors.push({ Field: 'ErrorCodeIds', MessageKey: 'WORKSTATION_ERROR_CODES_TOO_MANY' });
  }
  return errors;
}

/** The workstation the account state belongs to: it is only cleared when the window shows another one, not on a reload. */
let accountWorkstationId: string | null = null;

/* ---------------- load / save ---------------- */

async function load() {
  // a new workstation that is saved but still lacks its account keeps showing what was saved (FEATURE-2026-006)
  if (isNew.value && createdWorkstation.value !== null && accountWorkstationId === props.workstationId) {
    return;
  }
  resetState();
  if (accountWorkstationId !== props.workstationId) {
    resetAccount();
    accountWorkstationId = props.workstationId;
  }
  const sequence = ++loadSequence;

  if (isNew.value) {
    detail.value = undefined;
    Object.assign(form, emptyForm());
    applyPickedPosition();
    loadState.value = 'loaded';
    return;
  }
  const requestedId = props.workstationId;
  loadState.value = 'loading';
  const response = await sendWorkstationRequest<IFuncResponseGetWorkstation>({ ID: WORKSTATION_MESSAGE_ID, funcGetWorkstation: '' }, requestedId);
  if (sequence !== loadSequence || requestedId !== props.workstationId) {
    return;
  }
  if (response.Successful === true && response.Workstation !== undefined) {
    detail.value = response.Workstation;
    fillForm(response.Workstation);
    // Details loaded first, then the picked point on top (ADR-015).
    applyPickedPosition();
    loadState.value = 'loaded';
    return;
  }
  detail.value = undefined;
  loadState.value = response.Reason === 'NotFound' ? 'notFound' : response.Reason === 'Forbidden' ? 'forbidden' : 'error';
}

function reload() {
  void load();
}

function buildPayload() {
  return {
    Name: form.Name.trim(),
    Active: form.Active,
    Position: form.Position,
    Description: form.Description.trim(),
    ErrorCodeIds: [...form.ErrorCodeIds],
    // FEATURE-2026-006: CurrentUserId is never sent (the backend keeps the stored one); the account is assigned with its own message
    // always sent (null = none); also while the catalog is unavailable, so a stored id is never cleared by accident
    LocationId: form.LocationId,
  };
}

/** One Save for every change (A-46): create with `Position` (Visible+Create) or update with `Position`/null and `ExpectedVersion` (Visible+Edit). */
async function save() {
  if (busy.value || !editable.value || removed.value) {
    return;
  }
  saveErrorKey.value = '';
  conflictByName.value = null;
  assignedWorkstation.value = '';
  validationErrors.value = validate();
  if (validationErrors.value.length > 0) {
    return;
  }

  const payload = buildPayload();
  const signature = JSON.stringify({ id: props.workstationId, code: form.Code.trim(), version: detail.value?.Version, ...payload });
  if (saveToken === null || signature !== saveSignature) {
    saveToken = newWorkstationToken();
    saveSignature = signature;
  }

  busy.value = true;
  const response = isNew.value
    ? await sendWorkstationRequest<IFuncResponseCreateWorkstation>({ ID: WORKSTATION_MESSAGE_ID, funcCreateWorkstation: '', ...payload }, saveToken)
    : await sendWorkstationRequest<IFuncResponseUpdateWorkstation>({ ID: WORKSTATION_MESSAGE_ID, funcUpdateWorkstation: '', WorkstationId: props.workstationId, ExpectedVersion: detail.value?.Version ?? 0, ...payload }, saveToken);

  if (response.Successful === true) {
    saveToken = null;
    dirty.value = false;
    const saved = response.Workstation;
    if (saved !== undefined) {
      store.commit(`${WORKSTATION_STORE_KEY}/upsertWorkstation`, saved);
    }
    // FEATURE-2026-006: workstation first, then its account (login = the code the IdManager just gave it)
    if (isNew.value && saved !== undefined && saved.CurrentUserId === null && canAssignAccount.value && !(await provisionAccount(saved))) {
      // saved without account: the window shows the saved workstation and offers to try again
      createdWorkstation.value = saved;
      detail.value = saved;
      fillForm(saved);
      busy.value = false;
      return;
    }
    busy.value = false;
    closeWorkstationWindows();
    return;
  }
  busy.value = false;

  // The form keeps what the user entered (and the picked position) in every failure case (NFR-07, AC-106).
  switch (response.Reason) {
    case 'ValidationFailed':
      validationErrors.value = response.ValidationErrors ?? [];
      assignedWorkstation.value = [response.AssignedWorkstationCode, response.AssignedWorkstationName].filter(Boolean).join(' ');
      saveToken = null;
      break;
    case 'CodeExists':
      validationErrors.value = [{ Field: 'Code', MessageKey: 'WORKSTATION_CODE_EXISTS' }];
      saveToken = null;
      break;
    case 'Conflict':
      conflictByName.value = (response as IFuncResponseUpdateWorkstation).ConflictByName ?? '';
      saveToken = null;
      break;
    case 'NotFound':
      removed.value = true;
      saveToken = null;
      break;
    case 'Unavailable':
      // Token kept: pressing Save again with the same data cannot create or change twice.
      saveErrorKey.value = 'WORKSTATION_REASON_Unavailable';
      break;
    default:
      saveErrorKey.value = 'WORKSTATION_REASON_' + (response.Reason ?? 'Internal');
      saveToken = null;
  }
}

onMounted(() => {
  if (catalog.value === null) {
    requestHallCatalog();
  }
  void load();
  if (canRead.value) {
    void loadOptions();
  }
});

/** The window may stay open while another table row is picked; then it shows that one. */
watch(
  () => [props.workstationId, props.context, props.position],
  () => void load(),
);

/**
 * Deleted elsewhere ⇒ not available (EX-11, EX-42). Changed elsewhere: Settings reloads unless the user is editing
 * (then Save gets Conflict); the form on the map keeps the data of when it was opened (A-37).
 */
watch(getLastChanged, (change) => {
  if (change === null || isNew.value || change.funcWorkstationChanged !== props.workstationId) {
    return;
  }
  if (change.ChangeType === 'Deleted') {
    removed.value = true;
    return;
  }
  if (!isSettings.value) {
    return;
  }
  if (!dirty.value && !busy.value && (detail.value === undefined || (change.Workstation?.Version ?? 0) > detail.value.Version)) {
    void load();
  }
});
</script>

<style scoped>
/*
 * The panel body of the right sheet has its own padding (8px). As in the error code window (ErrorCodeEditor.vue):
 * the window fills the height of the panel. The whole form scrolls, so the buttons come after the last section
 * instead of staying pinned at the bottom. FlexBox keeps 12px above the next box by itself, so the sections get no own gap.
 */
.ws-window {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-height: 0;
}
/* Block layout inside (as the former scroll wrapper), so the spacing of the sections stays the same. */
.ws-form {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: none;
}
.ws-notices {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
}
.ws-fields {
  --emt-ef-label-width: 9rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
/* What has no label of its own (buttons, the active box) starts where the fields start. */
.ws-field-column {
  margin-left: calc(var(--emt-ef-label-width) + 0.75rem);
}
/* The rows of a read-only section sit one under the other; the rows draw themselves (as in the error detail window). */
.ws-rows {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.ws-pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.ws-inline-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
/* The buttons have no wrapper: only the space between them (and above, when they wrap). */
.ws-action-button {
  margin: 8px 8px 0 0;
}
/* FlexCheckbox fills a checked box with --primary-dark-100, which WebApplication does not declare: same fallback as the error code window. */
.ws-window :deep(.el-checkbox__input.is-checked .el-checkbox__inner),
.ws-window :deep(.el-checkbox__input.is-indeterminate .el-checkbox__inner) {
  background-color: var(--primary-dark-100, #343437);
  border-color: var(--primary-dark-100, #343437);
}
.ws-window :deep(.el-checkbox__input.is-focus .el-checkbox__inner) {
  border-color: var(--primary-dark-100, #343437);
}
.ws-window :deep(.el-checkbox:not(.is-disabled):hover .el-checkbox__input.is-checked .el-checkbox__inner),
.ws-window :deep(.el-checkbox:not(.is-disabled):hover .el-checkbox__input.is-indeterminate .el-checkbox__inner) {
  background-color: var(--primary-dark-100, #343437);
  border-color: var(--primary-dark-100, #343437);
}
</style>
