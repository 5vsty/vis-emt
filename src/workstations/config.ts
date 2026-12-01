import { getCurrentInstance } from 'vue';
import type { WorkstationModuleConfig } from './types';

/** The `Workstation` block of the EMT module config, kept by `registerWorkstations` (07 §7). */
let currentConfig: WorkstationModuleConfig | undefined;

export function setWorkstationConfig(config: WorkstationModuleConfig) {
  currentConfig = config;
}

export function getWorkstationConfig(): WorkstationModuleConfig | undefined {
  return currentConfig;
}

/** Current shell language (`$getLocale`), for the type names of the config which come per language. */
export function useLocale(): () => string {
  const instance = getCurrentInstance();
  return () => {
    const getLocale = instance?.appContext.config.globalProperties.$getLocale as (() => string) | undefined;
    const locale = typeof getLocale === 'function' ? getLocale() : '';
    return typeof locale === 'string' ? locale : '';
  };
}

/** Name of a configured type in the given language, falling back to de, en, any, then the id. */
export function getTypeName(typeId: string, locale: string): string {
  const type = currentConfig?.Types?.find((entry) => entry.Id === typeId);
  if (type === undefined) {
    return typeId;
  }
  const names = type.Name ?? {};
  return names[locale] || names.de || names.en || Object.values(names).find((name) => name !== '') || typeId;
}
