<template>
  <section class="ws-window" :aria-label="title">
    <div class="col-100 form-horizontal">
      <h5 class="title pb-05">{{ title }}</h5>
    </div>

    <!-- Only AMF components for controls and notices (05 § Form AMF, RV-14); description/notes are native textareas (OQ-F1 = a). -->
    <div class="ws-body">
      <FlexCallout v-if="!canRead" tone="warning" icon="icon-warning">{{ $translate('WORKSTATION_NO_PERMISSION') }}</FlexCallout>
      <FlexCallout v-else-if="loadState === 'loading'" tone="info" icon="icon-info">{{ $translate('WORKSTATION_LOADING') }}</FlexCallout>
      <FlexCallout v-else-if="loadState !== 'loaded'" tone="error" icon="icon-warning">
        {{ $translate(loadErrorKey) }}
        <template v-if="loadState === 'error'" #end>
          <FlexButton type="Secondary" size="M" :icon="false" :text="$translate('WORKSTATION_RETRY')" :handle-click="reload" />
        </template>
      </FlexCallout>

      <template v-else>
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

        <form class="ws-form" novalidate @submit.prevent="save">
          <!-- General -->
          <FlexBox :label="$translate('WORKSTATION_SECTION_GENERAL')">
            <div class="ws-fields">
              <template v-if="editable">
                <FlexInput
                  v-if="isNew"
                  control-type="input"
                  type="text"
                  :model-value="form.Code"
                  :placeholder="$translate('WORKSTATION_COL_CODE')"
                  :required="true"
                  :disabled="busy"
                  :invalid="fieldError('Code') !== ''"
                  :error-text="fieldError('Code')"
                  :note="$translate('WORKSTATION_CODE_HINT')"
                  @update:model-value="setText('Code', $event)"
                />
                <FlexInput v-else control-type="input" type="text" :model-value="form.Code" :placeholder="$translate('WORKSTATION_COL_CODE')" :readonly="true" />

                <FlexInput
                  control-type="input"
                  type="text"
                  :model-value="form.Name"
                  :placeholder="$translate('WORKSTATION_COL_NAME')"
                  :required="true"
                  :disabled="busy"
                  :invalid="fieldError('Name') !== ''"
                  :error-text="fieldError('Name')"
                  @update:model-value="setText('Name', $event)"
                />

                <FlexInput
                  control-type="select"
                  :model-value="form.TypeId"
                  :options="typeOptions"
                  :label="$translate('WORKSTATION_COL_TYPE')"
                  :disabled="busy"
                  :invalid="fieldError('TypeId') !== ''"
                  :error-text="fieldError('TypeId')"
                  @update:model-value="setTypeId($event)"
                />

                <FlexCheckbox :model-value="form.Active" :label="$translate('WORKSTATION_ACTIVE')" :disabled="busy" @update:model-value="setActive($event)" />
              </template>

              <template v-else>
                <FlexInput control-type="input" type="text" :model-value="form.Code" :placeholder="$translate('WORKSTATION_COL_CODE')" :readonly="true" />
                <FlexInput control-type="input" type="text" :model-value="form.Name" :placeholder="$translate('WORKSTATION_COL_NAME')" :readonly="true" />
                <FlexInput control-type="input" type="text" :model-value="form.TypeId === '' ? '-' : typeName(form.TypeId)" :placeholder="$translate('WORKSTATION_COL_TYPE')" :readonly="true" />
                <FlexInput control-type="input" type="text" :model-value="form.Active ? $translate('WORKSTATION_ACTIVE') : $translate('WORKSTATION_INACTIVE')" :placeholder="$translate('WORKSTATION_COL_ACTIVE')" :readonly="true" />
              </template>
            </div>
          </FlexBox>

          <!-- Operating status (FR-18); the colored badge stays in the table and on the marker only. -->
          <FlexBox :label="$translate('WORKSTATION_SECTION_STATUS')">
            <div class="ws-fields">
              <FlexInput
                v-if="editable"
                control-type="select"
                :model-value="form.Status"
                :options="statusOptions"
                :label="$translate('WORKSTATION_COL_STATUS')"
                :disabled="busy"
                :invalid="fieldError('Status') !== ''"
                :error-text="fieldError('Status')"
                @update:model-value="setStatus($event)"
              />
              <FlexInput v-else control-type="input" type="text" :model-value="$translate('WORKSTATION_STATUS_' + form.Status)" :placeholder="$translate('WORKSTATION_COL_STATUS')" :readonly="true" />
            </div>
          </FlexBox>

          <!--
            Drawing position, always read-only (FR-04, AC-66). Settings: hint to the Workstation mode, "Remove position" (FR-03, A-49).
            Map (mode): "Change position" via the placement step and "Remove position" (ADR-015). No picker, no "Pick on map" (RV-15).
          -->
          <FlexBox :label="$translate('WORKSTATION_SECTION_POSITION')">
            <div class="ws-fields">
              <FlexInput
                control-type="input"
                type="text"
                :model-value="locationValue"
                :placeholder="$translate('WORKSTATION_LOCATION')"
                :readonly="true"
                :invalid="positionInvalid || fieldError('Position') !== ''"
                :error-text="fieldError('Position')"
              />
              <FlexInput control-type="input" type="text" :model-value="form.Position === null ? $translate('WORKSTATION_NOT_PLACED') : $translate('WORKSTATION_PLACED')" :placeholder="$translate('WORKSTATION_COL_PLACED')" :readonly="true" />

              <FlexCallout v-if="positionInvalid" tone="warning" icon="icon-warning">{{ $translate('WORKSTATION_POSITION_INVALID_IN_BUILD') }}</FlexCallout>
              <FlexCallout v-if="positionUnsaved" tone="info" icon="icon-info">{{ $translate('WORKSTATION_PLACEMENT_UNSAVED') }}</FlexCallout>
              <template v-if="isSettings && editable">
                <FlexCallout v-if="noDrawing" tone="info" icon="icon-info">{{ $translate('WORKSTATION_PLACEMENT_NO_DRAWING') }}</FlexCallout>
                <div v-else class="ws-actions">
                  <FlexButton type="Primary" size="M" icon-type="icon-location_ico" :text="$translate('WORKSTATION_OPEN_IN_VISUALIZATION')" :state="busy ? 'Disabled' : 'Default'" :handle-click="openInVisualization" />
                </div>
              </template>
              <FlexCallout v-if="moveNoticeKey !== ''" tone="warning" icon="icon-warning">{{ $translate(moveNoticeKey) }}</FlexCallout>

              <div v-if="canRemovePosition" class="ws-actions">
                <FlexButton type="Secondary" size="M" icon-type="icon-cross" :text="$translate('WORKSTATION_REMOVE_POSITION')" :state="busy ? 'Disabled' : 'Default'" :handle-click="removePosition" />
              </div>
            </div>
          </FlexBox>

          <!-- Details (FR-08) -->
          <FlexBox :label="$translate('WORKSTATION_SECTION_DETAILS')">
            <div class="ws-fields">
              <!-- @fsdev/input has no multi-line control: native textarea styled like FlexInput until AMF has one (OQ-F1 = a). -->
              <div class="ws-textarea" :class="{ 'ws-textarea--invalid': fieldError('Description') !== '', 'ws-textarea--readonly': !editable }">
                <label :for="ids.description" class="ws-textarea__label">{{ $translate('WORKSTATION_DESCRIPTION') }}</label>
                <textarea
                  :id="ids.description"
                  class="ws-textarea__control"
                  :value="form.Description"
                  rows="3"
                  :readonly="!editable"
                  :placeholder="editable ? '' : '-'"
                  :disabled="editable && busy"
                  :aria-invalid="fieldError('Description') !== ''"
                  :aria-describedby="fieldError('Description') !== '' ? ids.description + '-error' : undefined"
                  @input="setText('Description', ($event.target as HTMLTextAreaElement).value)"
                ></textarea>
                <span v-if="fieldError('Description') !== ''" :id="ids.description + '-error'" class="ws-textarea__error">{{ fieldError('Description') }}</span>
              </div>

              <FlexInput
                v-if="editable"
                control-type="input"
                type="text"
                :model-value="form.Responsible"
                :placeholder="$translate('WORKSTATION_RESPONSIBLE')"
                :disabled="busy"
                :invalid="fieldError('Responsible') !== ''"
                :error-text="fieldError('Responsible')"
                @update:model-value="setText('Responsible', $event)"
              />
              <FlexInput v-else control-type="input" type="text" :model-value="form.Responsible || '-'" :placeholder="$translate('WORKSTATION_RESPONSIBLE')" :readonly="true" />

              <div class="ws-textarea" :class="{ 'ws-textarea--invalid': fieldError('Notes') !== '', 'ws-textarea--readonly': !editable }">
                <label :for="ids.notes" class="ws-textarea__label">{{ $translate('WORKSTATION_NOTES') }}</label>
                <textarea
                  :id="ids.notes"
                  class="ws-textarea__control"
                  :value="form.Notes"
                  rows="4"
                  :readonly="!editable"
                  :placeholder="editable ? '' : '-'"
                  :disabled="editable && busy"
                  :aria-invalid="fieldError('Notes') !== ''"
                  :aria-describedby="fieldError('Notes') !== '' ? ids.notes + '-error' : undefined"
                  @input="setText('Notes', ($event.target as HTMLTextAreaElement).value)"
                ></textarea>
                <span v-if="fieldError('Notes') !== ''" :id="ids.notes + '-error'" class="ws-textarea__error">{{ fieldError('Notes') }}</span>
              </div>
            </div>
          </FlexBox>

          <!-- Audit (FR-09), read-only -->
          <FlexBox v-if="detail !== undefined" :label="$translate('WORKSTATION_SECTION_AUDIT')">
            <div class="ws-fields">
              <FlexInput control-type="input" type="text" :model-value="auditText(detail.CreatedByName || detail.CreatedBy, detail.CreatedAt)" :placeholder="$translate('WORKSTATION_CREATED')" :readonly="true" />
              <FlexInput control-type="input" type="text" :model-value="auditText(detail.ChangedByName || detail.ChangedBy, detail.ChangedAt)" :placeholder="$translate('WORKSTATION_CHANGED')" :readonly="true" />
            </div>
          </FlexBox>

          <!-- One Save for every change incl. the position (A-46); Delete only in the mode (A-48, A-25: not in Settings). -->
          <div class="ws-actions">
            <FlexButton v-if="editable" type="Primary" size="M" :icon="false" :text="$translate('WORKSTATION_SAVE')" :state="busy || removed ? 'Disabled' : 'Default'" :handle-click="save" />
            <FlexButton type="Secondary" size="M" :icon="false" :text="$translate(editable ? 'WORKSTATION_CANCEL' : 'WORKSTATION_CLOSE')" :handle-click="closeWorkstationWindows" />
            <FlexButton v-if="canDeleteHere" class="ws-delete" type="Error" size="M" icon-type="icon-trash" :text="$translate('WORKSTATION_DELETE')" :state="busy ? 'Disabled' : 'Default'" :handle-click="deleteWorkstation" />
          </div>
          <FlexCallout v-if="busy" tone="info" icon="icon-info">{{ $translate('WORKSTATION_SAVING') }}</FlexCallout>
        </form>
      </template>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch, type ComputedRef } from 'vue';
import { store } from '@fsdev/pluginapi';
import { FlexBox } from '@fsdev/box';
import { FlexButton } from '@fsdev/button';
import { FlexCallout } from '@fsdev/callout';
import { FlexInput } from '@fsdev/input';
import { FlexCheckbox } from '@fsdev/checkbox';
// FlexCheckbox draws an element-plus ElCheckbox but ships none of its CSS (same as the EMT code editor).
import 'element-plus/es/components/checkbox/style/css';
import { mapGetters } from '@/stores/storeLib';
import { formatDateTime, useTranslate } from '@/utils/format';
import { WORKSTATION_LIMITS, WORKSTATION_MESSAGE_ID, WORKSTATION_PERMISSIONS, WORKSTATION_STATUSES, WORKSTATION_STORE_KEY } from '../constants';
import { getTypeName, getWorkstationConfig, useLocale } from '../config';
import { confirmDeleteWorkstation } from '../confirmDeleteWorkstation';
import { closeWorkstationWindows, requestHallCatalog } from '../hostEvents';
import { getPlacementDraft, takePlacementDraft } from '../placement/placementClient';
import { buildLocationLabels, formatLocation, getPositionValidity, samePosition } from '../position';
import { newWorkstationToken, sendWorkstationRequest } from '../requests';
import { useWorkstationPermission } from '../useWorkstationPermission';
import { setPendingMarker } from '../markerProvider';
import { onFormPositionPicked, openWorkstationModeOnMap } from '../viewMode/workstationModeController';
import type { IFuncResponseCreateWorkstation, IFuncResponseGetWorkstation, IFuncResponseUpdateWorkstation, IFuncWorkstationChanged } from '../messages';
import type { HallCatalog, PlacementDraft, WorkstationDetail, WorkstationFormState, WorkstationPosition, WorkstationStatus, WorkstationValidationError, WorkstationWindowContext } from '../types';

/**
 * Adaptive window of one workstation (FR-03); the props are the window's Options (07 §5.7). The same component is
 * the Settings window (`context: 'settings'`, opened from the table) and the form on the map in the Workstation
 * mode (`context: 'map'`, opened by the mode controller; ADR-015, NFR-09, BR-34): same sections, fields and checks.
 */
const props = withDefaults(
  defineProps<{
    /** Workstation to show; empty creates a new one. */
    workstationId?: string;
    /** 'settings': position read-only + hint + "Remove position"; 'map': also "Change position" and Delete. */
    context?: WorkstationWindowContext;
    /** Map only: point picked in the placement step ("Add workstation", "Not placed"); put into the form, not saved yet. */
    position?: WorkstationPosition;
    /** Map only: restore the form from this "Change position" draft of the store instead of loading it (07 §8). */
    draftId?: string;
  }>(),
  { workstationId: '', context: 'settings', position: undefined, draftId: '' },
);

const translate = useTranslate();
const getLocale = useLocale();

const canRead = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.READ);
const canCreate = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.CREATE);
const canEdit = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.EDIT);
const canDelete = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.DELETE);

const { getCatalog, getLastChanged } = mapGetters<{
  getCatalog: ComputedRef<HallCatalog | null>;
  getLastChanged: ComputedRef<IFuncWorkstationChanged | null>;
}>(WORKSTATION_STORE_KEY);

const uid = Math.random().toString(36).slice(2, 10);
const ids = { description: `ws-description-${uid}`, notes: `ws-notes-${uid}` };

type LoadState = 'loading' | 'loaded' | 'notFound' | 'forbidden' | 'error';
type TextField = 'Code' | 'Name' | 'Description' | 'Responsible' | 'Notes';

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
/** "Change position" could not start (another placement step is running, BR-28). */
const moveNoticeKey = ref('');

/**
 * Idempotency (NFR-07, EX-17, EX-48): the ClientRequestId is kept while the same form is sent again (e.g. after
 * a timeout), so the backend answers with the first result instead of creating twice. Kept in the draft too.
 */
let saveToken: string | null = null;
let saveSignature = '';
/** Guards against answers of an older load (other row picked, other draft). */
let loadSequence = 0;

function emptyForm(): WorkstationFormState {
  return { Code: '', Name: '', TypeId: '', Status: 'Running', Active: true, Position: null, Description: '', Responsible: '', Notes: '' };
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

const typeOptions = computed(() => {
  const locale = getLocale();
  const options = [{ value: '', name: translate('WORKSTATION_TYPE_NONE') }, ...(getWorkstationConfig()?.Types ?? []).map((type) => ({ value: type.Id, name: getTypeName(type.Id, locale) }))];
  // A type removed from the config is still shown, so the stored value is not lost silently.
  if (form.TypeId !== '' && !options.some((option) => option.value === form.TypeId)) {
    options.push({ value: form.TypeId, name: form.TypeId });
  }
  return options;
});

const statusOptions = computed(() => WORKSTATION_STATUSES.map((status) => ({ value: status, name: translate('WORKSTATION_STATUS_' + status) })));

function typeName(typeId: string): string {
  return getTypeName(typeId, getLocale());
}

function auditText(user: string, at: number): string {
  return `${user || '-'}, ${formatDateTime(at)}`;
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

/** The position differs from the stored one (picked in the mode or removed) and is not saved yet (A-46, AC-105, AC-107). */
const positionUnsaved = computed(() => editable.value && !samePosition(form.Position, detail.value?.Position ?? null));

/**
 * "Remove position": Settings only, existing workstation with a position (A-49). On the map there is neither
 * "Change position" nor "Remove position": a click on the map moves the point of the open form.
 */
const canRemovePosition = computed(() => isSettings.value && editable.value && !isNew.value && form.Position !== null);

/** Delete in the form of the mode only (A-48, AC-108); Settings deletes from the table (A-25). */
const canDeleteHere = computed(() => !isSettings.value && !isNew.value && canDelete.value && loadState.value === 'loaded' && !removed.value);

/** Settings: go to the Visualization page in the Workstation mode (the window closes). */
function openInVisualization() {
  if (busy.value) {
    return;
  }
  openWorkstationModeOnMap();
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
  return { workstationId: props.workstationId, position: { ...form.Position }, label: form.Code.trim() };
});
watch(pendingMarker, (pending) => setPendingMarker(pending, pendingOwner), { immediate: true });

/**
 * Map, new or existing workstation: while the form is open, a click on the map moves its point (the mode
 * controller keeps a placement step running). Saved only with Save; closing the form drops it.
 */
const stopFormPositionPicked = !isSettings.value
  ? onFormPositionPicked((position) => {
      if (busy.value || removed.value || !editable.value || loadState.value !== 'loaded') {
        return;
      }
      form.Position = { ...position };
      moveNoticeKey.value = '';
      dirty.value = true;
    })
  : null;

onBeforeUnmount(() => {
  stopFormPositionPicked?.();
  setPendingMarker(null, pendingOwner);
});

function removePosition() {
  form.Position = null;
  moveNoticeKey.value = '';
  dirty.value = true;
}

/** Delete with the confirmation of EMT (FR-07, BR-08, A-48); the form closes after the deletion. */
function deleteWorkstation() {
  if (!canDeleteHere.value || busy.value) {
    return;
  }
  confirmDeleteWorkstation(props.workstationId, form.Code, closeWorkstationWindows);
}

/** The draft meant for this form (same `draftId` and workstation), taken out of the store; null otherwise. */
function takeDraftForThisWindow(): PlacementDraft | null {
  if (props.draftId === '') {
    return null;
  }
  const pending = getPlacementDraft();
  if (pending === null || pending.draftId !== props.draftId || pending.workstationId !== props.workstationId) {
    return null;
  }
  const draft = takePlacementDraft(props.draftId);
  // Create/Edit lost in the meantime: the draft could not be saved any more, so the stored data is shown.
  const allowed = isNew.value ? canCreate.value : canEdit.value;
  return draft !== null && allowed ? draft : null;
}

/**
 * ADR-015: the form comes back exactly as it was (plus the picked point). The draft's Version stays the
 * ExpectedVersion, so a change by someone else ends in Conflict on Save (BR-13, AC-94); `funcGetWorkstation`
 * only finds out whether the workstation was deleted meanwhile (EX-42, AC-95).
 */
async function restoreFromDraft(draft: PlacementDraft, sequence: number) {
  Object.assign(form, { ...draft.form, Position: draft.form.Position === null ? null : { ...draft.form.Position } });
  detail.value = draft.detail ?? undefined;
  saveToken = draft.saveToken;
  saveSignature = draft.saveSignature;
  dirty.value = draft.dirty;
  loadState.value = 'loaded';
  if (isNew.value) {
    return;
  }
  const response = await sendWorkstationRequest<IFuncResponseGetWorkstation>({ ID: WORKSTATION_MESSAGE_ID, funcGetWorkstation: '' }, draft.workstationId);
  if (sequence !== loadSequence) {
    return;
  }
  if (response.Successful !== true && response.Reason === 'NotFound') {
    removed.value = true;
  }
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
  form.Name = value.Name;
  form.TypeId = value.TypeId ?? '';
  form.Status = value.Status;
  form.Active = value.Active;
  form.Position = value.Position ?? null;
  form.Description = value.Description ?? '';
  form.Responsible = value.Responsible ?? '';
  form.Notes = value.Notes ?? '';
}

function resetState() {
  validationErrors.value = [];
  saveErrorKey.value = '';
  conflictByName.value = null;
  moveNoticeKey.value = '';
  dirty.value = false;
  removed.value = false;
  saveToken = null;
  saveSignature = '';
}

function setText(field: TextField, value: unknown) {
  form[field] = String(value ?? '');
  dirty.value = true;
}

function setTypeId(value: unknown) {
  form.TypeId = value === null || value === undefined ? '' : String(value);
  dirty.value = true;
}

function setStatus(value: unknown) {
  if ((WORKSTATION_STATUSES as readonly string[]).includes(String(value))) {
    form.Status = value as WorkstationStatus;
    dirty.value = true;
  }
}

function setActive(value: boolean) {
  form.Active = value;
  dirty.value = true;
}

const FIELDS = ['Code', 'Name', 'TypeId', 'Status', 'Position', 'Description', 'Responsible', 'Notes'];

function fieldError(field: string): string {
  const found = validationErrors.value.find((error) => error.Field === field);
  return found === undefined ? '' : translate(found.MessageKey);
}

/** Errors the form cannot place next to a field. */
const generalErrors = computed(() => validationErrors.value.filter((error) => !FIELDS.includes(error.Field)));

/** Same rules as the server (07 §3.3), so most mistakes are shown without a round trip. */
function validate(): WorkstationValidationError[] {
  const errors: WorkstationValidationError[] = [];
  if (isNew.value) {
    const code = form.Code.trim();
    if (code === '') {
      errors.push({ Field: 'Code', MessageKey: 'WORKSTATION_CODE_REQUIRED' });
    } else if (!WORKSTATION_LIMITS.CODE_PATTERN.test(code)) {
      errors.push({ Field: 'Code', MessageKey: 'WORKSTATION_CODE_FORMAT' });
    }
  }
  const name = form.Name.trim();
  if (name === '') {
    errors.push({ Field: 'Name', MessageKey: 'WORKSTATION_NAME_REQUIRED' });
  } else if (name.length > WORKSTATION_LIMITS.NAME_MAX) {
    errors.push({ Field: 'Name', MessageKey: 'WORKSTATION_NAME_TOO_LONG' });
  }
  if (form.Description.trim().length > WORKSTATION_LIMITS.DESCRIPTION_MAX) {
    errors.push({ Field: 'Description', MessageKey: 'WORKSTATION_DESCRIPTION_TOO_LONG' });
  }
  if (form.Responsible.trim().length > WORKSTATION_LIMITS.RESPONSIBLE_MAX) {
    errors.push({ Field: 'Responsible', MessageKey: 'WORKSTATION_RESPONSIBLE_TOO_LONG' });
  }
  if (form.Notes.trim().length > WORKSTATION_LIMITS.NOTES_MAX) {
    errors.push({ Field: 'Notes', MessageKey: 'WORKSTATION_NOTES_TOO_LONG' });
  }
  return errors;
}

/* ---------------- load / save ---------------- */

async function load() {
  resetState();
  const sequence = ++loadSequence;

  const draft = takeDraftForThisWindow();
  if (draft !== null) {
    await restoreFromDraft(draft, sequence);
    return;
  }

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
    // "Not placed": details loaded first, then the picked point on top (ADR-015).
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
    TypeId: form.TypeId,
    Status: form.Status,
    Active: form.Active,
    Position: form.Position,
    Description: form.Description.trim(),
    Responsible: form.Responsible.trim(),
    Notes: form.Notes.trim(),
  };
}

/** One Save for every change (A-46): create with `Position` (Visible+Create) or update with `Position`/null and `ExpectedVersion` (Visible+Edit). */
async function save() {
  if (busy.value || !editable.value || removed.value) {
    return;
  }
  saveErrorKey.value = '';
  conflictByName.value = null;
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
    ? await sendWorkstationRequest<IFuncResponseCreateWorkstation>({ ID: WORKSTATION_MESSAGE_ID, funcCreateWorkstation: '', Code: form.Code.trim(), ...payload }, saveToken)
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
});

/** The window may stay open while another table row is picked; then it shows that one. */
watch(
  () => [props.workstationId, props.draftId, props.context, props.position],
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
.ws-window {
  padding: 0 1rem 1rem;
}
.ws-window :deep(.el-checkbox__input.is-checked .el-checkbox__inner),
.ws-window :deep(.el-checkbox__input.is-indeterminate .el-checkbox__inner) {
  background-color: var(--primary-dark-100, #343437);
  border-color: var(--primary-dark-100, #343437);
}
.ws-window :deep(.el-checkbox__input.is-focus .el-checkbox__inner) {
  border-color: var(--primary-dark-100, #343437);
}
.title {
  border-bottom: solid 1px var(--gray-dark);
  margin-bottom: 1rem;
}
.ws-body,
.ws-form {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.ws-fields {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.ws-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.ws-delete {
  margin-left: auto;
}

/* Native textarea (OQ-F1 = a) with the look of FlexInput: same host variables as its fsi tokens, own classes only. */
.ws-textarea {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.ws-textarea__label {
  font-size: 13.3px;
  line-height: 16px;
  color: var(--text-placeholder, #adadad);
}
.ws-textarea__control {
  box-sizing: border-box;
  width: 100%;
  min-height: 32px;
  padding: 6px 8px;
  border: none;
  border-radius: 4px;
  box-shadow: 0 0 0 1px var(--outline, #e3e3e3) inset;
  background: var(--neutral-500-overlay-8, #e2e2e2);
  color: var(--text-body, #343437);
  font-family: inherit;
  font-size: 15.2px;
  line-height: 20px;
  resize: vertical;
  outline: none;
  transition:
    background 0.3s ease,
    box-shadow 0.3s ease;
}
.ws-textarea__control:focus {
  background: var(--background-neutral, #f5f5f5);
  box-shadow: 0 0 0 1px var(--outline-active, #83bb26) inset;
}
.ws-textarea__control:focus-visible {
  outline: 2px solid var(--outline-active, #83bb26);
  outline-offset: 1px;
}
.ws-textarea__control:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}
.ws-textarea--readonly .ws-textarea__control {
  background: var(--background-neutral, #f5f5f5);
  resize: none;
}
.ws-textarea--invalid .ws-textarea__control,
.ws-textarea--invalid .ws-textarea__control:focus {
  box-shadow: 0 0 0 1px var(--error, #b40a0f) inset;
}
.ws-textarea--invalid .ws-textarea__label,
.ws-textarea__error {
  color: var(--error, #b40a0f);
}
.ws-textarea__error {
  font-size: 13.3px;
  line-height: 150%;
  letter-spacing: 0.2px;
}
</style>
