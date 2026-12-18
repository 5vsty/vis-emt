<template>
  <!-- The title (new / edit error code) is in the header of the right sheet: headerTitle of the opener (CatalogPage). -->
  <!-- SPIKE: only the controls of ai-controls, no own styles (layout = FlexStack, label above the field = FlexLabel, error = FlexCallout). -->
  <section :aria-label="$translate('EMT_CODE_EDITOR')">
    <form @submit.prevent="save">
      <FlexStack gap="m">
        <!-- The code is given by the backend (IdManager) when the error code is created and never changes after that: a read-only field says so (it still takes the focus and is read out). -->
        <FlexStack gap="xs">
          <FlexLabel :for="ids.code" :text="$translate('EMT_COL_ERROR_CODE')" block />
          <FlexInput :id="ids.code" :model-value="isNew ? $translate('EMT_CODE_AUTO') : form.Code" :readonly="true" :aria-describedby="isNew ? `${ids.code}-hint` : undefined" />
          <p v-if="isNew" :id="`${ids.code}-hint`">{{ $translate('EMT_CODE_GENERATED') }}</p>
        </FlexStack>

        <!-- The clear button of the field is off: its name is a text of the control that exists in English only. -->
        <FlexStack gap="xs">
          <FlexLabel :for="ids.title" :text="$translate('EMT_COL_TITLE')" block>
            <template #suffix><span aria-hidden="true">*</span></template>
          </FlexLabel>
          <FlexInput :id="ids.title" :model-value="form.Title" :required="true" :disabled="busy" :clearable="false" :invalid="fieldError('Title') !== ''" @update:model-value="setField('Title', $event)" />
          <FlexCallout v-if="fieldError('Title') !== ''" tone="error" icon="icon-warning">{{ fieldError('Title') }}</FlexCallout>
        </FlexStack>

        <FlexStack gap="xs">
          <FlexLabel :for="ids.description" :text="$translate('EMT_DESCRIPTION')" block />
          <FlexInput :id="ids.description" type="textarea" :rows="3" :model-value="form.Description" :disabled="busy || !fullLoaded" :aria-describedby="`${ids.description}-hint`" @update:model-value="setField('Description', $event)" />
          <p :id="`${ids.description}-hint`">{{ $translate('EMT_DESCRIPTION_HINT') }}</p>
        </FlexStack>

        <!-- Instructions and group are not offered any more (one text for the operator is enough, nobody could say what the group is for);
           what an existing error code already has in them is kept when it is saved. -->
        <!-- The severities stay in their order (Info, Warning, Error, Critical) and one of them is always chosen. -->
        <FlexStack gap="xs">
          <FlexLabel :for="ids.severity" :text="$translate('EMT_COL_SEVERITY')" block />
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
        </FlexStack>

        <FlexCheckbox :id="ids.active" :model-value="form.Active" :label="$translate('EMT_COL_ACTIVE')" :disabled="busy" @update:model-value="setActive($event)" />

        <!--
          Workstations that use this code (read from the workstation data): a select of @fsdev/input whose flyout holds a filter field
          and a FlexMultiselectList. When this form is saved, a newly ticked workstation gets the code and an unticked one loses it.
        -->
        <FlexBox v-if="workstationSectionVisible" :label="$translate('WORKSTATION_CODE_SECTION')">
          <FlexStack gap="xs">
            <FlexLabel :for="ids.workstations" :text="$translate('WORKSTATION_CODE_SELECT')" block />
            <FlexInput
              :id="ids.workstations"
              type="select"
              :model-value="selectedWorkstations"
              :display-value="workstationsDisplay"
              :label="$translate('WORKSTATION_CODE_SELECT')"
              :disabled="busy || !canEditWorkstations || !form.Active"
              :aria-describedby="`${ids.workstations}-hint`"
              @update:model-value="setWorkstations($event)"
            >
              <template #flyout="{ value, setValue }">
                <FlexInput type="search" size="m" :label="$translate('WORKSTATION_CODE_SELECT')" :model-value="workstationFilter.query.value" @update:model-value="workstationFilter.setQuery($event)" />
                <!-- FEATURE-2026-007: a workstation linked to a template is shown but locked (BR-18); setWorkstations keeps its state. -->
                <FlexMultiselectList :options="workstationFilter.visibleOptions.value" :model-value="workstationFilter.visibleSelected(value)" :item-props="workstationRowProps" @update:model-value="setValue(workstationFilter.merge(value, $event))" />
              </template>
            </FlexInput>
            <p :id="`${ids.workstations}-hint`">{{ $translate('WORKSTATION_CODE_ADD_HINT') }}</p>
            <FlexCallout v-if="workstationFailureText !== ''" tone="error" icon="icon-warning">{{ workstationFailureText }}</FlexCallout>
          </FlexStack>
        </FlexBox>

        <FlexStack direction="row" gap="s" wrap>
          <FlexButton type="Primary" size="M" icon-type="icon-floppy-o" :text="$translate(isNew ? 'EMT_CREATE' : 'EMT_SAVE')" :state="busy || !fullLoaded ? 'Disabled' : 'Default'" :handle-click="save" />
          <FlexButton v-if="canDelete" type="Secondary" size="M" icon-type="icon-trash" :text="$translate('EMT_DELETE')" :state="busy ? 'Disabled' : 'Default'" :handle-click="remove" />
          <FlexButton type="Secondary" size="M" icon-type="icon-cross" :text="$translate('EMT_CANCEL')" :handle-click="close" />
        </FlexStack>
      </FlexStack>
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
import { FlexInput, FlexMultiselectList } from '@fsdev/input';
import { FlexCheckbox } from '@fsdev/checkbox';
import { FlexModal } from '@fsdev/overlay';
import { v4 as uuidv4 } from 'uuid';
import { FlexStack } from '@fsdev/base';
import { FlexLabel } from '@fsdev/label';
import { FlexBox } from '@fsdev/box';
import { FlexCallout } from '@fsdev/callout';
import { useErrorCodeWorkstations, type WorkstationSaveFailure } from '@/workstations/useErrorCodeWorkstations';
import { useMultiselectFilter } from '@/composables/useMultiselectFilter';
// FlexCheckbox draws an element-plus ElCheckbox but ships none of its CSS (no box, no tick without it);
// each plugin injects the element-plus CSS it needs, as in instructions' ReportAreasFilterWindow.
import 'element-plus/es/components/checkbox/style/css';
import { getEventBus } from '@fsdev/eventbus/eventBus.js';
import { MESSAGE_ID, SEVERITIES, STORE_KEY, WEBAPPLICATION_EVENTS } from '@/constants';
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
const ids = {
  code: `${idPrefix}-code`,
  title: `${idPrefix}-title`,
  description: `${idPrefix}-description`,
  severity: `${idPrefix}-severity`,
  active: `${idPrefix}-active`,
  workstations: `${idPrefix}-workstations`,
};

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
  hasChanges: workstationsChanged,
  isLocked: isWorkstationLocked,
  setSelected: setWorkstations,
  saveWorkstations,
} = useErrorCodeWorkstations(
  codeId,
  () => translate('WORKSTATION_ERROR_CODE_INACTIVE'),
  (templateName) => translate('WORKSTATION_CODE_BY_TEMPLATE').replace('%name%', templateName),
);
/** Locks the look of a workstation linked to a template (as the locked rows of the workstation window); FlexMultiselectList has no disabled option. */
function workstationRowProps(option: { value: unknown }): Record<string, unknown> {
  return isWorkstationLocked(String(option.value)) ? { 'aria-disabled': true, style: { opacity: 0.4, cursor: 'not-allowed' } } : {};
}
/** Filter of the workstation flyout: matches the workstation code. */
const workstationFilter = useMultiselectFilter(workstationChoices);
/** Text of the closed workstation field; empty shows the placeholder of the field. */
const workstationsDisplay = computed(() =>
  selectedWorkstations.value.map((id) => workstationChoices.value.find((choice) => choice.value === id)?.name ?? id).join(', '),
);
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
 * SPIKE table 8: the catalog table no longer fills the host object store (no ObjectDictionary row), so the editor follows the
 * funcErrorCodesChanged pushes (codesVersion) instead of the table row.
 */
const codesVersion = computed(() => store.getters[`${STORE_KEY}/getCodesVersion`] as number | undefined);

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

/** Loads the full code (there is no table row to show before it arrives). */
function open() {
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

  // The code is saved; now add it to the newly picked workstations and take it off the unpicked ones
  // (the workstation holds the assignment, same request as its own form).
  const savedId = isNew.value ? response.ErrorCode?.ErrorCodeId : codeId.value;
  const failures = workstationSectionVisible.value && canEditWorkstations.value && savedId !== undefined && workstationsChanged.value ? await saveWorkstations(savedId) : [];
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
watch(codesVersion, () => {
  if (isNew.value || dirty.value || busy.value) {
    return;
  }
  void loadCode();
});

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
