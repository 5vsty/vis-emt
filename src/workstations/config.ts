import type { WorkstationModuleConfig } from './types';

/** The `Workstation` block of the EMT module config, kept by `registerWorkstations` (07 §7). */
let currentConfig: WorkstationModuleConfig | undefined;

export function setWorkstationConfig(config: WorkstationModuleConfig) {
  currentConfig = config;
}

export function getWorkstationConfig(): WorkstationModuleConfig | undefined {
  return currentConfig;
}
