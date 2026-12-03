<template>
  <!-- The title (new / edit error code) is in the header of the right sheet: headerTitle of the opener (CatalogPage). -->
  <section class="emt-editor" :aria-label="$translate('EMT_CODE_EDITOR')">
    <!-- Like the editors of statistics in the right sheet: the form fills the panel, the fields scroll, the buttons stay at the bottom. -->
    <form class="emt-editor__form" @submit.prevent="save">
      <div class="emt-editor__fields">
        <!-- The code is given by the backend (IdManager) when the error code is created and never changes after that: a read-only field says so (it still takes the focus and is read out). -->
        <EmtField class="emt-field" :id="ids.code" :label="$translate('EMT_COL_ERROR_CODE')" :hint="isNew ? $translate('EMT_CODE_GENERATED') : ''">
          <template #default="{ describedBy }">
            <FlexInput :id="ids.code" :model-value="isNew ? $translate('EMT_CODE_AUTO') : form.Code" :readonly="true" :aria-describedby="describedBy" />
          </template>
        </EmtField>

        <!-- The clear button of the field is off: its name is a text of the control that exists in English only. -->
        <EmtField class="emt-field" :id="ids.title" :label="$translate('EMT_COL_TITLE')" :required="true" :error="fieldError('Title')">
          <template #default="{ describedBy }">
            <FlexInput :id="ids.title" :model-value="form.Title" :required="true" :disabled="busy" :clearable="false" :invalid="fieldError('Title') !== ''" :aria-describedby="describedBy" @update:model-value="setField('Title', $event)" />
          </template>
        </EmtField>

        <EmtField class="emt-field" :id="ids.description" :label="$translate('EMT_DESCRIPTION')" :hint="$translate('EMT_DESCRIPTION_HINT')">
          <template #default="{ describedBy }">
            <FlexInput :id="ids.description" type="textarea" :rows="3" :model-value="form.Description" :disabled="busy || !fullLoaded" :aria-describedby="describedBy" @update:model-value="setField('Description', $event)" />
          </template>
        </EmtField>

        <!-- Instructions and group are not offered any more (one text for the operator is enough, nobody could say what the group is for);
           what an existing error code already has in them is kept when it is saved. -->
        <!-- The severities stay in their order (Info, Warning, Error, Critical) and one of them is always chosen. -->
        <EmtField class="emt-field" :id="ids.severity" :label="$translate('EMT_COL_SEVERITY')">
          <FlexInput
            :id="ids.severity"
            type="select"
            :model-value="form.DefaultSeverity"
            :options="severityOptions"
            :sort-options="false"
            :allow-empty="false"
            :searchable="false"
            :label="$translate('EMT_COL_SEVERITY')"
            :disabled="busy"
            @update:model-value="setSeverity($event)"
          />
        </EmtField>

        <div class="emt-field">
          <FlexCheckbox :id="ids.active" :model-value="form.Active" :label="$translate('EMT_COL_ACTIVE')" :disabled="busy" @update:model-value="setActive($event)" />
        </div>

        <!-- Workstations that use this code (read from the workstation data); picking more adds the code to them when this form is saved. -->
        <FlexBox v-if="workstationSectionVisible" :label="$translate('WORKSTATION_CODE_SECTION')" class="emt-workstations">
          <div class="emt-field">
            <FlexInput
              control-type="select"
              :multiple="true"
              :model-value="selectedWorkstations"
              :options="workstationChoices"
              :label="$translate('WORKSTATION_CODE_SELECT')"
              :is-filterable="true"
              :is-collapse-tags="true"
              :is-collapse-tags-tooltip="true"
              :max-collapse-tags="4"
              :disabled="busy || !canEditWorkstations || !form.Active"
              @update:model-value="setWorkstations($event)"
            />
            <span class="emt-hint">{{ $translate('WORKSTATION_CODE_ADD_HINT') }}</span>
          </div>
          <FlexCallout v-if="workstationFailureText !== ''" tone="error" icon="icon-warning">{{ workstationFailureText }}</FlexCallout>
        </FlexBox>
      </div>

      <div class="emt-actions">
        <FlexButton type="Primary" size="M" icon-type="icon-floppy-o" :text="$translate(isNew ? 'EMT_CREATE' : 'EMT_SAVE')" :state="busy || !fullLoaded ? 'Disabled' : 'Default'" :handle-click="save" />
        <FlexButton v-if="canDelete" type="Secondary" size="M" icon-type="icon-trash" :text="$translate('EMT_DELETE')" :state="busy ? 'Disabled' : 'Default'" :handle-click="remove" />
        <FlexButton type="Secondary" size="M" icon-type="icon-cross" :text="$translate('EMT_CANCEL')" :handle-click="close" />
      </div>
    </form>

    <!-- Asks once before the error code is deleted; the cancel button has the focus first. -->
    <FlexModal
      as-confirm
      confirm-variant="error"
      :open="confirmDelete.open.value"
      :title="$translate('EMT_DELETE')"
      :message="confirmDelete.message.value"
      :confirm-label="$translate('EMT_DELETE')"
      :cancel-label="$translate('EMT_CANCEL')"
      @confirm="confirmDelete.confirm"
      @close="confirmDelete.cancel"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { store } from '@fsdev/pluginapi';
import { FlexButton } from '@fsdev/button';
import { FlexInput } from '@fsdev/input';
import { FlexCheckbox } from '@fsdev/checkbox';
import { FlexModal } from '@fsdev/overlay';
import { v4 as uuidv4 } from 'uuid';
import EmtField from './EmtField.vue';
import { FlexBox } from '@fsdev/box';
import { FlexCallout } from '@fsdev/callout';
import { useErrorCodeWorkstations, type WorkstationSaveFailure } from '@/workstations/useErrorCodeWorkstations';
// FlexCheckbox draws an element-plus ElCheckbox but ships none of its CSS (no box, no tick without it);
// each plugin injects the element-plus CSS it needs, as in instructions' ReportAreasFilterWindow.
import 'element-plus/es/components/checkbox/style/css';
import { getEventBus } from '@fsdev/eventbus/eventBus.js';
import { MESSAGE_ID, SEVERITIES, WEBAPPLICATION_EVENTS } from '@/constants';
import { sendRequest } from '@/utils/requests';
import { useTranslate } from '@/utils/format';
import { useConfirmDelete } from '@/composables/useConfirmDelete';
import type { IFuncResponseGetErrorCodes, IFuncResponseSaveErrorCode } from '@/messages/backendToFrontend';
import type { ErrorCodeFull, Severity, ValidationError } from '@/types';

/** Opened as adaptive window from the catalog; the props are the window's Options. */
const props = defineProps<{
  /** Code to edit; undefined creates a new code. */
  errorCodeId?: string;
  /** The title in the header of the right sheet (set by the opener); taken here so that it does not land on the root element. */
  headerTitle?: string;
}>();

const translate = useTranslate();
const confirmDelete = useConfirmDelete();

/** Ids of the fields: the labels, the error lines and the checkbox refer to them. */
const idPrefix = `emt-code-${uuidv4()}`;
const ids = { code: `${idPrefix}-code`, title: `${idPrefix}-title`, description: `${idPrefix}-description`, severity: `${idPrefix}-severity`, active: `${idPrefix}-active` };

interface FormState {
  Code: string;
  Title: string;
  Description: string;
  Instructions: string;
  Group: string;
  DefaultSeverity: Severity;
  Active: boolean;
}

type TextField = 'Code' | 'Title' | 'Description' | 'Instructions' | 'Group';

/** Set when the code was created but adding it to a workstation failed: the window then goes on editing that code instead of creating a second one. */
const createdId = ref('');
const codeId = computed(() => (props.errorCodeId !== undefined && props.errorCodeId !== '' ? props.errorCodeId : createdId.value));
const isNew = computed(() => codeId.value === '');

const {
  visible: workstationSectionVisible,
  canEdit: canEditWorkstations,
  choices: workstationChoices,
  selected: selectedWorkstations,
  addedIds: addedWorkstationIds,
  setSelected: setWorkstations,
  addCodeToPicked,
} = useErrorCodeWorkstations(codeId, () => translate('WORKSTATION_ERROR_CODE_INACTIVE'));
const workstationFailures = ref<WorkstationSaveFailure[]>([]);
const workstationFailureText = computed(() =>
  workstationFailures.value.length === 0 ? '' : translate('WORKSTATION_CODE_SAVE_FAILED').replace('%workstations%', workstationFailures.value.map((failure) => `${failure.Code} (${failure.Reason})`).join(', ')),
);

const errorCode = ref<ErrorCodeFull>();
const form = reactive<FormState>({
  Code: '',
  Title: '',
  Description: '',
  Instructions: '',
  Group: '',
  DefaultSeverity: 'Error',
  Active: true,
});

/** True once the user typed something; from then on incoming data no longer overwrites what they entered. */
const dirty = ref(false);
/** Description, instructions and version are not in the table row — before they are loaded, saving would wipe them. */
const fullLoaded = computed(() => isNew.value || errorCode.value !== undefined);
const busy = ref(false);
const validationErrors = ref<ValidationError[]>([]);

/** Any existing code offers delete; the backend refuses codes in use and "Other", shown as an overlay. */
const canDelete = computed(() => !isNew.value);

function fillForm(code: ErrorCodeFull) {
  form.Code = code.Code;
  form.Title = code.Title;
  form.Description = code.Description;
  form.Instructions = code.Instructions;
  form.Group = code.Group ?? '';
  form.DefaultSeverity = code.DefaultSeverity;
  form.Active = code.Active;
}

/**
 * The catalog table row of this code, read straight from the host object store like the safety
 * instruction window does (a getter function does not reliably re-track a changing id).
 */
const row = computed<Record<string, unknown> | undefined>(() => (isNew.value ? undefined : store.state.objectStore?.ObjectDictionary?.[codeId.value]));

/** Fills what the table row already has, so the form is not empty while the full code is loading. */
function fillFromRow(value: Record<string, unknown>) {
  form.Code = String(value.Code ?? '');
  form.Title = String(value.Title ?? '');
  form.Group = String(value.Group ?? '');
  form.DefaultSeverity = (value.DefaultSeverity as Severity | undefined) ?? 'Error';
  form.Active = value.Active === true;
}

/**
 * The table row lacks description, instructions and version, so the full code is fetched as well.
 * If the user already edited, only those missing fields are taken over (they are disabled until now).
 */
async function loadCode() {
  if (isNew.value) {
    return;
  }
  const requestedId = codeId.value;
  const response = await sendRequest<IFuncResponseGetErrorCodes>({ ID: MESSAGE_ID.EMT, funcGetErrorCodes: '', RequestId: '' });
  if (requestedId !== codeId.value) {
    return;
  }
  const found = response.Successful === true ? (response.ErrorCodes ?? []).find((code) => code.ErrorCodeId === requestedId) : undefined;
  if (found === undefined) {
    return;
  }
  errorCode.value = found;
  if (dirty.value) {
    form.Description = found.Description;
    form.Instructions = found.Instructions;
  } else {
    fillForm(found);
  }
}

/** Shows the row right away, then loads the full code. */
function open() {
  if (row.value !== undefined) {
    fillFromRow(row.value);
  }
  void loadCode();
}

function close() {
  getEventBus().emit(WEBAPPLICATION_EVENTS.EVENT_CLOSE_ALL_ADAPTIVE_WINDOWS, { Position: 'right' });
}

function fieldError(field: string): string {
  const found = validationErrors.value.find((e) => e.Field === field);
  return found === undefined ? '' : translate(found.MessageKey);
}

const severityOptions = computed(() => SEVERITIES.map((severity) => ({ value: severity, name: translate('EMT_SEVERITY_' + severity) })));

/** Every user edit goes through these setters, so only real edits mark the form dirty (filling it from data does not). */
function setField(field: TextField, value: unknown) {
  form[field] = String(value ?? '');
  dirty.value = true;
}

/** Only one of the severities is taken over: a select that is not searchable still hands typed text to the model. */
function setSeverity(value: unknown) {
  if (!(SEVERITIES as readonly unknown[]).includes(value)) {
    return;
  }
  form.DefaultSeverity = value as Severity;
  dirty.value = true;
}

function setActive(value: boolean) {
  form.Active = value;
  dirty.value = true;
}

async function save() {
  if (busy.value) {
    return;
  }
  validationErrors.value = [];

  const missing: ValidationError[] = [];
  if (form.Title.trim() === '') {
    missing.push({ Field: 'Title', MessageKey: 'EMT_VALIDATION_REQUIRED' });
  }
  if (missing.length > 0) {
    validationErrors.value = missing;
    return;
  }

  busy.value = true;
  workstationFailures.value = [];
  const response = await sendRequest<IFuncResponseSaveErrorCode>({
    ID: MESSAGE_ID.EMT,
    funcSaveErrorCode: '',
    ErrorCodeId: isNew.value ? null : codeId.value,
    ExpectedVersion: errorCode.value?.Version ?? null,
    // ignored by the backend: a new error code gets its code from the IdManager, an existing one keeps its code
    Code: form.Code.trim(),
    Title: form.Title.trim(),
    Description: form.Description.trim(),
    Instructions: form.Instructions.trim(),
    Group: form.Group.trim() === '' ? null : form.Group.trim(),
    DefaultSeverity: form.DefaultSeverity,
    Active: form.Active,
  });

  if (response.Successful !== true) {
    busy.value = false;
    validationErrors.value = response.ValidationErrors ?? [];
    return;
  }

  // The code is saved; now add it to the picked workstations (the workstation holds the assignment, same request as its own form).
  const savedId = isNew.value ? response.ErrorCode?.ErrorCodeId : codeId.value;
  const failures = workstationSectionVisible.value && canEditWorkstations.value && savedId !== undefined && addedWorkstationIds.value.length > 0 ? await addCodeToPicked(savedId) : [];
  busy.value = false;

  if (failures.length === 0) {
    close();
    return;
  }
  // Stay open on the saved code (so a new code is not created twice) and say which workstations did not take it.
  if (savedId !== undefined) {
    createdId.value = props.errorCodeId ? '' : savedId;
  }
  workstationFailures.value = failures;
  void loadCode();
}

/** Confirmation and the backend's refusal are shown as overlays; the window closes once the code is gone. */
function remove() {
  if (isNew.value || busy.value) {
    return;
  }
  confirmDelete.askDeleteErrorCode(codeId.value, close);
}

onMounted(open);

/** Another session changed this code: take it over unless the user is editing (its version changed too). */
watch(
  row,
  (value) => {
    if (value === undefined || dirty.value || busy.value) {
      return;
    }
    fillFromRow(value);
    void loadCode();
  },
  { deep: true },
);

/** The window may stay open while another row is picked; then it shows that code instead. */
watch(
  () => props.errorCodeId,
  () => {
    errorCode.value = undefined;
    createdId.value = '';
    workstationFailures.value = [];
    fillForm({ Code: '', DefaultSeverity: 'Error', Active: true } as ErrorCodeFull);
    validationErrors.value = [];
    dirty.value = false;
    open();
  },
);
</script>

<style scoped>
/*
 * The panel body of the right sheet has its own padding (8px). As in the editors of statistics (feat/apply-new-control-component):
 * the editor fills the height of the panel, the fields scroll by themselves and the buttons stay at the bottom.
 */
.emt-editor,
.emt-editor__form {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-height: 0;
}
.emt-editor__fields {
  flex: 1;
  overflow-y: auto;
  scrollbar-width: none;
  padding-bottom: 8px;
}
/* FlexCheckbox fills a checked box with --primary-dark-100, which WebApplication does not declare
   (only the demo host and the visualization module do), so the tick rendered white on white.
   Same fix as instructions' ReportAreasFilterWindow: the checkbox's own rules with a fallback. */
.emt-editor :deep(.el-checkbox__input.is-checked .el-checkbox__inner),
.emt-editor :deep(.el-checkbox__input.is-indeterminate .el-checkbox__inner) {
  background-color: var(--primary-dark-100, #343437);
  border-color: var(--primary-dark-100, #343437);
}
.emt-editor :deep(.el-checkbox__input.is-focus .el-checkbox__inner) {
  border-color: var(--primary-dark-100, #343437);
}
/* The checkbox mixes its hover fill from --primary-dark-100 too; without the variable that fill is transparent and wins over the
   rules above (more specific), so the tick vanished while the pointer stayed on it. Same fallback, more specific. */
.emt-editor :deep(.el-checkbox:not(.is-disabled):hover .el-checkbox__input.is-checked .el-checkbox__inner),
.emt-editor :deep(.el-checkbox:not(.is-disabled):hover .el-checkbox__input.is-indeterminate .el-checkbox__inner) {
  background-color: var(--primary-dark-100, #343437);
  border-color: var(--primary-dark-100, #343437);
}
.emt-field {
  display: flex;
  flex-direction: column;
  margin-bottom: 0.75rem;
}

.emt-workstations {
  margin-bottom: 0.75rem;
}
.emt-hint {
  color: var(--gray-dark);
  font-size: 0.8em;
  margin-top: 0.25rem;
}

.emt-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px;
  background: var(--background-container);
  position: sticky;
  bottom: 0;
  z-index: 10;
}
</style>
