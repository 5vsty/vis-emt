<template>
  <!-- The title (new workstation / workstation) is in the header of the right sheet: headerTitle of the opener (hostEvents.openWorkstationWindow). -->
  <section class="ws-window" :aria-label="title">
    <FlexEmptyState v-if="!canRead" variant="empty" icon="icon-warning" :title="translate('WORKSTATION_NO_PERMISSION')" message="" />
    <FlexEmptyState v-else-if="loadState === 'loading'" variant="loading" :title="translate('WORKSTATION_LOADING')" />
    <FlexEmptyState v-else-if="loadState === 'error'" variant="error" :title="translate(loadErrorKey)" message="" :retry-label="translate('WORKSTATION_RETRY')" @retry="reload" />
    <FlexEmptyState v-else-if="loadState !== 'loaded'" variant="empty" icon="icon-warning" :title="translate(loadErrorKey)" message="" />

    <!-- As in the error code window: the sections scroll, the buttons are docked at the bottom of the right sheet. -->
    <form v-else class="ws-form" novalidate @submit.prevent="save">
      <div class="ws-body">
        <div v-if="hasNotices" class="ws-notices">
          <!--
            Account (FEATURE-2026-006): a new EMT workstation gets its own login-only account in UserManager when it is saved
            (login = its code, the default password) with Report-Errors; shown first, right under the title.
          -->
          <FlexCallout v-if="showAccountNewHint" tone="info" icon="icon-info">{{ $translate('WORKSTATION_ACCOUNT_NEW_HINT') }}</FlexCallout>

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

        <!--
          General: code, type, name, location, description, account and, last, active. Template and error codes are in the section
          "EMT configuration" below. Labels on the left, fields on the right, size s as in the error code window.
        -->
        <FlexBox :label="$translate('WORKSTATION_SECTION_GENERAL')">
          <!-- Edit / create: the form fields. -->
          <div v-if="editable" class="ws-fields">
            <!-- Code: never typed and hidden while creating; a new workstation gets the next number of the IdManager series WS when it is saved. -->
            <EmtField v-if="!isNew" :id="ids.code" inline size="s" :label="$translate('WORKSTATION_CODE')" :error="fieldError('Code')">
              <template #default="{ describedBy }">
                <FlexInput :id="ids.code" size="s" :model-value="form.Code" :readonly="true" :invalid="fieldError('Code') !== ''" :aria-describedby="describedBy" />
              </template>
            </EmtField>

            <!--
              Type (FEATURE-2026-007, ADR-01): exactly one, chosen when the workstation is created (EMT to start with) and fixed after that.
              The plain dropdown of @fsdev/input (user, 2026-12-17): the 4 types in their fixed order, no filter. Choosable while creating
              only; an existing workstation shows the same dropdown disabled. Only EMT has error codes, a template and an account.
            -->
            <EmtField :id="ids.type" inline size="s" :required="isNew" :label="$translate('WORKSTATION_TYPE')" :error="fieldError('Type')">
              <template #default="{ describedBy }">
                <FlexInput
                  :id="ids.type"
                  type="select"
                  size="s"
                  :model-value="form.Type"
                  :options="typeOptions"
                  :searchable="false"
                  :sort-options="false"
                  :allow-empty="false"
                  :required="isNew"
                  :label="$translate('WORKSTATION_TYPE')"
                  :disabled="busy || !isNew"
                  :invalid="fieldError('Type') !== ''"
                  :aria-describedby="describedBy"
                  @update:model-value="setType($event)"
                />
              </template>
            </EmtField>

            <!-- Name: free text, optional. The clear button of the field is off: its name is a text of the control that exists in English only. -->
            <EmtField :id="ids.name" inline size="s" :label="$translate('WORKSTATION_NAME')" :error="fieldError('Name')">
              <template #default="{ describedBy }">
                <FlexInput :id="ids.name" size="s" :model-value="form.Name" :disabled="busy" :clearable="false" :invalid="fieldError('Name') !== ''" :aria-describedby="describedBy" @update:model-value="setText('Name', $event)" />
              </template>
            </EmtField>

            <!--
              Location of the GroupManager catalog, as the assignment of DeviceManager: searchable, optional, can be cleared.
              A stored id that is no longer listed shows empty and is kept. Without the catalog the field is disabled and the id is sent back unchanged.
            -->
            <EmtField :id="ids.locationId" inline size="s" :label="$translate('WORKSTATION_LOCATION')" :error="fieldError('LocationId')" :hint="locationHint">
              <template #default="{ describedBy }">
                <FlexInput
                  :id="ids.locationId"
                  type="select"
                  size="s"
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
            <EmtField :id="ids.description" inline size="s" :label="$translate('WORKSTATION_DESCRIPTION')" :error="fieldError('Description')">
              <template #default="{ describedBy }">
                <FlexInput
                  :id="ids.description"
                  type="textarea"
                  size="s"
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
              Account (FEATURE-2026-006): only an EMT workstation has one (FEATURE-2026-007, ADR-05). No user is picked any more. A new
              workstation only says so in the notices on top; a saved one shows its account read-only (password and removal in UserManager).
              Without account: the notice above offers to create it.
            -->
            <EmtField v-if="isEmt && !isNew" :id="ids.user" inline size="s" :label="$translate('WORKSTATION_ACCOUNT')" :error="fieldError('CurrentUserId')">
              <template #default="{ describedBy }">
                <FlexInput :id="ids.user" size="s" :model-value="accountText" :disabled="true" :invalid="fieldError('CurrentUserId') !== ''" :aria-describedby="describedBy" />
              </template>
            </EmtField>

            <!--
              Active, last field of the section, as in the error code window: the label in the label column on the left, the box in the field column
              on the right. The box has no text of its own; the label of the row names it (for = id of the native input) and a click on it toggles the box.
            -->
            <EmtField :id="ids.active" inline size="s" :label="$translate('WORKSTATION_ACTIVE')">
              <div class="ws-check">
                <FlexCheckbox :id="ids.active" :model-value="form.Active" :disabled="busy" @update:model-value="setActive($event)" />
              </div>
            </EmtField>
          </div>

          <!-- Read-only (no Edit permission, or removed): the facts as rows, like the error detail window. -->
          <div v-else class="ws-rows">
            <FlexDetailPropertyRow :label="$translate('WORKSTATION_CODE')" :value="form.Code" />
            <FlexDetailPropertyRow :label="$translate('WORKSTATION_TYPE')" :value="typeText" />
            <FlexDetailPropertyRow :label="$translate('WORKSTATION_NAME')" :value="form.Name" />
            <FlexDetailPropertyRow :label="$translate('WORKSTATION_LOCATION')" :value="locationNameText" />
            <!-- Without a text the slot is left out, so that the row shows a dash. -->
            <FlexDetailPropertyRow :label="$translate('WORKSTATION_DESCRIPTION')">
              <template v-if="form.Description !== ''" #value
                ><span class="ws-pre">{{ form.Description }}</span></template
              >
            </FlexDetailPropertyRow>
            <FlexDetailPropertyRow v-if="isEmt" :label="$translate('WORKSTATION_ACCOUNT')" :value="accountText" />
            <FlexDetailPropertyRow :label="$translate('WORKSTATION_COL_ACTIVE')">
              <template #value><FlexTag :tone="form.Active ? 'success' : 'neutral'" :text="$translate(form.Active ? 'WORKSTATION_ACTIVE' : 'WORKSTATION_INACTIVE')" /></template>
            </FlexDetailPropertyRow>
          </div>
        </FlexBox>

        <!-- EMT configuration: template and error codes, only an EMT workstation has them (FEATURE-2026-007, ADR-05). -->
        <FlexBox v-if="isEmt" :label="$translate('WORKSTATION_SECTION_EMT_CONFIG')">
          <div v-if="editable" class="ws-fields">
            <!--
                Template of error codes (ADR-07): "No template" (own codes) or one template, "Name (number of codes)". A select of @fsdev/input
                whose flyout holds a filter field and a FlexList (one choice). The list is loaded again whenever the field gets the focus (FR-17).
                Linking or unlinking ("No template": the codes shown stay as own codes, BR-10) only changes the form; it is saved with Save (BR-14).
                With Edit-Workstations every template row has two icon buttons (user, 2026-12-17): update (name and error codes, in the dialog
                below) and delete. Clicks in the slot `actions` of FlexList never choose the row. Without a list the field is off; the form still saves (EX-08).
                The icon button next to the filter adds a template (name and error codes, same dialog).
              -->
            <EmtField :id="ids.template" inline size="s" :label="$translate('WORKSTATION_TEMPLATE')" :error="templateError" :hint="templateHint">
              <template #default="{ describedBy }">
                <FlexInput
                  :id="ids.template"
                  type="select"
                  size="s"
                  :model-value="form.TemplateId ?? ''"
                  :display-value="templateDisplay"
                  :label="$translate('WORKSTATION_TEMPLATE')"
                  :title="templatesUnavailable ? $translate('WORKSTATION_TEMPLATES_NOT_LOADED') : undefined"
                  :disabled="templateFieldDisabled"
                  :invalid="templateError !== ''"
                  :aria-describedby="describedBy"
                  @focus="refreshTemplates"
                  @update:model-value="selectTemplate($event)"
                >
                  <template #flyout="{ setValue, close }">
                    <div class="ws-flyout-search">
                      <FlexInput class="ws-field-grow" type="search" size="m" :label="$translate('WORKSTATION_TEMPLATE')" :model-value="templateFilter.query.value" @update:model-value="templateFilter.setQuery($event)" />
                      <FlexButton
                        type="Transparent"
                        size="S"
                        icon-type="icon-plus"
                        :label="false"
                        :text="$translate('WORKSTATION_TEMPLATE_ADD')"
                        :aria-label="$translate('WORKSTATION_TEMPLATE_ADD')"
                        :title="$translate('WORKSTATION_TEMPLATE_ADD')"
                        :state="busy ? 'Disabled' : 'Default'"
                        :handle-click="() => runTemplateAction(close, openAddTemplate)"
                      />
                    </div>
                    <FlexList :options="templateListOptions" :model-value="form.TemplateId ?? ''" :item-props="templateRowProps(setValue, close)" @select="pickTemplate($event.value, setValue, close)">
                      <template #actions="{ option }">
                        <div v-if="canEdit && option.value !== ''" class="ws-row-actions">
                          <FlexButton
                            type="Transparent"
                            size="S"
                            icon-type="icon-pencil"
                            :label="false"
                            :text="$translate('WORKSTATION_TEMPLATE_UPDATE')"
                            :aria-label="templateActionLabel('WORKSTATION_TEMPLATE_UPDATE', option.value)"
                            :title="$translate('WORKSTATION_TEMPLATE_UPDATE')"
                            :state="busy ? 'Disabled' : 'Default'"
                            :handle-click="() => runTemplateAction(close, () => openUpdateTemplate(String(option.value)))"
                          />
                          <FlexButton
                            type="Transparent"
                            size="S"
                            icon-type="icon-trash"
                            :label="false"
                            :text="$translate('WORKSTATION_TEMPLATE_DELETE')"
                            :aria-label="templateActionLabel('WORKSTATION_TEMPLATE_DELETE', option.value)"
                            :title="$translate('WORKSTATION_TEMPLATE_DELETE')"
                            :state="busy ? 'Disabled' : 'Default'"
                            :handle-click="() => runTemplateAction(close, () => askDeleteTemplate(String(option.value)))"
                          />
                        </div>
                      </template>
                    </FlexList>
                  </template>
                </FlexInput>
              </template>
            </EmtField>

            <!--
              Error codes of the EMT catalog used at this workstation: a select of @fsdev/input whose flyout holds a filter field and a
              FlexMultiselectList ("Select all" on top). The closed field shows "N of max selected"; the chosen codes are listed under it,
              one block per code ("code – title"). The list of the flyout shows the codes chosen when it opened first; the order does not
              change while it is open, so a row does not jump away under the pointer. With a filter active, only the visible rows change;
              chosen codes that are filtered out stay chosen. At most WORKSTATION_LIMITS.ERROR_CODES_MAX codes: then the other rows are
              locked; "Select all" is only there when the whole list fits into the limit.
              FEATURE-2026-007: linked to a template, the field shows the codes of the template read-only (they are changed with "Update
              template" in the Template list) and the blocks have no cross. Own codes: under the blocks a note and "Save as template".
            -->
            <EmtField :id="ids.errorCodes" inline size="s" :label="$translate('WORKSTATION_ERROR_CODES')" :error="errorCodesError" :hint="errorCodesHint">
              <template #default="{ describedBy }">
                <FlexInput
                  :id="ids.errorCodes"
                  type="select"
                  size="s"
                  :model-value="form.ErrorCodeIds"
                  :display-value="errorCodesDisplay"
                  :label="$translate('WORKSTATION_ERROR_CODES')"
                  :placeholder="$translate('WORKSTATION_ERROR_CODES_PLACEHOLDER')"
                  :disabled="optionsDisabled"
                  :readonly="errorCodesReadonly"
                  :invalid="errorCodesError !== ''"
                  :aria-describedby="joinIds(describedBy, showSaveAsTemplate ? ids.errorCodesNote : undefined)"
                  @update:model-value="setErrorCodes($event)"
                >
                  <template #flyout="{ value, setValue }">
                    <FlexInput type="search" size="m" :label="$translate('WORKSTATION_ERROR_CODES')" :model-value="errorCodeFilter.query.value" @update:model-value="errorCodeFilter.setQuery($event)" />
                    <!-- The flyout content is only mounted while the list is open: mounting it takes the chosen codes that go on top. -->
                    <FlexMultiselectList
                      :options="errorCodeListOptions"
                      :model-value="errorCodeFilter.visibleSelected(value)"
                      :select-all="errorCodeOptions.length <= WORKSTATION_LIMITS.ERROR_CODES_MAX"
                      :item-props="errorCodeRowProps"
                      @vnode-before-mount="pinChosenErrorCodes"
                      @update:model-value="setValue(errorCodeFilter.merge(value, $event))"
                    />
                  </template>
                </FlexInput>

                <!-- The chosen codes; the cross takes one out, only while the codes can be changed (own codes, options loaded). -->
                <ul v-if="selectedErrorCodes.length > 0" class="ws-code-list" :aria-label="$translate('WORKSTATION_ERROR_CODES')">
                  <li v-for="code in selectedErrorCodes" :key="code.id" class="ws-code-item">
                    <span class="ws-code-text" :title="code.label">{{ code.label }}</span>
                    <!-- Wrapper: gives the cross the size and colour of the chevron of the field above (tokens of FlexButton). -->
                    <span v-if="errorCodesEditable" class="ws-code-remove">
                      <FlexButton
                        type="Transparent"
                        size="S"
                        icon-type="icon-cross"
                        :label="false"
                        :text="code.removeLabel"
                        :aria-label="code.removeLabel"
                        :title="code.removeLabel"
                        :state="busy ? 'Disabled' : 'Default'"
                        :handle-click="() => removeErrorCode(code.id)"
                      />
                    </span>
                  </li>
                </ul>

                <!-- Own codes: what "Save as template" does on the left, the button on the right. -->
                <div v-if="showSaveAsTemplate" class="ws-code-footer">
                  <p :id="ids.errorCodesNote" class="ws-code-note">{{ $translate('WORKSTATION_TEMPLATE_SAVE_AS_HINT') }}</p>
                  <FlexButton type="Secondary" size="M" :icon="false" :text="$translate('WORKSTATION_TEMPLATE_SAVE_AS')" :state="busy || form.ErrorCodeIds.length === 0 ? 'Disabled' : 'Default'" :handle-click="openSaveAsTemplate" />
                </div>
              </template>
            </EmtField>
          </div>

          <!-- Read-only: the template and the chosen codes as the same blocks (without cross); a removed or locked code is marked (BR-17). -->
          <div v-else class="ws-rows">
            <FlexDetailPropertyRow :label="$translate('WORKSTATION_TEMPLATE')" :value="templateText" />
            <!-- Without codes the slot is left out, so that the row shows a dash. -->
            <FlexDetailPropertyRow :label="$translate('WORKSTATION_ERROR_CODES')">
              <template v-if="selectedErrorCodes.length > 0" #value>
                <ul class="ws-code-list" :aria-label="$translate('WORKSTATION_ERROR_CODES')">
                  <li v-for="code in selectedErrorCodes" :key="code.id" class="ws-code-item">
                    <span class="ws-code-text" :title="code.label">{{ code.label }}</span>
                  </li>
                </ul>
              </template>
            </FlexDetailPropertyRow>
          </div>
        </FlexBox>

        <FlexCallout v-if="optionsState === 'error'" tone="warning" icon="icon-warning">{{ $translate('WORKSTATION_OPTIONS_UNAVAILABLE') }}</FlexCallout>

        <!--
          History (FR-09), read-only, as in DeviceManager; closed at first like the history of the error detail: a long history must not push
          the rest out of the window. Without entries the slot renders nothing, so that FlexBox disables its chevron.
        -->
        <FlexBox v-if="detail !== undefined" :label="$translate('WORKSTATION_SECTION_HISTORY')" :initial-expanded="false">
          <WorkstationHistory v-if="detail.History?.length" :histories="detail.History" />
        </FlexBox>
      </div>

      <!--
        Docked at the bottom of the right sheet, under the scrolling sections. One Save for every change incl. the position (A-46); Delete only
        in the form on the map (A-48, A-25: not in Settings). In Settings, "Change position" opens the workstation in the visualization.
      -->
      <div class="ws-footer">
        <FlexButton v-if="editable" type="Primary" size="M" icon-type="icon-floppy-o" :text="$translate(isNew ? 'WORKSTATION_CREATE' : 'WORKSTATION_SAVE')" :state="busy || removed ? 'Disabled' : 'Default'" :handle-click="save" />
        <FlexButton v-if="editable && isSettings && !noDrawing" type="Secondary" size="M" icon-type="icon-location_ico" :text="$translate('WORKSTATION_MOVE_POSITION')" :state="busy ? 'Disabled' : 'Default'" :handle-click="openInVisualization" />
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

    <!--
      FEATURE-2026-007: one dialog for a template. "Save as template…": its name. "Add template" and "Update template" (icons in the Template list): name and
      error codes (1–8, the same select as in the form). A refusal of the backend is shown in the dialog.
    -->
    <FlexModal
      as-form
      :open="nameDialog.open"
      :title="translate(NAME_DIALOG_TITLES[nameDialog.mode])"
      :submit-label="translate('WORKSTATION_SAVE')"
      :cancel-label="translate('WORKSTATION_CANCEL')"
      :loading="nameDialog.busy"
      :initial-focus="`#${ids.templateName}`"
      @submit="submitTemplateName"
      @close="closeNameDialog"
    >
      <div class="ws-dialog-body">
        <p v-if="nameDialog.mode === 'saveAs'" class="ws-dialog-description">{{ translate('WORKSTATION_TEMPLATE_SAVE_AS_DESCRIPTION') }}</p>
        <EmtField :id="ids.templateName" required :label="translate('WORKSTATION_TEMPLATE_NAME')" :error="nameDialogNameError">
          <template #default="{ describedBy }">
            <FlexInput
              :id="ids.templateName"
              :model-value="nameDialog.name"
              :required="true"
              :clearable="false"
              :label="translate('WORKSTATION_TEMPLATE_NAME')"
              :disabled="nameDialog.busy"
              :invalid="nameDialogNameError !== ''"
              :aria-describedby="describedBy"
              @update:model-value="setTemplateName($event)"
            />
          </template>
        </EmtField>
        <EmtField v-if="nameDialogHasCodes" :id="ids.templateCodes" required :label="translate('WORKSTATION_ERROR_CODES')" :error="nameDialogCodesError" :hint="nameDialogCodesHint">
          <template #default="{ describedBy }">
            <FlexInput
              :id="ids.templateCodes"
              type="select"
              :model-value="nameDialog.codes"
              :display-value="nameDialogCodesDisplay"
              :label="translate('WORKSTATION_ERROR_CODES')"
              :disabled="nameDialog.busy || optionsState !== 'loaded'"
              :invalid="nameDialogCodesError !== ''"
              :aria-describedby="describedBy"
              @update:model-value="setTemplateCodes($event)"
            >
              <template #flyout="{ value, setValue }">
                <FlexInput type="search" size="m" :label="translate('WORKSTATION_ERROR_CODES')" :model-value="dialogCodeFilter.query.value" @update:model-value="dialogCodeFilter.setQuery($event)" />
                <FlexMultiselectList
                  :options="dialogCodeFilter.visibleOptions.value"
                  :model-value="dialogCodeFilter.visibleSelected(value)"
                  :select-all="dialogCodeOptions.length <= WORKSTATION_TEMPLATE_LIMITS.ERROR_CODES_MAX"
                  :item-props="dialogCodeRowProps"
                  @update:model-value="setValue(dialogCodeFilter.merge(value, $event))"
                />
              </template>
            </FlexInput>
          </template>
        </EmtField>
        <FlexCallout v-for="text in nameDialogOtherErrors" :key="text" tone="error" icon="icon-warning">{{ text }}</FlexCallout>
      </div>
    </FlexModal>

    <!--
      FEATURE-2026-007: asks before own codes are replaced by a template, before new codes of a template and before a template is deleted
      (with N); Cancel has the focus first. After the template dialog, so that it lies above it when the update of a template asks.
    -->
    <FlexModal
      as-confirm
      :confirm-variant="templateConfirm.confirmVariant.value"
      :open="templateConfirm.open.value"
      :title="templateConfirm.title.value"
      :message="templateConfirm.message.value"
      :confirm-label="templateConfirm.confirmLabel.value"
      :cancel-label="translate('WORKSTATION_CANCEL')"
      @confirm="templateConfirm.confirm"
      @close="templateConfirm.cancel"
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
import { FlexInput, FlexList, FlexMultiselectList } from '@fsdev/input';
import { chosenFirst, useMultiselectFilter } from '@/composables/useMultiselectFilter';
import { FlexCheckbox } from '@fsdev/checkbox';
import { FlexModal } from '@fsdev/overlay';
import { FlexTag } from '@fsdev/tag';
import { v4 as uuidv4 } from 'uuid';
// FlexCheckbox draws an element-plus ElCheckbox but ships none of its CSS (same as the EMT code editor).
import 'element-plus/es/components/checkbox/style/css';
import EmtField from '@/components/EmtField.vue';
import { CATALOG } from '@/constants';
import { mapGetters } from '@/stores/storeLib';
import { useTranslate } from '@/utils/format';
import WorkstationHistory from './WorkstationHistory.vue';
import { WORKSTATION_LIMITS, WORKSTATION_MESSAGE_ID, WORKSTATION_PERMISSIONS, WORKSTATION_STORE_KEY, WORKSTATION_TEMPLATE_LIMITS, WORKSTATION_TYPE_EMT, WORKSTATION_TYPES } from '../constants';
import { provisionWorkstationAccount, type ProvisionResult } from '../account/workstationAccount';
import { useConfirmDeleteWorkstation } from '../useConfirmDeleteWorkstation';
import { useWorkstationTemplateConfirm } from '../useWorkstationTemplateConfirm';
import { useWorkstationTemplates, type WorkstationTemplateChange } from '../useWorkstationTemplates';
import { closeWorkstationWindows, requestHallCatalog } from '../hostEvents';
import { getPositionValidity, samePosition } from '../position';
import { newWorkstationToken, sendWorkstationRequest } from '../requests';
import { useWorkstationPermission } from '../useWorkstationPermission';
import { setPendingMarker } from '../markerProvider';
import { changePosition, isPickingPosition, onFormPositionPicked, openWorkstationModeOnMap } from '../viewMode/workstationModeController';
import type { IFuncResponseCreateWorkstation, IFuncResponseGetWorkstation, IFuncResponseGetWorkstationOptions, IFuncResponseUpdateWorkstation, IFuncWorkstationChanged, WorkstationResponse } from '../messages';
import type {
  HallCatalog,
  WorkstationDetail,
  WorkstationErrorCodeOption,
  WorkstationFormState,
  WorkstationLocationOption,
  WorkstationPosition,
  WorkstationSummary,
  WorkstationTemplate,
  WorkstationUserOption,
  WorkstationValidationError,
  WorkstationWindowContext,
} from '../types';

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
const templateConfirm = useWorkstationTemplateConfirm();
const templates = useWorkstationTemplates();

const canRead = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.READ);
const canCreate = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.CREATE);
const canEdit = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.EDIT);
const canDelete = useWorkstationPermission(WORKSTATION_PERMISSIONS.PERMISSIONS.DELETE);

const { getCatalog, getLastChanged, getWorkstations } = mapGetters<{
  getCatalog: ComputedRef<HallCatalog | null>;
  getLastChanged: ComputedRef<IFuncWorkstationChanged | null>;
  getWorkstations: ComputedRef<WorkstationSummary[]>;
}>(WORKSTATION_STORE_KEY);

/** Ids of the fields: the labels and the error lines refer to them. */
const idPrefix = `ws-${uuidv4()}`;
const ids = {
  code: `${idPrefix}-code`,
  type: `${idPrefix}-type`,
  template: `${idPrefix}-template`,
  templateName: `${idPrefix}-template-name`,
  templateCodes: `${idPrefix}-template-codes`,
  name: `${idPrefix}-name`,
  locationId: `${idPrefix}-location-id`,
  description: `${idPrefix}-description`,
  active: `${idPrefix}-active`,
  errorCodes: `${idPrefix}-error-codes`,
  errorCodesNote: `${idPrefix}-error-codes-note`,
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
  return { Code: '', Type: WORKSTATION_TYPE_EMT, TemplateId: null, Name: '', Active: true, ErrorCodeIds: [], CurrentUserId: '', LocationId: null, Position: null, Description: '' };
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
/**
 * "Other" cannot be chosen: the report page offers it at every workstation anyway. Stored before, it is left out here too, so that it does not
 * count towards the limit unseen; the next save of the codes takes it off.
 */
function withoutOtherCode(codeIds: string[]): string[] {
  return codeIds.filter((id) => id !== CATALOG.OTHER_CODE_ID);
}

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
    errorCodeChoices.value = (response.ErrorCodes ?? []).filter((code) => code.ErrorCodeId !== CATALOG.OTHER_CODE_ID);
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

/** Linked to a template: the codes follow it and are read-only (BR-09), until the template is removed ("No template"). */
const errorCodesReadonly = computed(() => form.TemplateId !== null);

/**
 * Active codes, plus the ones given in `kept` (a deactivated or removed code stays visible until it is taken out, BR-17). Used by the
 * error code field of the form and by the one of the template dialog.
 */
function errorCodeOptionsFor(keptIds: string[]): { value: string; name: string }[] {
  const kept = new Set<string>(keptIds);
  const options = errorCodeChoices.value.filter((code) => code.Active || kept.has(code.ErrorCodeId)).map((code) => ({ value: code.ErrorCodeId, name: errorCodeLabel(code) }));
  if (optionsState.value === 'loaded') {
    for (const id of kept) {
      if (!errorCodeChoices.value.some((code) => code.ErrorCodeId === id)) {
        options.push({ value: id, name: translate('WORKSTATION_ERROR_CODE_REMOVED') });
      }
    }
  }
  return options;
}

const errorCodeOptions = computed(() => errorCodeOptionsFor(form.ErrorCodeIds));

function errorCodesTextOf(codeIds: string[]): string {
  if (codeIds.length === 0) {
    return '-';
  }
  return codeIds
    .map((id) => {
      const code = errorCodeChoices.value.find((choice) => choice.ErrorCodeId === id);
      return code !== undefined ? errorCodeLabel(code) : translate('WORKSTATION_ERROR_CODE_REMOVED');
    })
    .join(', ');
}

/** Text of the closed error code field: "N of max selected" (the codes are listed under it); empty shows the placeholder of the field. */
const errorCodesDisplay = computed(() => (form.ErrorCodeIds.length === 0 ? '' : translate('WORKSTATION_ERROR_CODES_SELECTED').replace('%count%', String(form.ErrorCodeIds.length)).replace('%max%', String(WORKSTATION_LIMITS.ERROR_CODES_MAX))));

/** Filter of the error code flyout: matches the shown name (code and title). */
const errorCodeFilter = useMultiselectFilter(errorCodeOptions);

/** The codes chosen when the list opened: they go on top, the order then stays while the list is open. */
const pinnedErrorCodeIds = ref<string[]>([]);

function pinChosenErrorCodes() {
  pinnedErrorCodeIds.value = [...form.ErrorCodeIds];
}

const errorCodeListOptions = computed(() => chosenFirst(errorCodeFilter.visibleOptions.value, pinnedErrorCodeIds.value));

/** The codes can be changed here: own codes (not linked to a template) and the options are loaded. */
const errorCodesEditable = computed(() => !errorCodesReadonly.value && optionsState.value === 'loaded');

interface SelectedErrorCode {
  id: string;
  /** "Code – title", with (inactive) for a deactivated code; a code no longer in the catalog says so (BR-17). */
  label: string;
  /** Name of the cross: "Remove error code <code>". */
  removeLabel: string;
}

/** The chosen codes under the field, in the order of the form; none until the options are loaded (the labels come from them). */
const selectedErrorCodes = computed<SelectedErrorCode[]>(() => {
  if (optionsState.value !== 'loaded') {
    return [];
  }
  return form.ErrorCodeIds.map((id) => {
    const code = errorCodeChoices.value.find((choice) => choice.ErrorCodeId === id);
    const removed = translate('WORKSTATION_ERROR_CODE_REMOVED');
    return {
      id,
      label: code !== undefined ? errorCodeLabel(code) : removed,
      removeLabel: translate('WORKSTATION_ERROR_CODE_REMOVE').replace('%code%', code !== undefined ? code.Code : removed),
    };
  });
});

/** Own codes and a template list to save into: the note and "Save as template" under the chosen codes. */
const showSaveAsTemplate = computed(() => form.TemplateId === null && !templatesUnavailable.value);

/** Ids for aria-describedby; the missing ones are left out. */
function joinIds(...idList: (string | undefined)[]): string | undefined {
  const joined = idList.filter((id) => id !== undefined && id !== '').join(' ');
  return joined === '' ? undefined : joined;
}

/** The cross of a chosen code: takes the code out (own codes only, as in the list). */
function removeErrorCode(id: string) {
  if (busy.value || !errorCodesEditable.value) {
    return;
  }
  setErrorCodes(form.ErrorCodeIds.filter((codeId) => codeId !== id));
}

/** Linked: which template the codes come from. Own codes: the count is in the field, the note sits next to "Save as template". */
const errorCodesHint = computed(() => (errorCodesReadonly.value ? translate('WORKSTATION_TEMPLATE_LINKED_HINT').replace('%name%', currentTemplateName.value) : ''));

const errorCodesError = computed(() => fieldError('ErrorCodeIds'));

/** Locks the look of the rows that cannot be added any more; FlexMultiselectList has no disabled option, the setter refuses the click. */
function lockedRowProps(chosen: string[], limit: number, option: { value: unknown }): Record<string, unknown> {
  const locked = chosen.length >= limit && !chosen.includes(String(option.value));
  return locked ? { 'aria-disabled': true, style: { opacity: 0.4, cursor: 'not-allowed' } } : {};
}

function errorCodeRowProps(option: { value: unknown }): Record<string, unknown> {
  return lockedRowProps(form.ErrorCodeIds, WORKSTATION_LIMITS.ERROR_CODES_MAX, option);
}

/** The new codes, or null when they would go beyond the limit; taking codes out always works (also above the limit from before). */
function limitedCodes(value: unknown, current: string[], limit: number): string[] | null {
  const codeIds = Array.isArray(value) ? value.map((id) => String(id)) : [];
  return codeIds.length > limit && codeIds.length >= current.length ? null : codeIds;
}

function setErrorCodes(value: unknown) {
  // linked: the codes are the template's (the field is read-only too)
  if (form.TemplateId !== null) {
    return;
  }
  const codeIds = limitedCodes(value, form.ErrorCodeIds, WORKSTATION_LIMITS.ERROR_CODES_MAX);
  if (codeIds === null) {
    return;
  }
  form.ErrorCodeIds = codeIds;
  validationErrors.value = validationErrors.value.filter((error) => error.Field !== 'ErrorCodeIds');
  dirty.value = true;
}

/* ---------------- type (FEATURE-2026-007) ---------------- */

/** Only EMT has error codes, a template and an account (ADR-05); a cleared type of a new workstation has none of them either. */
const isEmt = computed(() => form.Type === WORKSTATION_TYPE_EMT);

/** The 4 types in their fixed order, named in the language of the user (FR-02); a stored type this version does not know is added as it is. */
const typeOptions = computed(() => {
  const options = WORKSTATION_TYPES.map((type) => ({ value: type as string, name: translate(`WORKSTATION_TYPE_${type}`) }));
  if (form.Type !== '' && !options.some((option) => option.value === form.Type)) {
    options.push({ value: form.Type, name: form.Type });
  }
  return options;
});

/** Name of the type; a type this version does not know yet is shown as it is. */
const typeText = computed(() => (form.Type === '' ? '' : translate(`WORKSTATION_TYPE_${form.Type}`, form.Type)));

/**
 * Only while creating (BR-04). Only one of the types or '' is taken: the input of a select that is not searchable is not read-only and
 * still hands typed text to the model (@fsdev/input 2.0.1). Another type than EMT hides error codes, template and account; what was chosen
 * there is not sent (EX-19).
 */
function setType(value: unknown) {
  if (!isNew.value) {
    return;
  }
  const next = value === null || value === undefined ? '' : String(value);
  if (next !== '' && !(WORKSTATION_TYPES as readonly string[]).includes(next)) {
    return;
  }
  if (next === form.Type) {
    return;
  }
  form.Type = next;
  validationErrors.value = validationErrors.value.filter((error) => error.Field !== 'Type');
  dirty.value = true;
}

/* ---------------- template (FEATURE-2026-007, ADR-07) ---------------- */

const templatesUnavailable = computed(() => templates.state.value === 'error');

const templateFieldDisabled = computed(() => busy.value || templates.state.value !== 'loaded');

/**
 * Name of the linked template, kept for when the list does not have it (not loaded, or the template left it): from the loaded record, the
 * last push, a link made here or a rename done here.
 */
const templateNameFallback = ref('');

/** Name of the linked template: from the list when it has it, else the last name known ('' = none). */
const currentTemplateName = computed(() => templates.find(form.TemplateId)?.Name ?? templateNameFallback.value);

/** Read-only row: the name, '' (dash) without template. */
const templateText = computed(() => (form.TemplateId === null ? '' : currentTemplateName.value));

/** "No template" first, then the templates by name; a linked template the list lacks stays shown. */
const templateOptions = computed(() => {
  const options = [{ value: '', name: translate('WORKSTATION_TEMPLATE_NONE') }, ...templates.templates.value.map((template) => ({ value: template.TemplateId, name: template.Name }))];
  if (form.TemplateId !== null && templates.find(form.TemplateId) === undefined) {
    const name = currentTemplateName.value;
    options.push({ value: form.TemplateId, name: name !== '' ? name : translate('WORKSTATION_TEMPLATE_NOT_FOUND') });
  }
  return options;
});

/** Text of the closed Template field (the slot `flyout` shows a string value as it is, so the name is given). */
const templateDisplay = computed(() => templateOptions.value.find((option) => option.value === (form.TemplateId ?? ''))?.name ?? '');

/** Filter of the template flyout; "No template" stays on top whatever is typed. */
const templateFilter = useMultiselectFilter(computed(() => templateOptions.value.filter((option) => option.value !== '')));
const templateListOptions = computed(() => [templateOptions.value[0], ...templateFilter.visibleOptions.value]);

type FlyoutClose = (options?: { refocus?: boolean }) => void;

/** A row of the template list was chosen: hand it to the field and close the list, focus back on the field. */
function pickTemplate(value: unknown, setValue: (value: unknown) => void, close: FlyoutClose) {
  close({ refocus: true });
  setValue(value);
}

/**
 * The rows of FlexList have no keyboard handling of their own: each row is a Tab stop, Enter or Space chooses it. Keys on the icon buttons
 * of a row are theirs (they bubble up to the row).
 */
function templateRowProps(setValue: (value: unknown) => void, close: FlyoutClose) {
  return (option: { value: unknown }): Record<string, unknown> => ({
    tabindex: 0,
    'aria-current': option.value === (form.TemplateId ?? '') ? 'true' : undefined,
    onKeydown: (event: KeyboardEvent) => {
      if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        pickTemplate(option.value, setValue, close);
      }
    },
  });
}

/** Name of an icon button of a row: the action and the template ("Delete template: Packing"). */
function templateActionLabel(key: string, templateId: unknown): string {
  const name = templates.find(String(templateId))?.Name ?? '';
  return name === '' ? translate(key) : `${translate(key)}: ${name}`;
}

/** An icon button of a row: the list closes first (without focus on the field), then the dialog opens. */
function runTemplateAction(close: FlyoutClose, action: () => void) {
  close();
  action();
}

/** Error of the last template action (delete, a template that is gone); '' = none. */
const templateActionError = ref('');
const templateError = computed(() => fieldError('TemplateId') || templateActionError.value);

const templateHint = computed(() => {
  if (templatesUnavailable.value) {
    return translate('WORKSTATION_TEMPLATES_NOT_LOADED');
  }
  return '';
});

/** Loads the list again (focus of the field, FR-17, AC-25); also the retry after a list that could not be loaded. */
function refreshTemplates() {
  if (canRead.value) {
    void templates.load();
  }
}

function clearTemplateErrors() {
  validationErrors.value = validationErrors.value.filter((error) => error.Field !== 'TemplateId' && error.Field !== 'ErrorCodeIds');
  templateActionError.value = '';
}

/** The form follows the template: its codes, read-only (BR-09). Saved with Save. */
function linkTemplate(template: WorkstationTemplate) {
  form.TemplateId = template.TemplateId;
  form.ErrorCodeIds = withoutOtherCode(template.ErrorCodeIds);
  templateNameFallback.value = template.Name;
  clearTemplateErrors();
  dirty.value = true;
}

/** "No template" in the field: the codes shown become the workstation's own, free to change; saved with Save (BR-10). */
function detachTemplate() {
  if (busy.value || form.TemplateId === null) {
    return;
  }
  form.TemplateId = null;
  clearTemplateErrors();
  dirty.value = true;
}

/** Same codes, any order. */
function sameCodes(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}

/** A choice in the Template field. Own codes that are not empty and differ from the template: asked first (BR-09, EX-01). */
function selectTemplate(value: unknown) {
  const next = value === null || value === undefined || value === '' ? null : String(value);
  if (busy.value || next === form.TemplateId) {
    return;
  }
  if (next === null) {
    detachTemplate();
    return;
  }
  const template = templates.find(next);
  if (template === undefined) {
    return;
  }
  chooseTemplate(template);
}

/** Links the form to the template; own codes that are not empty and differ are asked first (BR-09, EX-01). */
function chooseTemplate(template: WorkstationTemplate) {
  if (form.TemplateId === null && form.ErrorCodeIds.length > 0 && !sameCodes(form.ErrorCodeIds, withoutOtherCode(template.ErrorCodeIds))) {
    templateConfirm.ask('replace', template.Name, form.ErrorCodeIds.length, () => linkTemplate(template));
    return;
  }
  linkTemplate(template);
}

/**
 * The template is gone (deleted elsewhere — EX-06, AC-26): the list is loaded again and a form linked to it goes back to its own codes, the
 * ones it shows, so that it can be saved again.
 */
function leaveMissingTemplate(templateId: string | null) {
  refreshTemplates();
  if (templateId !== null && form.TemplateId === templateId) {
    form.TemplateId = null;
    dirty.value = true;
  }
}

/** Text of a refused template action that is not a validation of a field. */
function templateReasonText(response: WorkstationResponse): string {
  return translate('WORKSTATION_REASON_' + (response.Reason ?? 'Internal'));
}

/** Text of a template that could not be saved (dialog of "Save as template…", "Add template", "Update template"). */
function templateSaveFailedText(response: WorkstationResponse): string {
  if (response.Reason === 'Unavailable') {
    return translate('WORKSTATION_TEMPLATE_SAVE_UNAVAILABLE');
  }
  return `${translate('WORKSTATION_TEMPLATE_FAILED')} ${templateReasonText(response)}`;
}

function isTemplateGone(response: WorkstationResponse): boolean {
  return response.Reason === 'NotFound' || (response.ValidationErrors ?? []).some((error) => error.MessageKey === 'WORKSTATION_TEMPLATE_NOT_FOUND');
}

/* Delete a template of the list (FR-12, BR-12): confirmed with the number of linked workstations; they keep their codes. */

function askDeleteTemplate(templateId: string) {
  const template = templates.find(templateId);
  if (busy.value || template === undefined || !canEdit.value) {
    return;
  }
  templateActionError.value = '';
  templateConfirm.ask('delete', template.Name, templates.countLinked(templateId), () => deleteTemplate(templateId));
}

async function deleteTemplate(templateId: string) {
  busy.value = true;
  const response = await templates.deleteTemplate(templateId);
  busy.value = false;
  if (response.Successful === true) {
    // the backend unlinked the workstations (this one too, if it is saved); the form keeps the codes it shows
    if (form.TemplateId === templateId) {
      form.TemplateId = null;
    }
    return;
  }
  if (isTemplateGone(response)) {
    leaveMissingTemplate(templateId);
    templateActionError.value = translate('WORKSTATION_TEMPLATE_NOT_FOUND');
    return;
  }
  templateActionError.value = templateReasonText(response);
}

/*
 * One dialog for a template (user, 2026-12-17): "Save as template…" (FR-09: the name, the own codes of the form) and "Update template"
 * (FR-10, FR-11: name and error codes of a template of the list). The name is checked as on the server (BR-07).
 */

interface NameDialogState {
  open: boolean;
  mode: 'saveAs' | 'add' | 'update';
  /** update: the template changed by the dialog. */
  templateId: string;
  name: string;
  /** add, update: the error codes of the template (1–8). */
  codes: string[];
  /** update: name and codes when the dialog opened (only what differs is sent). */
  originalName: string;
  originalCodes: string[];
  /** Refusals: the one of Name (and of ErrorCodeIds while updating) is shown at its field, the others under the fields. */
  errors: WorkstationValidationError[];
  /** A refusal that is not about a field (translated); '' = none. */
  reasonText: string;
  busy: boolean;
}

const nameDialog = reactive<NameDialogState>({ open: false, mode: 'saveAs', templateId: '', name: '', codes: [], originalName: '', originalCodes: [], errors: [], reasonText: '', busy: false });

const NAME_DIALOG_TITLES: Record<NameDialogState['mode'], string> = {
  saveAs: 'WORKSTATION_TEMPLATE_SAVE_AS_TITLE',
  add: 'WORKSTATION_TEMPLATE_ADD',
  update: 'WORKSTATION_TEMPLATE_UPDATE',
};

/** "Save as template…" takes the codes of the form; the other modes have their own error code field. */
const nameDialogHasCodes = computed(() => nameDialog.mode !== 'saveAs');

/** Idempotency of "Save as template…" and "Add template": the ClientRequestId is kept while the same template is sent again (e.g. after a timeout). */
let saveAsToken: string | null = null;
let saveAsSignature = '';

function dialogFieldError(field: string): string {
  const found = nameDialog.errors.find((error) => error.Field === field);
  return found === undefined ? '' : translate(found.MessageKey);
}

const nameDialogNameError = computed(() => dialogFieldError('Name'));
const nameDialogCodesError = computed(() => (nameDialogHasCodes.value ? dialogFieldError('ErrorCodeIds') : ''));

/** The fields the dialog shows an error at; the other refusals go under the fields. */
const nameDialogFields = computed(() => (nameDialogHasCodes.value ? ['Name', 'ErrorCodeIds'] : ['Name']));

const nameDialogOtherErrors = computed(() => [...nameDialog.errors.filter((error) => !nameDialogFields.value.includes(error.Field)).map((error) => translate(error.MessageKey)), ...(nameDialog.reasonText !== '' ? [nameDialog.reasonText] : [])]);

/** Error codes of the dialog: the active ones plus those the template has or had when the dialog opened (BR-17). */
const dialogCodeOptions = computed(() => errorCodeOptionsFor([...nameDialog.codes, ...nameDialog.originalCodes]));
const dialogCodeFilter = useMultiselectFilter(dialogCodeOptions);

const nameDialogCodesDisplay = computed(() => (nameDialog.codes.length === 0 ? '' : errorCodesTextOf(nameDialog.codes)));

const nameDialogCodesHint = computed(() => translate('WORKSTATION_ERROR_CODES_COUNT').replace('%count%', String(nameDialog.codes.length)).replace('%max%', String(WORKSTATION_TEMPLATE_LIMITS.ERROR_CODES_MAX)));

function dialogCodeRowProps(option: { value: unknown }): Record<string, unknown> {
  return lockedRowProps(nameDialog.codes, WORKSTATION_TEMPLATE_LIMITS.ERROR_CODES_MAX, option);
}

function setTemplateCodes(value: unknown) {
  const codeIds = limitedCodes(value, nameDialog.codes, WORKSTATION_TEMPLATE_LIMITS.ERROR_CODES_MAX);
  if (codeIds === null) {
    return;
  }
  nameDialog.codes = codeIds;
  nameDialog.errors = nameDialog.errors.filter((error) => error.Field !== 'ErrorCodeIds');
}

function openNameDialog(mode: NameDialogState['mode'], templateId: string, name: string, codes: string[]) {
  nameDialog.mode = mode;
  nameDialog.templateId = templateId;
  nameDialog.name = name;
  nameDialog.originalName = name;
  nameDialog.codes = [...codes];
  nameDialog.originalCodes = [...codes];
  nameDialog.errors = [];
  nameDialog.reasonText = '';
  dialogCodeFilter.setQuery('');
  nameDialog.open = true;
}

/** Own codes only; off without codes (EX-03). Create (new form) or Edit (existing form): the permission of the form (BR-15). */
function openSaveAsTemplate() {
  if (busy.value || form.TemplateId !== null || form.ErrorCodeIds.length === 0) {
    return;
  }
  templateActionError.value = '';
  openNameDialog('saveAs', '', '', []);
}

/** "Add template" next to the filter of the Template list: a new template with its own codes. Same permission as "Save as template…" (BR-15). */
function openAddTemplate() {
  if (busy.value) {
    return;
  }
  templateActionError.value = '';
  openNameDialog('add', '', '', []);
}

/** "Update template" of a row of the Template list. Edit-Workstations only (BR-15). */
function openUpdateTemplate(templateId: string) {
  const template = templates.find(templateId);
  if (busy.value || template === undefined || !canEdit.value) {
    return;
  }
  templateActionError.value = '';
  openNameDialog('update', templateId, template.Name, withoutOtherCode(template.ErrorCodeIds));
}

/** Not while the request runs: its answer still has to land in the form. */
function closeNameDialog() {
  if (nameDialog.busy) {
    return;
  }
  nameDialog.open = false;
}

function setTemplateName(value: unknown) {
  nameDialog.name = String(value ?? '');
  nameDialog.errors = nameDialog.errors.filter((error) => error.Field !== 'Name');
}

function codeCountErrors(codes: string[]): WorkstationValidationError[] {
  if (codes.length < WORKSTATION_TEMPLATE_LIMITS.ERROR_CODES_MIN) {
    return [{ Field: 'ErrorCodeIds', MessageKey: 'WORKSTATION_TEMPLATE_ERROR_CODES_REQUIRED' }];
  }
  if (codes.length > WORKSTATION_TEMPLATE_LIMITS.ERROR_CODES_MAX) {
    return [{ Field: 'ErrorCodeIds', MessageKey: 'WORKSTATION_TEMPLATE_ERROR_CODES_TOO_MANY' }];
  }
  return [];
}

/** Same rules as the server (07 §3): name 1–100 after trimming; a template has 1–8 codes (EX-04). */
function validateTemplateDialog(name: string): WorkstationValidationError[] {
  const errors: WorkstationValidationError[] = [];
  if (name === '') {
    errors.push({ Field: 'Name', MessageKey: 'WORKSTATION_TEMPLATE_NAME_REQUIRED' });
  } else if (name.length > WORKSTATION_TEMPLATE_LIMITS.NAME_MAX) {
    errors.push({ Field: 'Name', MessageKey: 'WORKSTATION_TEMPLATE_NAME_TOO_LONG' });
  }
  errors.push(...codeCountErrors(nameDialog.mode === 'saveAs' ? form.ErrorCodeIds : nameDialog.codes));
  return errors;
}

async function submitTemplateName() {
  if (nameDialog.busy) {
    return;
  }
  const name = nameDialog.name.trim();
  nameDialog.reasonText = '';
  nameDialog.errors = validateTemplateDialog(name);
  if (nameDialog.errors.length > 0) {
    return;
  }
  if (nameDialog.mode === 'update') {
    submitTemplateUpdate(name);
  } else {
    await createTemplate(name);
  }
}

/**
 * Creates the template at once (BR-14) and links the form to it; the link is saved with Save (AC-14). "Add template": other own codes of the
 * form are asked first, as with a choice in the Template field (BR-09).
 */
async function createTemplate(name: string) {
  const codes = [...(nameDialog.mode === 'saveAs' ? form.ErrorCodeIds : nameDialog.codes)];
  const signature = JSON.stringify({ name, codes });
  if (saveAsToken === null || signature !== saveAsSignature) {
    saveAsToken = newWorkstationToken();
    saveAsSignature = signature;
  }
  nameDialog.busy = true;
  busy.value = true;
  const response = await templates.createTemplate(name, codes, saveAsToken);
  nameDialog.busy = false;
  busy.value = false;
  if (response.Successful === true && response.Template !== undefined) {
    saveAsToken = null;
    nameDialog.open = false;
    chooseTemplate(response.Template);
    return;
  }
  // Token kept only without answer: sending the same template again cannot create it twice.
  if (response.Reason !== 'Unavailable') {
    saveAsToken = null;
  }
  nameDialog.errors = response.ValidationErrors ?? [];
  if (nameDialog.errors.length === 0) {
    nameDialog.reasonText = templateSaveFailedText(response);
  }
}

/**
 * "Update template": one update with only what changed (07 §2.2); nothing changed closes the dialog. New codes are asked first with the number
 * of linked workstations (BR-11); a new name alone is not (the workstations stay linked and get no history entry, BR-13).
 */
function submitTemplateUpdate(name: string) {
  const templateId = nameDialog.templateId;
  const change: WorkstationTemplateChange = {};
  if (name !== nameDialog.originalName) {
    change.Name = name;
  }
  const codesChanged = !sameCodes(nameDialog.codes, nameDialog.originalCodes);
  if (codesChanged) {
    change.ErrorCodeIds = [...nameDialog.codes];
  }
  if (change.Name === undefined && change.ErrorCodeIds === undefined) {
    nameDialog.open = false;
    return;
  }
  if (codesChanged) {
    templateConfirm.ask('codes', name, templates.countLinked(templateId), () => sendTemplateUpdate(templateId, change));
    return;
  }
  void sendTemplateUpdate(templateId, change);
}

async function sendTemplateUpdate(templateId: string, change: WorkstationTemplateChange) {
  nameDialog.busy = true;
  busy.value = true;
  const response = await templates.updateTemplate(templateId, change);
  nameDialog.busy = false;
  busy.value = false;
  if (response.Successful === true && response.Template !== undefined) {
    nameDialog.open = false;
    // the linked workstations were written by the backend; their pushes follow (this form's codes as well)
    if (form.TemplateId === templateId) {
      templateNameFallback.value = response.Template.Name;
      if (change.ErrorCodeIds !== undefined) {
        form.ErrorCodeIds = withoutOtherCode(response.Template.ErrorCodeIds);
      }
    }
    return;
  }
  if (isTemplateGone(response)) {
    nameDialog.open = false;
    leaveMissingTemplate(templateId);
    templateActionError.value = translate('WORKSTATION_TEMPLATE_NOT_FOUND');
    return;
  }
  nameDialog.errors = response.ValidationErrors ?? [];
  if (nameDialog.errors.length === 0) {
    nameDialog.reasonText = templateSaveFailedText(response);
  }
}

/**
 * The codes of a linked workstation follow its template, also in a form that is being edited and in the form on the map (EX-07, AC-27):
 * every workstation linked to a template carries its codes (ADR-03), so the store shows them as soon as one of them is pushed. This
 * workstation's own record is taken first. The record only changes when it is pushed, so other pushes do not touch the form.
 */
const storedTemplateSource = computed<WorkstationSummary | undefined>(() => {
  const templateId = form.TemplateId;
  if (templateId === null) {
    return undefined;
  }
  const workstations = getWorkstations.value ?? [];
  const own = isNew.value ? undefined : workstations.find((workstation) => workstation.Id === props.workstationId && workstation.TemplateId === templateId);
  return own ?? workstations.find((workstation) => workstation.TemplateId === templateId);
});

watch(storedTemplateSource, (source) => {
  if (source === undefined || form.TemplateId === null || source.TemplateId !== form.TemplateId) {
    return;
  }
  // the order of the template, as stored
  const codes = withoutOtherCode(source.ErrorCodeIds ?? []);
  if (codes.join('\n') !== form.ErrorCodeIds.join('\n')) {
    form.ErrorCodeIds = [...codes];
  }
  if (source.TemplateName) {
    templateNameFallback.value = source.TemplateName;
  }
});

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

/** FEATURE-2026-007: only an EMT workstation has an account (ADR-05). */
const showAccountNotice = computed(
  () => isEmt.value && accountWorkstation.value !== null && loadState.value === 'loaded' && !removed.value && form.CurrentUserId === '' && canAssignAccount.value && (!isNew.value || createdWorkstation.value !== null),
);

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
 * user pick its position there ("Save" in the banner saves it; Escape keeps the old one). No form opens on the map.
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
  // FEATURE-2026-007: a workstation saved before the types is EMT with own codes (FR-05)
  form.Type = value.Type || WORKSTATION_TYPE_EMT;
  form.TemplateId = value.TemplateId || null;
  templateNameFallback.value = value.TemplateName ?? '';
  form.Name = value.Name ?? '';
  form.Active = value.Active;
  form.Position = value.Position ?? null;
  form.Description = value.Description ?? '';
  form.ErrorCodeIds = withoutOtherCode(value.ErrorCodeIds ?? []);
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
  // FEATURE-2026-007: nothing of the template actions of the workstation shown before
  templateActionError.value = '';
  templateNameFallback.value = '';
  templateConfirm.cancel();
  nameDialog.open = false;
  saveAsToken = null;
  saveAsSignature = '';
}

function setText(field: TextField, value: unknown) {
  form[field] = String(value ?? '');
  dirty.value = true;
}

function setActive(value: boolean) {
  form.Active = value;
  dirty.value = true;
}

const FIELDS = ['Code', 'Type', 'Name', 'LocationId', 'Description'];
/** FEATURE-2026-007: fields only an EMT workstation shows; for another type their errors are shown with the general notices. */
const EMT_FIELDS = ['TemplateId', 'ErrorCodeIds', 'CurrentUserId'];

function fieldError(field: string): string {
  const found = validationErrors.value.find((error) => error.Field === field);
  if (found === undefined) {
    return '';
  }
  return found.MessageKey === 'WORKSTATION_USER_ALREADY_ASSIGNED' ? translate(found.MessageKey).replace('%workstation%', assignedWorkstation.value) : translate(found.MessageKey);
}

/** Errors the form cannot place next to a field. */
const generalErrors = computed(() => validationErrors.value.filter((error) => !FIELDS.includes(error.Field) && !(isEmt.value && EMT_FIELDS.includes(error.Field))));

/** Something to say above the sections (removed, conflict, save failed, errors without a field). */
/** Hint of a new EMT workstation that it gets an account when it is saved (on top of the form). */
const showAccountNewHint = computed(() => isNew.value && editable.value && isEmt.value);

const hasNotices = computed(() => showAccountNewHint.value || removed.value || conflictByName.value !== null || saveErrorKey.value !== '' || generalErrors.value.length > 0 || showAccountNotice.value);

/** Same rules as the server (07 §3.3), so most mistakes are shown without a round trip. */
function validate(): WorkstationValidationError[] {
  const errors: WorkstationValidationError[] = [];
  if (form.Name.trim().length > WORKSTATION_LIMITS.NAME_MAX) {
    errors.push({ Field: 'Name', MessageKey: 'WORKSTATION_NAME_TOO_LONG' });
  }
  if (form.Description.trim().length > WORKSTATION_LIMITS.DESCRIPTION_MAX) {
    errors.push({ Field: 'Description', MessageKey: 'WORKSTATION_DESCRIPTION_TOO_LONG' });
  }
  // FEATURE-2026-007: a new workstation needs one of the types (AC-02); own codes only (a template brings its own, BR-09)
  if (isNew.value && !(WORKSTATION_TYPES as readonly string[]).includes(form.Type)) {
    errors.push({ Field: 'Type', MessageKey: form.Type === '' ? 'WORKSTATION_TYPE_REQUIRED' : 'WORKSTATION_TYPE_INVALID' });
  }
  if (isEmt.value && form.TemplateId === null && form.ErrorCodeIds.length > WORKSTATION_LIMITS.ERROR_CODES_MAX) {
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

/** The fields create and update have in common (07 §2.1); `Type` is only sent when creating. */
interface WorkstationSavePayload {
  Name: string;
  Active: boolean;
  Position: WorkstationPosition | null;
  Description: string;
  LocationId: string | null;
  TemplateId: string | null;
  ErrorCodeIds?: string[];
}

function buildPayload(): WorkstationSavePayload {
  const payload: WorkstationSavePayload = {
    Name: form.Name.trim(),
    Active: form.Active,
    Position: form.Position,
    Description: form.Description.trim(),
    // FEATURE-2026-006: CurrentUserId is never sent (the backend keeps the stored one); the account is assigned with its own message
    // always sent (null = none); also while the catalog is unavailable, so a stored id is never cleared by accident
    LocationId: form.LocationId,
    // FEATURE-2026-007: always sent (null = own codes); also while the templates could not be loaded, so the link is kept (EX-08)
    TemplateId: isEmt.value ? form.TemplateId : null,
  };
  if (!isEmt.value) {
    // only EMT has error codes (ADR-05, EX-19): what was chosen before the type changed is not saved
    payload.ErrorCodeIds = [];
  } else if (form.TemplateId === null) {
    payload.ErrorCodeIds = [...form.ErrorCodeIds];
  }
  // linked: no codes; the backend takes those of the template, so an older form never overwrites newer codes of the template (AC-27, RV-04)
  return payload;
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
  const signature = JSON.stringify({ id: props.workstationId, code: form.Code.trim(), version: detail.value?.Version, type: isNew.value ? form.Type : undefined, ...payload });
  if (saveToken === null || signature !== saveSignature) {
    saveToken = newWorkstationToken();
    saveSignature = signature;
  }

  busy.value = true;
  // FEATURE-2026-007: the type only with create; it cannot change afterwards (BR-04, RV-04)
  const response = isNew.value
    ? await sendWorkstationRequest<IFuncResponseCreateWorkstation>({ ID: WORKSTATION_MESSAGE_ID, funcCreateWorkstation: '', Type: form.Type, ...payload }, saveToken)
    : await sendWorkstationRequest<IFuncResponseUpdateWorkstation>({ ID: WORKSTATION_MESSAGE_ID, funcUpdateWorkstation: '', WorkstationId: props.workstationId, ExpectedVersion: detail.value?.Version ?? 0, ...payload }, saveToken);

  if (response.Successful === true) {
    saveToken = null;
    dirty.value = false;
    const saved = response.Workstation;
    if (saved !== undefined) {
      store.commit(`${WORKSTATION_STORE_KEY}/upsertWorkstation`, saved);
    }
    // FEATURE-2026-006: workstation first, then its account (login = the code the IdManager just gave it); FEATURE-2026-007: EMT only
    const savedIsEmt = (saved?.Type || form.Type) === WORKSTATION_TYPE_EMT;
    if (isNew.value && saved !== undefined && saved.CurrentUserId === null && savedIsEmt && canAssignAccount.value && !(await provisionAccount(saved))) {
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
      // FEATURE-2026-007: the template was deleted meanwhile (EX-06, AC-26): own codes as shown, the next Save stores them; the error stays at the field
      if (validationErrors.value.some((error) => error.MessageKey === 'WORKSTATION_TEMPLATE_NOT_FOUND')) {
        leaveMissingTemplate(form.TemplateId);
      }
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
    // FEATURE-2026-007: the templates of the Template field (loaded again whenever the field gets the focus)
    refreshTemplates();
  }
});

/** The window may stay open while another table row is picked; then it shows that one. */
watch(
  () => [props.workstationId, props.context, props.position],
  () => {
    void load();
    // a list of templates that could not be loaded is tried again with the next workstation
    if (templatesUnavailable.value) {
      refreshTemplates();
    }
  },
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
  // FEATURE-2026-007: nor while a template dialog is open (the codes follow the push anyway)
  const templateActionOpen = nameDialog.open || templateConfirm.open.value;
  if (!dirty.value && !busy.value && !templateActionOpen && (detail.value === undefined || (change.Workstation?.Version ?? 0) > detail.value.Version)) {
    void load();
  }
});
</script>

<style scoped>
/*
 * The panel body of the right sheet has its own padding (8px). As in the error code window (ErrorCodeEditor.vue):
 * the window fills the height of the panel, the sections scroll and the buttons stay docked at the bottom.
 * FlexBox keeps 12px above the next box by itself, so the sections get no own gap.
 */
.ws-window {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-height: 0;
}
.ws-form {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-height: 0;
}
/* Block layout inside, so the spacing of the sections stays the same. */
.ws-body {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: none;
}
/* The bar of the buttons, as in the error code window: a 1px divider above it, 8px between the buttons, white so the scrolled sections do not show through. */
.ws-footer {
  flex: 0 0 auto;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--outline, #e3e3e3);
  background: var(--background-primary-interface, #ffffff);
}
.ws-notices {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
}
/* Labels on the left, fields on the right in size s (24px rows, 8px between them), as in the error code window (ErrorCodeEditor.vue). */
.ws-fields {
  --emt-ef-label-width: 9rem;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
/* What has no label of its own (the "Change position" button) starts where the fields start (8px = column gap of EmtField size s). */
.ws-field-column {
  margin-left: calc(var(--emt-ef-label-width) + 8px);
}
/* As high as a small field (24px), so that the box sits on the middle of the row, level with its label. */
.ws-check {
  display: flex;
  align-items: center;
  min-height: 24px;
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
.ws-field-grow {
  flex: 1 1 auto;
  min-width: 0;
}
/*
 * The chosen error codes, one block per code from top to bottom: one framed list on a light grey surface, a line between the blocks,
 * the text on one line (cut with an ellipsis, the whole text in the tooltip) and the cross at the end. Under the field (EmtField puts
 * 4px between its children, 4px more here) or as the value of the read-only row.
 */
.ws-code-list {
  list-style: none;
  margin: 4px 0 0;
  padding: 0;
  border: 1px solid var(--outline, #e3e3e3);
  border-radius: 4px;
  background: var(--background-neutral, #f7f7f7);
  overflow: hidden;
}
/*
 * Every block equally high: 24px, as the select above (FlexInput size s), the text on one line, also in the read-only list without
 * crosses. Text and cross line up with the field: the list has the 1px border of the field and its insets (size s: 6px left, 4px
 * right). The global rule of the shell (Spectre: `ul li, ol li { margin-top: .4rem }`) also hits these <li>: no margin of their own
 * (as ErrorCodeGrid.vue).
 */
.ws-code-item {
  box-sizing: content-box;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 24px;
  margin: 0;
  padding: 0 4px 0 6px;
}
/*
 * The cross: 12×12px, in the colour of the chevron of the field (FlexInput size s: --text-disabled), centred under the 14px chevron
 * (1px more on the right). Set through the tokens of FlexButton, which are declared on :root and so inherit: a 12px button without
 * padding or border, its icon 12px, its colour (--text-body) grey here only.
 */
.ws-code-remove {
  --fsbtn-height-s: 12px;
  --fsbtn-padding-x-s: 0;
  --fsbtn-border-width: 0;
  --fsbtn-icon-size-sm: 12px;
  --text-body: var(--text-disabled, #adadad);
  display: inline-flex;
  flex: 0 0 auto;
  padding-right: 1px;
}
.ws-code-item + .ws-code-item {
  border-top: 1px solid var(--outline, #e3e3e3);
}
.ws-code-text {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13.3px;
  color: var(--text-body, #343437);
}
/* Under the codes: the note on the left (as the note of EmtField), "Save as template" on the right. */
.ws-code-footer {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-top: 4px;
}
.ws-code-note {
  margin: 0;
  font-size: 13.3px;
  line-height: 1.3;
  color: var(--text-placeholder, #6b6b6b);
}
/* Filter of the Template list with "Add template" on its right. */
.ws-flyout-search {
  display: flex;
  align-items: center;
  gap: 4px;
}
/* The icon buttons "Update template" / "Delete template" at the end of a row of the Template list (FEATURE-2026-007). */
.ws-row-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
/* Body of the template dialog (FEATURE-2026-007): name, error codes (update), and a refusal under them. */
.ws-dialog-body {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
/* What "Save as template…" does, above the name field. */
.ws-dialog-description {
  margin: 0 0 0.5rem;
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
