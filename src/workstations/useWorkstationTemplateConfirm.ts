import { computed, onDeactivated, ref } from 'vue';
import { useTranslate } from '@/utils/format';

/** replace: link a template over own codes (EX-01); codes: new codes of a template (BR-11); delete: delete a template (BR-12). */
export type WorkstationTemplateConfirmKind = 'replace' | 'codes' | 'delete';

interface PendingConfirm {
  kind: WorkstationTemplateConfirmKind;
  /** Name of the template. */
  name: string;
  /** replace: the codes of the form that would be replaced; codes / delete: the workstations linked to the template (N). */
  count: number;
  action: () => void | Promise<void>;
}

const TEXTS: Record<WorkstationTemplateConfirmKind, { title: string; message: string; confirm: string }> = {
  replace: { title: 'WORKSTATION_TEMPLATE_REPLACE_TITLE', message: 'WORKSTATION_TEMPLATE_CONFIRM_REPLACE', confirm: 'WORKSTATION_TEMPLATE_APPLY' },
  codes: { title: 'WORKSTATION_TEMPLATE_CODES_TITLE', message: 'WORKSTATION_TEMPLATE_CONFIRM_CODES', confirm: 'WORKSTATION_TEMPLATE_APPLY' },
  delete: { title: 'WORKSTATION_TEMPLATE_DELETE_TITLE', message: 'WORKSTATION_TEMPLATE_CONFIRM_DELETE', confirm: 'WORKSTATION_TEMPLATE_DELETE' },
};

/**
 * The questions about templates in the workstation window (FEATURE-2026-007), the same way as `useConfirmDeleteWorkstation.ts`: the screen
 * puts one `<FlexModal as-confirm>` in its template and binds `open`, `title`, `message`, `confirmLabel`, `confirmVariant`, `confirm` and
 * `cancel` to it; Cancel has the focus first (NFR-05). Confirming closes the dialog at once and runs the action of the question once; the
 * screen sends the request itself, as it needs the answer.
 */
export function useWorkstationTemplateConfirm() {
  const translate = useTranslate();
  const pending = ref<PendingConfirm | null>(null);

  const open = computed(() => pending.value !== null);
  const title = computed(() => (pending.value === null ? '' : translate(TEXTS[pending.value.kind].title)));
  /** The question (translated, with the name and the number); empty while the dialog is closed. */
  const message = computed(() => (pending.value === null ? '' : translate(TEXTS[pending.value.kind].message).replace('%count%', String(pending.value.count)).replace('%name%', pending.value.name)));
  const confirmLabel = computed(() => (pending.value === null ? '' : translate(TEXTS[pending.value.kind].confirm)));
  /** Deleting is shown as the dangerous action. */
  const confirmVariant = computed<'error' | 'primary'>(() => (pending.value?.kind === 'delete' ? 'error' : 'primary'));

  function ask(kind: WorkstationTemplateConfirmKind, name: string, count: number, action: () => void | Promise<void>) {
    pending.value = { kind, name, count, action };
  }

  function cancel() {
    pending.value = null;
  }

  function confirm() {
    const current = pending.value;
    // closed before the action runs: a second tap on the button finds nothing to confirm, so the action runs once
    pending.value = null;
    if (current !== null) {
      void current.action();
    }
  }

  // The dialog sits in the body (teleport) and would stay open when the shell keeps the screen alive and shows another one.
  onDeactivated(cancel);

  return { open, title, message, confirmLabel, confirmVariant, ask, confirm, cancel };
}
