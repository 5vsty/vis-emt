<template>
  <!-- The title (new workstation / workstation) is in the header of the right sheet: headerTitle of the opener (hostEvents.openWorkstationWindow). -->
  <section class="ws-window" :aria-label="title">
    <FlexEmptyState v-if="!canRead" variant="empty" icon="icon-warning" :title="translate('WORKSTATION_NO_PERMISSION')" message="" />
    <FlexEmptyState v-else-if="loadState === 'loading'" variant="loading" :title="translate('WORKSTATION_LOADING')" />
    <FlexEmptyState v-else-if="loadState === 'error'" variant="error" :title="translate(loadErrorKey)" message="" :retry-label="translate('WORKSTATION_RETRY')" @retry="reload" />
    <FlexEmptyState v-else-if="loadState !== 'loaded'" variant="empty" icon="icon-warning" :title="translate(loadErrorKey)" message="" />

    <!-- As in the error code window: the form fills the panel, the sections scroll, the buttons stay at the bottom. -->
    <form v-else class="ws-form" novalidate @submit.prevent="save">
      <div class="ws-scroll">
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
        </div>

        <!-- General: code, drawing position, description and, last, active (everything but error codes, user and audit). -->
        <FlexBox :label="$translate('WORKSTATION_SECTION_GENERAL')">
          <!-- Edit / create: the form fields. -->
          <div v-if="editable" class="ws-fields">
            <!-- Code: never typed and hidden while creating; a new workstation gets the next number of the IdManager series WS when it is saved. -->
            <EmtField v-if="!isNew" :id="ids.code" :label="$translate('WORKSTATION_CODE')" :error="fieldError('Code')">
              <template #default="{ describedBy }">
                <FlexInput :id="ids.code" :model-value="form.Code" :readonly="true" :invalid="fieldError('Code') !== ''" :aria-describedby="describedBy" />
              </template>
            </EmtField>

            <!-- Name: free text, optional. The clear button of the field is off: its name is a text of the control that exists in English only. -->
            <EmtField :id="ids.name" :label="$translate('WORKSTATION_NAME')" :error="fieldError('Name')">
              <template #default="{ describedBy }">
                <FlexInput :id="ids.name" :model-value="form.Name" :disabled="busy" :clearable="false" :invalid="fieldError('Name') !== ''" :aria-describedby="describedBy" @update:model-value="setText('Name', $event)" />
              </template>
            </EmtField>

            <!--
              Drawing position, always read-only (FR-04, AC-66). Settings: "Open in Visualization" (FR-03).
              Map (mode): "Change position", then a click on the map moves the point (ADR-015); a new workstation needs no button. No picker (RV-15).
            -->
            <EmtField :id="ids.location" :label="$translate('WORKSTATION_LOCATION')" :error="fieldError('Position')">
              <template #default="{ describedBy }">
                <FlexInput :id="ids.location" :model-value="locationValue" :readonly="true" :invalid="positionInvalid || fieldError('Position') !== ''" :aria-describedby="describedBy" />
              </template>
            </EmtField>

            <FlexCallout v-if="positionInvalid" tone="warning" icon="icon-warning">{{ $translate('WORKSTATION_POSITION_INVALID_IN_BUILD') }}</FlexCallout>
            <FlexCallout v-if="positionUnsaved" tone="info" icon="icon-info">{{ $translate('WORKSTATION_PLACEMENT_UNSAVED') }}</FlexCallout>
            <template v-if="canChangePosition">
              <FlexCallout v-if="isPickingPosition" tone="info" icon="icon-info">{{ $translate('WORKSTATION_MOVE_POSITION_HINT') }}</FlexCallout>
              <div class="ws-inline-actions">
                <FlexButton type="Secondary" size="M" icon-type="icon-location_ico" :text="$translate('WORKSTATION_MOVE_POSITION')" :state="busy || isPickingPosition ? 'Disabled' : 'Default'" :handle-click="startChangePosition" />
              </div>
            </template>
            <template v-if="isSettings">
              <FlexCallout v-if="noDrawing" tone="info" icon="icon-info">{{ $translate('WORKSTATION_PLACEMENT_NO_DRAWING') }}</FlexCallout>
              <div v-else class="ws-inline-actions">
                <FlexButton type="Secondary" size="M" icon-type="icon-location_ico" :text="$translate('WORKSTATION_OPEN_IN_VISUALIZATION')" :state="busy ? 'Disabled' : 'Default'" :handle-click="openInVisualization" />
              </div>
            </template>

            <!-- Description (FR-08). -->
            <EmtField :id="ids.description" :label="$translate('WORKSTATION_DESCRIPTION')" :error="fieldError('Description')">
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

            <!-- Active, last field of the section. -->
            <FlexCheckbox :id="ids.active" :model-value="form.Active" :label="$translate('WORKSTATION_ACTIVE')" :disabled="busy" @update:model-value="setActive($event)" />
          </div>

          <!-- Read-only (no Edit permission, or removed): the facts as rows, like the error detail window. -->
          <div v-else class="ws-rows">
            <FlexDetailPropertyRow :label="$translate('WORKSTATION_CODE')" :value="form.Code" />
            <FlexDetailPropertyRow :label="$translate('WORKSTATION_NAME')" :value="form.Name" />
            <FlexDetailPropertyRow v-if="!positionInvalid" :label="$translate('WORKSTATION_LOCATION')" :value="locationValue" />
            <FlexDetailPropertyRow v-else :label="$translate('WORKSTATION_LOCATION')">
              <template #value><FlexTag tone="warning" icon="icon-warning" :text="$translate('WORKSTATION_LOCATION_UNKNOWN')" :title="$translate('WORKSTATION_POSITION_INVALID_IN_BUILD')" /></template>
            </FlexDetailPropertyRow>
            <!-- Without a text the slot is left out, so that the row shows a dash. -->
            <FlexDetailPropertyRow :label="$translate('WORKSTATION_DESCRIPTION')">
              <template v-if="form.Description !== ''" #value
                ><span class="ws-pre">{{ form.Description }}</span></template
              >
            </FlexDetailPropertyRow>
            <FlexDetailPropertyRow :label="$translate('WORKSTATION_COL_ACTIVE')">
              <template #value><FlexTag :tone="form.Active ? 'success' : 'neutral'" :text="$translate(form.Active ? 'WORKSTATION_ACTIVE' : 'WORKSTATION_INACTIVE')" /></template>
            </FlexDetailPropertyRow>
          </div>
        </FlexBox>

        <FlexCallout v-if="optionsState === 'error'" tone="warning" icon="icon-warning">
          {{ $translate('WORKSTATION_OPTIONS_UNAVAILABLE') }}
          <template #end>
            <FlexButton type="Secondary" size="M" :icon="false" :text="$translate('WORKSTATION_RETRY')" :handle-click="reloadOptions" />
          </template>
        </FlexCallout>

        <!-- Error data: the error codes of the EMT catalog used at this workstation (same picker as the workstations of the error code window). -->
        <FlexBox :label="$translate('WORKSTATION_SECTION_ERROR_DATA')">
          <EmtField v-if="editable" :id="ids.errorCodes" :label="$translate('WORKSTATION_ERROR_CODES')" :error="fieldError('ErrorCodeIds')">
            <template #default="{ describedBy }">
              <EmtMultiSelect
                :id="ids.errorCodes"
                :model-value="form.ErrorCodeIds"
                :options="errorCodeOptions"
                :label="$translate('WORKSTATION_ERROR_CODES')"
                :disabled="busy || optionsState !== 'loaded'"
                :invalid="fieldError('ErrorCodeIds') !== ''"
                :aria-describedby="describedBy"
                @update:model-value="setErrorCodes($event)"
              />
            </template>
          </EmtField>
          <div v-else class="ws-rows">
            <FlexDetailPropertyRow :label="$translate('WORKSTATION_ERROR_CODES')" :value="errorCodesText" />
          </div>
        </FlexBox>

        <!-- User: who is working at this workstation right now. "No user" is the first choice, so one of them is always chosen. -->
        <FlexBox :label="$translate('WORKSTATION_SECTION_USER')">
          <EmtField v-if="editable" :id="ids.user" :label="$translate('WORKSTATION_CURRENT_USER')" :error="fieldError('CurrentUserId')">
            <template #default="{ describedBy }">
              <FlexInput
                :id="ids.user"
                type="select"
                :model-value="form.CurrentUserId"
                :options="userOptions"
                :sort-options="false"
                :searchable="true"
                :label="$translate('WORKSTATION_CURRENT_USER')"
                :disabled="busy || optionsState !== 'loaded'"
                :invalid="fieldError('CurrentUserId') !== ''"
                :aria-describedby="describedBy"
                @update:model-value="setCurrentUser($event)"
              />
            </template>
          </EmtField>
          <div v-else class="ws-rows">
            <FlexDetailPropertyRow :label="$translate('WORKSTATION_CURRENT_USER')" :value="currentUserText" />
          </div>
        </FlexBox>

        <!-- History (FR-09), read-only; closed at first like the history of the error detail: a long history must not push the rest out of the window. -->
        <FlexBox v-if="detail !== undefined" :label="$translate('WORKSTATION_SECTION_HISTORY')" :initial-expanded="false">
          <WorkstationHistory :histories="detail.History ?? []" />
        </FlexBox>
      </div>

      <!-- One Save for every change incl. the position (A-46); Delete only in the mode (A-48, A-25: not in Settings). Same buttons, order and look as the footer of the error code window. -->
      <div class="ws-actions">
          <FlexButton v-if="editable" type="Primary" size="M" icon-type="icon-floppy-o" :text="$translate('WORKSTATION_SAVE')" :state="busy || removed ? 'Disabled' : 'Default'" :handle-click="save" />
          <FlexButton v-if="canDeleteHere" type="Secondary" size="M" icon-type="icon-trash" :text="$translate('WORKSTATION_DELETE')" :state="busy ? 'Disabled' : 'Default'" :handle-click="deleteWorkstation" />
          <FlexButton type="Secondary" size="M" icon-type="icon-cross" :text="$translate(editable ? 'WORKSTATION_CANCEL' : 'WORKSTATION_CLOSE')" :handle-click="closeWorkstationWindows" />
      </div>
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
import { FlexInput } from '@fsdev/input';
import { FlexCheckbox } from '@fsdev/checkbox';
import { FlexModal } from '@fsdev/overlay';
import { FlexTag } from '@fsdev/tag';
import { v4 as uuidv4 } from 'uuid';
// FlexCheckbox draws an element-plus ElCheckbox but ships none of its CSS (same as the EMT code editor).
import 'element-plus/es/components/checkbox/style/css';
import EmtField from '@/components/EmtField.vue';
import EmtMultiSelect from '@/components/EmtMultiSelect.vue';
import { mapGetters } from '@/stores/storeLib';
import { useTranslate } from '@/utils/format';
import WorkstationHistory from './WorkstationHistory.vue';
import { WORKSTATION_LIMITS, WORKSTATION_MESSAGE_ID, WORKSTATION_PERMISSIONS, WORKSTATION_STORE_KEY } from '../constants';
import { getWorkstationConfig } from '../config';
import { useConfirmDeleteWorkstation } from '../useConfirmDeleteWorkstation';
import { closeWorkstationWindows, requestHallCatalog } from '../hostEvents';
import { buildLocationLabels, formatLocation, getPositionValidity, samePosition } from '../position';
import { newWorkstationToken, sendWorkstationRequest } from '../requests';
import { useWorkstationPermission } from '../useWorkstationPermission';
import { setPendingMarker } from '../markerProvider';
import { changePosition, isPickingPosition, onFormPositionPicked, openWorkstationModeOnMap } from '../viewMode/workstationModeController';
import type { IFuncResponseCreateWorkstation, IFuncResponseGetWorkstation, IFuncResponseGetWorkstationOptions, IFuncResponseUpdateWorkstation, IFuncWorkstationChanged } from '../messages';
import type { HallCatalog, WorkstationDetail, WorkstationErrorCodeOption, WorkstationFormState, WorkstationPosition, WorkstationUserOption, WorkstationValidationError, WorkstationWindowContext } from '../types';

/**
 * Adaptive window of one workstation (FR-03); the props are the window's Options (07 §5.7). The same component is
 * the Settings window (`context: 'settings'`, opened from the table) and the form on the map in the Workstation
 * mode (`context: 'map'`, opened by the mode controller; ADR-015, NFR-09, BR-34): same sections, fields and checks.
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
  location: `${idPrefix}-location`,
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
  return { Code: '', Name: '', Active: true, ErrorCodeIds: [], CurrentUserId: '', Position: null, Description: '' };
}

/** Edit needs Edit (+Read); create needs Create (+Read); otherwise read-only (FR-03, EX-24, AC-104). */
const editable = computed(() => {
  if (isNew.value) {
    return canCreate.value;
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

/* ---------------- error codes / current user ---------------- */

type OptionsState = 'loading' | 'loaded' | 'error';

const optionsState = ref<OptionsState>('loading');
const errorCodeChoices = ref<WorkstationErrorCodeOption[]>([]);
const userChoices = ref<WorkstationUserOption[]>([]);

/** Loaded once per window, also for read-only users (to show the code labels). */
async function loadOptions() {
  optionsState.value = 'loading';
  const response = await sendWorkstationRequest<IFuncResponseGetWorkstationOptions>({ ID: WORKSTATION_MESSAGE_ID, funcGetWorkstationOptions: '' });
  if (response.Successful === true) {
    errorCodeChoices.value = response.ErrorCodes ?? [];
    userChoices.value = response.Users ?? [];
    optionsState.value = 'loaded';
    return;
  }
  optionsState.value = 'error';
}

function reloadOptions() {
  void loadOptions();
}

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

/** "No user" first; a stored user UserManager no longer lists stays selectable with the name the backend sent. */
const userOptions = computed(() => {
  const options = [{ value: '', name: translate('WORKSTATION_NO_USER') }, ...userChoices.value.map((user) => ({ value: user.UserId, name: user.DisplayName }))];
  if (form.CurrentUserId !== '' && !userChoices.value.some((user) => user.UserId === form.CurrentUserId)) {
    const name = form.CurrentUserId === detail.value?.CurrentUserId ? detail.value.CurrentUserName : '';
    options.push({ value: form.CurrentUserId, name: name || translate('WORKSTATION_UNKNOWN_USER') });
  }
  return options;
});

const currentUserText = computed(() => {
  if (form.CurrentUserId === '') {
    return translate('WORKSTATION_NO_USER');
  }
  const listed = userChoices.value.find((user) => user.UserId === form.CurrentUserId)?.DisplayName;
  return listed || detail.value?.CurrentUserName || translate('WORKSTATION_UNKNOWN_USER');
});

function setErrorCodes(value: unknown) {
  form.ErrorCodeIds = Array.isArray(value) ? value.map((id) => String(id)) : [];
  dirty.value = true;
}

function setCurrentUser(value: unknown) {
  form.CurrentUserId = value === null || value === undefined ? '' : String(value);
  dirty.value = true;
}

/* ---------------- position ---------------- */

const catalog = computed(() => getCatalog.value);

const positionInvalid = computed(() => form.Position !== null && getPositionValidity(form.Position, catalog.value) === 'invalid');

/** The site has no supported hall drawing (EX-07): Settings says so instead of the hint to the mode. */
const noDrawing = computed(() => catalog.value?.available === false);

/** Saved position: backend labels; a newly picked one: the same rule with the config labels (BR-25, 07 §3.5). Empty when not placed (FR-04). */
const locationValue = computed(() => {
  if (form.Position === null) {
    return '';
  }
  if (positionInvalid.value) {
    return translate('WORKSTATION_LOCATION_UNKNOWN');
  }
  if (detail.value !== undefined && samePosition(form.Position, detail.value.Position)) {
    return formatLocation(detail.value.HallLabel, detail.value.FloorLabel);
  }
  const labels = buildLocationLabels(form.Position, getWorkstationConfig());
  return formatLocation(labels.hallLabel, labels.floorLabel);
});

/** The position differs from the stored one (picked in the mode) and is not saved yet (A-46, AC-105). */
const positionUnsaved = computed(() => editable.value && !samePosition(form.Position, detail.value?.Position ?? null));

/** Delete in the form of the mode only (A-48, AC-108); Settings deletes from the table (A-25). */
const canDeleteHere = computed(() => !isSettings.value && !isNew.value && canDelete.value && loadState.value === 'loaded' && !removed.value);

/** "Change position": form on the map, existing workstation (a new one takes every click on the map anyway). */
const canChangePosition = computed(() => !isSettings.value && !isNew.value && editable.value);

function startChangePosition() {
  if (!canChangePosition.value || busy.value) {
    return;
  }
  changePosition(props.workstationId);
}

/** Settings: go to the Visualization page in the Workstation mode (the window closes) and open this workstation's form there. */
function openInVisualization() {
  if (busy.value) {
    return;
  }
  openWorkstationModeOnMap(isNew.value ? {} : { editWorkstationId: props.workstationId });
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

const FIELDS = ['Code', 'Name', 'Position', 'Description', 'ErrorCodeIds', 'CurrentUserId'];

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
const hasNotices = computed(() => removed.value || conflictByName.value !== null || saveErrorKey.value !== '' || generalErrors.value.length > 0);

/** Same rules as the server (07 §3.3), so most mistakes are shown without a round trip. */
function validate(): WorkstationValidationError[] {
  const errors: WorkstationValidationError[] = [];
  if (form.Name.trim().length > WORKSTATION_LIMITS.NAME_MAX) {
    errors.push({ Field: 'Name', MessageKey: 'WORKSTATION_NAME_TOO_LONG' });
  }
  if (form.Description.trim().length > WORKSTATION_LIMITS.DESCRIPTION_MAX) {
    errors.push({ Field: 'Description', MessageKey: 'WORKSTATION_DESCRIPTION_TOO_LONG' });
  }
  return errors;
}

/* ---------------- load / save ---------------- */

async function load() {
  resetState();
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
    CurrentUserId: form.CurrentUserId === '' ? null : form.CurrentUserId,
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
  busy.value = false;

  if (response.Successful === true) {
    saveToken = null;
    if (response.Workstation !== undefined) {
      store.commit(`${WORKSTATION_STORE_KEY}/upsertWorkstation`, response.Workstation);
    }
    dirty.value = false;
    closeWorkstationWindows();
    return;
  }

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
 * (then Save gets Conflict); the form in the mode keeps the data of when it was opened (A-37).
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
 * the window fills the height of the panel, the sections scroll by themselves and the buttons stay at the bottom.
 * FlexBox keeps 12px above the next box by itself, so the sections get no own gap.
 */
.ws-window,
.ws-form {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-height: 0;
}
.ws-scroll {
  flex: 1;
  overflow-y: auto;
  scrollbar-width: none;
  padding-bottom: 8px;
}
.ws-notices {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
}
.ws-fields {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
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
/* Same as .emt-actions of the error code window (ErrorCodeEditor.vue), without sticky: the footer is outside the scrolling .ws-scroll and stays at the bottom by the flex layout. */
.ws-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px;
  background: var(--background-container);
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
