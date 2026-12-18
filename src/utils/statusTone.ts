import { moduleConfig } from '@fsdev/pluginapi';

/**
 * The tone of a status, the same on every screen (error list, error detail, report page tiles), so a status always looks alike.
 * A designer changes it in the module config (emtConfig.json, section StatusColors) without a new build: per status the name of a tone
 *
 *   "NEW": "success"                                neutral | info | success | warning | error
 *
 * The tone is drawn by FlexTag (@fsdev/tag); an entry that is not a tone name (own colours, an unknown name) is ignored: the status keeps its default tone.
 */
export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'error';

const TONES: readonly StatusTone[] = ['neutral', 'info', 'success', 'warning', 'error'];

/**
 * Reported = green (the report went through; red would tell the operator that reporting was wrong), acknowledged amber, in progress blue;
 * finished or no longer followed = neutral.
 */
export const DEFAULT_STATUS_TONES: Record<string, StatusTone> = {
  NEW: 'success',
  ACKNOWLEDGED: 'warning',
  IN_PROGRESS: 'info',
  RESOLVED: 'neutral',
  CLOSED: 'neutral',
  REJECTED: 'neutral',
  CANCELLED: 'neutral',
};

/** The statuses whose tone fills a tile of the report page (ReportPage.ColoredTiles); in any other status the tile stays white. */
export const DEFAULT_COLORED_TILES: readonly string[] = ['NEW', 'ACKNOWLEDGED', 'IN_PROGRESS'];

type EmtColorConfig = { StatusColors?: unknown; ReportPage?: { ColoredTiles?: unknown } };

/** The ignored entries are reported once per page load, not on every render. */
let warned = false;

function readConfig(): EmtColorConfig {
  return (Object.values(moduleConfig)[0] as EmtColorConfig | undefined) ?? {};
}

function toneOf(entry: unknown): StatusTone | undefined {
  if (typeof entry !== 'string') {
    return undefined;
  }
  const name = entry.trim().toLowerCase();
  return TONES.find((tone) => tone === name);
}

function readStatusColors(): Record<string, unknown> {
  const colors = readConfig().StatusColors;
  if (colors === null || typeof colors !== 'object') {
    return {};
  }
  const entries = colors as Record<string, unknown>;
  if (!warned) {
    warned = true;
    const ignored = Object.keys(entries).filter((status) => toneOf(entries[status]) === undefined);
    if (ignored.length > 0) {
      console.warn(`[Emt] StatusColors: ignored entries (a tone name is expected: ${TONES.join(', ')}): ${ignored.join(', ')}`);
    }
  }
  return entries;
}

function readColoredTiles(): readonly string[] {
  const statuses = readConfig().ReportPage?.ColoredTiles;
  return Array.isArray(statuses) ? statuses.filter((status): status is string => typeof status === 'string') : DEFAULT_COLORED_TILES;
}

/** The tone of a status on every screen: the configured tone name, otherwise the default of the status (neutral for an unknown one). */
export function statusTone(status: string): StatusTone {
  return toneOf(readStatusColors()[status]) ?? DEFAULT_STATUS_TONES[status] ?? 'neutral';
}

/**
 * The tone that fills a tile of the report page for a status; undefined = the tile stays white. The tile is filled with the solid Horizon colour of the tone
 * (ErrorCodeGrid), the state tag on it is white with dark text; on a white tile the tag carries the tone itself.
 */
export function tileTone(status: string): StatusTone | undefined {
  return readColoredTiles().includes(status) ? statusTone(status) : undefined;
}
