<template>
  <div class="emt-ef" :class="{ 'emt-ef--inline': inline }">
    <!-- The visible name of the field; `for` ties it to the field (the caller gives the field the same id). -->
    <div class="emt-ef__label">
      <FlexLabel :for="id" :text="label" block>
        <template v-if="required" #suffix><span aria-hidden="true">*</span></template>
      </FlexLabel>
    </div>

    <div class="emt-ef__control">
      <slot :described-by="messageText !== '' ? messageId : undefined" />

      <!-- An error wins over the note: only one line sits under the field. -->
      <p v-if="messageText !== ''" :id="messageId" class="emt-ef__message" :class="{ 'emt-ef__message--error': error !== '' }">{{ messageText }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { FlexLabel } from '@fsdev/label';

/**
 * Layout of one form field of EMT: the label above (or, with `inline`, on the left), the field (slot) and, under it, the error or else a note.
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
    /**
     * Label on the left, field (and its error or note) on the right. The width of the label column is the CSS variable
     * `--emt-ef-label-width` (default 8rem): the caller sets it once on a parent, so that all fields of a form line up.
     */
    inline?: boolean;
  }>(),
  { required: false, error: '', hint: '', inline: false },
);

const messageId = computed(() => `${props.id}-msg`);
const messageText = computed(() => (props.error !== '' ? props.error : props.hint));
</script>

<style scoped>
.emt-ef,
.emt-ef__control {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.emt-ef__control {
  min-width: 0;
}

.emt-ef--inline {
  display: grid;
  grid-template-columns: var(--emt-ef-label-width, 8rem) minmax(0, 1fr);
  column-gap: 0.75rem;
  align-items: start;
}

/* As high as a single-line field (32px), so that the label sits on the middle of its first line; a long label wraps. */
.emt-ef--inline .emt-ef__label {
  display: flex;
  align-items: center;
  min-height: 32px;
  min-width: 0;
  overflow-wrap: anywhere;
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
