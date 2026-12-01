<template>
  <!--
    A multi-line field that looks like the AMF FlexInput (@fsdev/input has no multi-line control in its released version): it uses the same
    field classes and tokens (--fsi-field-*), so border, radius, background, font, floating label and note are those of the other fields.
  -->
  <div class="fsi-field fsi-field--input emt-textarea" :class="{ 'emt-textarea--disabled': disabled, 'fsi-field--invalid': errorText !== '' }">
    <div class="fsi-field__control emt-textarea__control">
      <label :for="fieldId" class="fsi-field__label fsi-field__label--floating">{{ label }}{{ required ? ' *' : '' }}</label>
      <textarea
        :id="fieldId"
        class="fsi-field__input emt-textarea__input"
        :value="modelValue"
        :rows="rows"
        :disabled="disabled"
        :aria-invalid="errorText !== ''"
        @input="emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
      ></textarea>
    </div>
    <p v-if="errorText !== ''" class="fsi-field__error">{{ errorText }}</p>
    <p v-else-if="note !== ''" class="fsi-field__note">{{ note }}</p>
  </div>
</template>

<script setup lang="ts">
import { v4 as uuidv4 } from 'uuid';

withDefaults(
  defineProps<{
    modelValue: string;
    label: string;
    note?: string;
    errorText?: string;
    rows?: number;
    disabled?: boolean;
    required?: boolean;
  }>(),
  { note: '', errorText: '', rows: 3, disabled: false, required: false },
);

const emit = defineEmits<{ (event: 'update:modelValue', value: string): void }>();

const fieldId = 'emt-textarea-' + uuidv4();
</script>

<style scoped>
/* The field grows with its rows; the floating label sits on the top border like in FlexInput. */
.emt-textarea__control {
  align-items: stretch;
  padding-top: calc(var(--fsi-field-padding-y, 4px) * 2);
  cursor: text;
}

.emt-textarea__input {
  min-height: calc(var(--fsi-line-height-value, 20px) * 2);
  padding: 0;
  resize: vertical;
  line-height: var(--fsi-line-height-value, 20px);
  cursor: text;
}

.emt-textarea--disabled {
  opacity: var(--fsi-field-disabled-opacity, 0.5);
}

.emt-textarea--disabled .emt-textarea__control,
.emt-textarea--disabled .emt-textarea__input {
  cursor: default;
}
</style>
