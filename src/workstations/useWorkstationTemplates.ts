import { ref } from 'vue';
import { store } from '@fsdev/pluginapi';
import { WORKSTATION_MESSAGE_ID, WORKSTATION_STORE_KEY } from './constants';
import { newWorkstationToken, sendWorkstationRequest } from './requests';
import type { IFuncResponseCreateWorkstationTemplate, IFuncResponseDeleteWorkstationTemplate, IFuncResponseGetWorkstationTemplates, IFuncResponseUpdateWorkstationTemplate } from './messages';
import type { SnapshotState } from './store';
import type { WorkstationSummary, WorkstationTemplate } from './types';

/** idle: not asked yet; error: the list could not be loaded and none was loaded before (EX-08). */
export type WorkstationTemplatesState = 'idle' | 'loading' | 'loaded' | 'error';

/** What a template can be changed in (07 §2.2: at least one of the two). */
export interface WorkstationTemplateChange {
  Name?: string;
  ErrorCodeIds?: string[];
}

/**
 * The templates of error codes in the workstation window (FEATURE-2026-007, 05 ADR-07). The list lives here, not in the store: only the
 * form uses it. It is loaded when the window opens and again whenever the Template field gets the focus (FR-17: a template made or removed
 * elsewhere shows at the next opening of the field). Create / change / delete take effect at once (BR-14); the list follows their answers.
 */
export function useWorkstationTemplates() {
  /** Sorted by name, as the backend sends it. */
  const templates = ref<WorkstationTemplate[]>([]);
  const state = ref<WorkstationTemplatesState>('idle');
  /** Guards against the answer of an older load. */
  let loadSerial = 0;

  async function load(): Promise<void> {
    const serial = ++loadSerial;
    if (state.value !== 'loaded') {
      state.value = 'loading';
    }
    const response = await sendWorkstationRequest<IFuncResponseGetWorkstationTemplates>({ ID: WORKSTATION_MESSAGE_ID, funcGetWorkstationTemplates: '' });
    if (serial !== loadSerial) {
      return;
    }
    if (response.Successful === true) {
      templates.value = sortByName(response.Templates ?? []);
      state.value = 'loaded';
      return;
    }
    // a reload that fails keeps the list loaded before, so the open field stays usable; without any list the field is off (EX-08)
    if (state.value !== 'loaded') {
      state.value = 'error';
    }
  }

  function find(templateId: string | null): WorkstationTemplate | undefined {
    return templateId === null ? undefined : templates.value.find((template) => template.TemplateId === templateId);
  }

  /**
   * N of the confirmations (ADR-07): the workstations of the store linked to the template — the store holds the snapshot whenever the
   * user may read workstations and follows every push. Without a snapshot: the count the backend gave with the list.
   */
  function countLinked(templateId: string): number {
    const snapshotState = store.getters[`${WORKSTATION_STORE_KEY}/getSnapshotState`] as SnapshotState | undefined;
    if (snapshotState !== 'loaded') {
      return find(templateId)?.WorkstationCount ?? 0;
    }
    const workstations = (store.getters[`${WORKSTATION_STORE_KEY}/getWorkstations`] as WorkstationSummary[] | undefined) ?? [];
    return workstations.filter((workstation) => workstation.TemplateId === templateId).length;
  }

  function put(template: WorkstationTemplate) {
    templates.value = sortByName([...templates.value.filter((existing) => existing.TemplateId !== template.TemplateId), template]);
  }

  function drop(templateId: string) {
    templates.value = templates.value.filter((template) => template.TemplateId !== templateId);
  }

  /** "Save as template…": `token` is kept by the caller while the same template is sent again (the backend then answers with the first one). */
  async function createTemplate(name: string, errorCodeIds: string[], token: string): Promise<IFuncResponseCreateWorkstationTemplate> {
    const response = await sendWorkstationRequest<IFuncResponseCreateWorkstationTemplate>({ ID: WORKSTATION_MESSAGE_ID, funcCreateWorkstationTemplate: '', Name: name, ErrorCodeIds: errorCodeIds }, token);
    if (response.Successful === true && response.Template !== undefined) {
      put(response.Template);
    }
    return response;
  }

  /** Rename and/or new codes; new codes are written to every linked workstation by the backend in the same change (NFR-06). */
  async function updateTemplate(templateId: string, change: WorkstationTemplateChange): Promise<IFuncResponseUpdateWorkstationTemplate> {
    const response = await sendWorkstationRequest<IFuncResponseUpdateWorkstationTemplate>({ ID: WORKSTATION_MESSAGE_ID, funcUpdateWorkstationTemplate: '', TemplateId: templateId, ...change }, newWorkstationToken());
    if (response.Successful === true && response.Template !== undefined) {
      put(response.Template);
    } else if (response.Reason === 'NotFound') {
      drop(templateId);
    }
    return response;
  }

  /** The linked workstations keep their codes without template (BR-12). */
  async function deleteTemplate(templateId: string): Promise<IFuncResponseDeleteWorkstationTemplate> {
    const response = await sendWorkstationRequest<IFuncResponseDeleteWorkstationTemplate>({ ID: WORKSTATION_MESSAGE_ID, funcDeleteWorkstationTemplate: '', TemplateId: templateId });
    if (response.Successful === true || response.Reason === 'NotFound') {
      drop(templateId);
    }
    return response;
  }

  return { templates, state, load, find, countLinked, createTemplate, updateTemplate, deleteTemplate };
}

/** By name, case-insensitive, as the backend sorts (07 §2.2). */
function sortByName(templates: WorkstationTemplate[]): WorkstationTemplate[] {
  return [...templates].sort((a, b) => a.Name.localeCompare(b.Name, undefined, { sensitivity: 'base' }));
}
