<template>
  <div
    class="emt-ms"
    :class="{ 'emt-ms--disabled': disabled }"
    role="group"
    :aria-label="label"
    :aria-describedby="ariaDescribedby"
    :aria-invalid="invalid ? 'true' : undefined"
    :aria-disabled="disabled ? 'true' : undefined"
    v-bind="disabled ? { inert: true } : {}"
  >
    <FlexInput v-if="filterable" :id="id" type="search" size="m" :label="label" :model-value="query" :invalid="invalid" @update:model-value="query = String($event)" />
    <div class="emt-ms__list" :class="{ 'emt-ms__list--invalid': invalid }" :style="{ maxHeight }">
      <FlexMultiselectList :options="visibleOptions" :model-value="visibleSelected" :select-all="selectAll" @update:model-value="onListChange" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { FlexMultiselectList, type Option, type OptionValue } from '@fsdev/base';
import { FlexInput } from '@fsdev/input';

/**
 * Multiple selection of EMT: a filter field above a checkbox list ("(Select all)" on top).
 * @fsdev/input no longer has a multiple select, so this is built from the lists of @fsdev/base.
 * With a filter active, only the visible rows are changed; selected values that are filtered out stay selected.
 */
const props = withDefaults(
  defineProps<{
    /** Id of the filter field (the label of an `EmtField` points at it). */
    id?: string;
    /** Accessible name of the group and of the filter field. */
    label: string;
    options: Option[];
    modelValue: OptionValue[];
    disabled?: boolean;
    invalid?: boolean;
    /** Shows the filter field. */
    filterable?: boolean;
    selectAll?: boolean;
    /** CSS max-height of the list; the list scrolls inside. */
    maxHeight?: string;
    ariaDescribedby?: string;
  }>(),
  { id: undefined, disabled: false, invalid: false, filterable: true, selectAll: true, maxHeight: '220px', ariaDescribedby: undefined },
);

const emit = defineEmits<{ (e: 'update:modelValue', value: OptionValue[]): void }>();

const query = ref('');

const visibleOptions = computed<Option[]>(() => {
  const text = query.value.trim().toLocaleLowerCase();
  return text === '' ? props.options : props.options.filter((option) => option.name.toLocaleLowerCase().includes(text));
});

const visibleValues = computed(() => new Set<OptionValue>(visibleOptions.value.map((option) => option.value)));

const visibleSelected = computed(() => props.modelValue.filter((value) => visibleValues.value.has(value)));

function onListChange(picked: OptionValue[]) {
  const hiddenSelected = props.modelValue.filter((value) => !visibleValues.value.has(value));
  emit('update:modelValue', [...hiddenSelected, ...picked.filter((value) => visibleValues.value.has(value))]);
}
</script>

<style scoped>
.emt-ms {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.emt-ms--disabled {
  opacity: 0.5;
}

.emt-ms__list {
  overflow-y: auto;
  border: 1px solid var(--border-neutral, rgba(0, 0, 0, 0.2));
  border-radius: 4px;
}

.emt-ms__list--invalid {
  border-color: var(--border-error, #d32f2f);
}
</style>
