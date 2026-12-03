<template>
  <div class="emt-ef">
    <!-- The visible name of the field; `for` ties it to the field (the caller gives the field the same id). -->
    <FlexLabel :for="id" :text="label" block>
      <template v-if="required" #suffix><span aria-hidden="true">*</span></template>
    </FlexLabel>

    <slot :described-by="messageText !== '' ? messageId : undefined" />

    <!-- An error wins over the note: only one line sits under the field. -->
    <p v-if="messageText !== ''" :id="messageId" class="emt-ef__message" :class="{ 'emt-ef__message--error': error !== '' }">{{ messageText }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { FlexLabel } from '@fsdev/label';

/**
 * Layout of one form field of EMT: the label above, the field (slot) and, under it, the error or else a note.
 * The caller puts the control into the slot, gives it the same `id` and hands the slot prop `describedBy` to its `aria-describedby`.
 */
const props = withDefaults(
  defineProps<{
    /** Id of the field in the slot; the label names it. */
    id: string;
    /** Translated text of the label. */
    label: string;
    /** Marks the field with an asterisk (the field itself also gets the `required` attribute from the caller). */
    required?: boolean;
    /** Translated error text; empty = no error. */
    error?: string;
    /** Translated note, shown while there is no error. */
    hint?: string;
  }>(),
  { required: false, error: '', hint: '' },
);

const messageId = computed(() => `${props.id}-msg`);
const messageText = computed(() => (props.error !== '' ? props.error : props.hint));
</script>

<style scoped>
.emt-ef {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.emt-ef__message {
  margin: 0;
  font-size: 13.3px;
  line-height: 1.3;
  color: var(--text-placeholder, #6b6b6b);
}

.emt-ef__message--error {
  color: var(--error-color, #c62828);
}
</style>
