import { moduleConfig } from '@fsdev/pluginapi';

/**
 * The colour of a status, the same on every screen (error list, error detail, report page tiles and table), so a status always looks alike.
 * A designer changes it in the module config (emtConfig.json, section StatusColors) without a new build: per status either the name of a tone
 *
 *   "NEW": "success"                                neutral | info | success | warning | error
 *
 * or own colours
 *
 *   "NEW": { "Background": "#ddf1bc", "Text": "#4c7011" }
 *
 * A status without an entry (or with an unusable one) keeps its default.
 */
export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'error';

export type StatusColor = {
  background: string;
  color: string;
};

/** The colours of the tones: the tokens of the host, with the values measured in the gallery as fallback. */
const TONE_COLORS: Record<StatusTone, StatusColor> = {
  neutral: { background: 'var(--fx-color-tag-neutral-bg, #dadada)', color: 'var(--text-body, #343437)' },
  info: { background: 'var(--fx-color-info-bg, #e9f3ff)', color: 'var(--fx-color-info-fg, #005eb4)' },
  success: { background: 'var(--success-bg, #ddf1bc)', color: 'var(--fx-color-success-fg, #4c7011)' },
  warning: { background: 'var(--warning-bg, #fff1cc)', color: 'var(--fx-color-warning-fg, #7a5200)' },
  error: { background: 'var(--error-bg, #f2dede)', color: 'var(--error-color, #b40a0f)' },
};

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

/** The statuses whose colour fills a tile of the report page (ReportPage.ColoredTiles); in any other status the tile stays white. */
export const DEFAULT_COLORED_TILES: readonly string[] = ['NEW', 'ACKNOWLEDGED', 'IN_PROGRESS'];

/** A colour value of the config: hex, rgb(a)/hsl(a), a named colour or a CSS variable; nothing that could carry more than a colour. */
const SAFE_COLOR = /^(#[0-9a-fA-F]{3,8}|(rgb|rgba|hsl|hsla)\([0-9a-zA-Z.,%\s/-]+\)|var\(--[a-zA-Z0-9-]+(,\s*[#a-zA-Z0-9(),.%\s-]+)?\)|[a-zA-Z]{3,30})$/;

type EmtColorConfig = { StatusColors?: unknown; ReportPage?: { ColoredTiles?: unknown } };

function readConfig(): EmtColorConfig {
  return (Object.values(moduleConfig)[0] as EmtColorConfig | undefined) ?? {};
}

function readStatusColors(): Record<string, unknown> {
  const colors = readConfig().StatusColors;
  return colors !== null && typeof colors === 'object' ? (colors as Record<string, unknown>) : {};
}

function readColoredTiles(): readonly string[] {
  const statuses = readConfig().ReportPage?.ColoredTiles;
  return Array.isArray(statuses) ? statuses.filter((status): status is string => typeof status === 'string') : DEFAULT_COLORED_TILES;
}

function safeColor(value: unknown): string | undefined {
  return typeof value === 'string' && SAFE_COLOR.test(value.trim()) ? value.trim() : undefined;
}

/** The colours of a configured entry: a tone name or own colours; undefined when it cannot be used. */
export function parseStatusColor(entry: unknown): StatusColor | undefined {
  if (typeof entry === 'string') {
    return TONE_COLORS[entry.trim().toLowerCase() as StatusTone];
  }
  if (entry !== null && typeof entry === 'object') {
    const { Background, Text } = entry as { Background?: unknown; Text?: unknown };
    const background = safeColor(Background);
    return background === undefined ? undefined : { background, color: safeColor(Text) ?? TONE_COLORS.neutral.color };
  }
  return undefined;
}

/** The colours of a status chip, on every screen. */
export function statusColor(status: string): StatusColor {
  return parseStatusColor(readStatusColors()[status]) ?? TONE_COLORS[DEFAULT_STATUS_TONES[status] ?? 'neutral'];
}

/** The colours of a tile of the report page for a status (the same as its chip); undefined = the tile stays white. */
export function tileColor(status: string): StatusColor | undefined {
  return readColoredTiles().includes(status) ? statusColor(status) : undefined;
}
