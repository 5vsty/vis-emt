<template>
  <Teleport to="body">
    <div class="emt-confirm-backdrop" @click.self="emit('cancel')">
      <div ref="dialog" class="emt-confirm-dialog" role="alertdialog" aria-modal="true" tabindex="-1" :aria-labelledby="titleId" :aria-describedby="factsId">
        <header class="emt-confirm-dialog__header">
          <h5 :id="titleId" class="emt-confirm-dialog__title">{{ title }}</h5>
          <FlexButton ref="closeButton" type="Transparent" size="M" :label="false" icon-type="icon-cross" :title="closeLabel" :aria-label="closeLabel" :handle-click="() => emit('cancel')" />
        </header>

        <!-- The facts look like the "General" box of the error detail (FlexBox: container background, placeholder colour for the labels). -->
        <div class="emt-confirm-dialog__body">
          <dl :id="factsId" class="emt-confirm-facts">
            <dt>{{ errorLabel }}</dt>
            <dd class="emt-confirm-facts__error">{{ errorText }}</dd>
            <dt>{{ timeLabel }}</dt>
            <dd>{{ timeText }}</dd>
          </dl>
        </div>

        <footer class="emt-confirm-dialog__footer">
          <FlexButton ref="confirmButton" class="emt-confirm-dialog__confirm" type="Primary" size="XL" icon-type="icon-check" :text="confirmLabel" :handle-click="() => emit('confirm')" />
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, type ComponentPublicInstance } from 'vue';
import { v4 as uuidv4 } from 'uuid';
import { FlexButton } from '@fsdev/button';

/**
 * Confirmation before an error is reported with a tap on a tile. The cross in the header (or Escape, or a tap next to the dialog) cancels, the one
 * big button reports. It sits in the body, above the shell, so that it also works in the narrow report window.
 */
defineProps<{
  title: string;
  errorLabel: string;
  errorText: string;
  timeLabel: string;
  timeText: string;
  confirmLabel: string;
  closeLabel: string;
}>();

const emit = defineEmits<{
  (event: 'confirm'): void;
  (event: 'cancel'): void;
}>();

const titleId = `emt-confirm-${uuidv4()}`;
const factsId = `${titleId}-facts`;
const dialog = ref<HTMLElement | null>(null);
const confirmButton = ref<ComponentPublicInstance | null>(null);
const closeButton = ref<ComponentPublicInstance | null>(null);
let previouslyFocused: Element | null = null;

/** FlexButton renders a <button> as its root element. */
function buttonOf(component: ComponentPublicInstance | null): HTMLElement | null {
  return component?.$el instanceof HTMLElement ? component.$el : null;
}

onMounted(() => {
  previouslyFocused = document.activeElement;
  buttonOf(confirmButton.value)?.focus();
  // On the document, so that Escape and Tab work wherever the focus is while the dialog is open.
  document.addEventListener('keydown', onKeydown, true);
  document.addEventListener('focusin', onFocusIn);
});

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown, true);
  document.removeEventListener('focusin', onFocusIn);
  if (previouslyFocused instanceof HTMLElement) {
    previouslyFocused.focus();
  }
});

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    emit('cancel');
    return;
  }
  if (event.key !== 'Tab') {
    return;
  }
  // Keeps the focus inside the dialog (the cross, then Confirm).
  const first = buttonOf(closeButton.value);
  const last = buttonOf(confirmButton.value);
  if (first === null || last === null) {
    return;
  }
  const active = document.activeElement;
  if (event.shiftKey && (active === first || active === dialog.value)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || active === dialog.value)) {
    event.preventDefault();
    first.focus();
  }
}

/** The focus moved out of the dialog (the page behind it): back to Confirm. */
function onFocusIn(event: FocusEvent) {
  if (dialog.value !== null && event.target instanceof Node && !dialog.value.contains(event.target)) {
    buttonOf(confirmButton.value)?.focus();
  }
}
</script>

<style scoped>
.emt-confirm-backdrop {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  background: rgba(0, 0, 0, 0.45);
}

.emt-confirm-dialog {
  width: min(24rem, 100%);
  border-radius: 8px;
  background: var(--background-primary-interface, #fff);
  color: var(--text-body);
  box-shadow: 0 4px 24px rgba(0, 0, 0, 0.3);
}

.emt-confirm-dialog:focus {
  outline: none;
}

.emt-confirm-dialog__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px;
  border-bottom: 1px solid var(--outline);
}

.emt-confirm-dialog__title {
  margin: 0;
  font-weight: 700;
}

/* The cross of the header: icon of 16 px. */
.emt-confirm-dialog__header :deep(.icon) {
  font-size: 16px;
}

.emt-confirm-dialog__body {
  padding: 16px;
  border-bottom: 1px solid var(--outline);
}

/* Same as FlexBox (box of the error detail): container background, 8 px corners, 16 px padding; labels like the detail's facts. */
.emt-confirm-facts {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 16px;
  margin: 0;
  padding: 16px;
  border-radius: 8px;
  background: var(--background-container);
  font-size: 16px;
}

.emt-confirm-facts dt {
  font-weight: 500;
  color: var(--text-placeholder);
}

.emt-confirm-facts dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.emt-confirm-facts__error {
  font-weight: 700;
}

.emt-confirm-dialog__footer {
  padding: 16px;
}

/* One big button over the whole width: easy to hit with a finger. */
.emt-confirm-dialog__confirm,
.emt-confirm-dialog__footer :deep(button) {
  width: 100%;
  justify-content: center;
}
</style>
