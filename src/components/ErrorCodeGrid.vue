<template>
  <div class="emt-grid-wrap">
    <ul class="emt-grid" :style="{ '--emt-grid-columns': layout.columns, '--emt-grid-rows': layout.rows }">
      <li v-for="code in codes" :key="code.ErrorCodeId" class="emt-grid__cell">
        <button
          type="button"
          class="emt-tile"
          :class="[{ 'emt-tile--busy': busyCodeId === code.ErrorCodeId }, tileToneOf(code) !== undefined ? `emt-tile--tone-${tileToneOf(code)}` : '']"
          :disabled="busyCodeId !== null"
          :aria-busy="busyCodeId === code.ErrorCodeId"
          @click="emit('select', code)"
        >
          <span class="emt-tile__title" :title="code.Title">{{ code.Title }}</span>
          <template v-if="stateOf(code) !== 'Normal' && busyCodeId !== code.ErrorCodeId">
            <!--
              The filled pill of FlexTag at size l. A tile filled with the tone has the surface of that tone, so the tag there has no tone (neutral surface)
              and stays visible; on a white tile it carries the tone of the state.
            -->
            <span class="emt-tile__state">
              <FlexTag size="l" :tone="tileToneOf(code) !== undefined ? '' : tagToneOf(code)" :text="stateLabelOf(code)" />
            </span>
            <!-- The ticket the error is handled with: the operator can tell its number when somebody asks (feedback 2026-12-11). -->
            <span v-if="ticketTextOf(code) !== ''" class="emt-tile__meta">{{ ticketTextOf(code) }}</span>
            <!-- When it was reported and how long it has been waiting since. -->
            <span class="emt-tile__meta">{{ reportedTextOf(code) }}</span>
          </template>
          <span v-if="busyCodeId === code.ErrorCodeId && busyLabel !== ''" class="emt-tile__meta">{{ busyLabel }}</span>
        </button>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { FlexTag } from '@fsdev/tag';
import type { ErrorCodeOption, ErrorSummary } from '@/types';
import { elapsedParts, gridLayout, TILE_STATE_TONE_STATUS, tileState, type TileState } from '@/utils/errorCodeGrid';
import { formatDateTime, useTranslate } from '@/utils/format';
import { statusTone, tileTone, type StatusTone } from '@/utils/statusTone';

const props = defineProps<{
  codes: ErrorCodeOption[];
  /** The newest own error with a button state per code (Reported, ticket created, in progress). */
  errorByCode: ReadonlyMap<string, ErrorSummary>;
  /** Translated text per tile state (Normal has none). */
  stateLabels: Record<Exclude<TileState, 'Normal'>, string>;
  /** The code that is being sent; all tiles are locked meanwhile so that a double tap sends once. */
  busyCodeId: string | null;
  busyLabel: string;
}>();

const emit = defineEmits<{
  (event: 'select', code: ErrorCodeOption): void;
}>();

/** Columns and rows depend only on the number of tiles, so a tile never moves when a state, a modal or a toast changes. */
const layout = computed(() => gridLayout(props.codes.length));

const translate = useTranslate();

/** The clock of the "waiting since" text; a minute is the finest unit shown, so every 30 s is enough. */
const now = ref(Date.now());
const clock = window.setInterval(() => {
  now.value = Date.now();
}, 30_000);
onBeforeUnmount(() => window.clearInterval(clock));

/** "Ticket <number>" while the error has a ticket; empty otherwise. */
function ticketTextOf(code: ErrorCodeOption): string {
  const number = errorOf(code)?.TicketNumber ?? '';
  return number === '' ? '' : `${translate('EMT_COL_TICKET')} ${number}`;
}

/** The time of the report and how long ago that was, e.g. "10.12.2026, 10:08 · 25 min ago". */
function reportedTextOf(code: ErrorCodeOption): string {
  const reportedAt = errorOf(code)?.ReportedAt ?? 0;
  if (reportedAt === 0) {
    return '-';
  }
  const parts = elapsedParts(now.value - reportedAt);
  const elapsed =
    parts.days > 0
      ? translate('EMT_TILE_DAYS').replace('%N%', String(parts.days))
      : parts.hours > 0
        ? translate('EMT_TILE_HOURS').replace('%H%', String(parts.hours)).replace('%M%', String(parts.minutes))
        : parts.minutes > 0
          ? translate('EMT_TILE_MINUTES').replace('%N%', String(parts.minutes))
          : '';
  const ago = elapsed === '' ? translate('EMT_TILE_JUST_NOW') : translate('EMT_TILE_AGO').replace('%TIME%', elapsed);
  return `${formatDateTime(reportedAt)} · ${ago}`;
}

function errorOf(code: ErrorCodeOption): ErrorSummary | undefined {
  return props.errorByCode.get(code.ErrorCodeId);
}

function stateOf(code: ErrorCodeOption): TileState {
  return tileState(errorOf(code));
}

/** The translated label of the state of a tile (empty for Normal). */
function stateLabelOf(code: ErrorCodeOption): string {
  const state = stateOf(code);
  return state === 'Normal' ? '' : props.stateLabels[state];
}

/** The status of the StatusColors config that gives the tone of the state of a tile; undefined = Normal. */
function toneStatusOf(code: ErrorCodeOption): string | undefined {
  const state = stateOf(code);
  return state === 'Normal' ? undefined : TILE_STATE_TONE_STATUS[state];
}

/** The tone that fills a tile (StatusColors, for the statuses in ReportPage.ColoredTiles); otherwise the tile stays white. */
function tileToneOf(code: ErrorCodeOption): StatusTone | undefined {
  const status = toneStatusOf(code);
  return status === undefined ? undefined : tileTone(status);
}

/** The tone of the tag on a white tile. */
function tagToneOf(code: ErrorCodeOption): StatusTone {
  return statusTone(toneStatusOf(code) ?? '');
}
</script>

<style scoped>
/*
 * The tiles are the screen of an operator: big, the name of the problem first. The grid is FIXED (FR-A4): columns and rows come from the number of
 * tiles only (set as --emt-grid-columns / --emt-grid-rows), never from the width of the screen. The columns share the whole width; a row is at most
 * as high as the tiles of before (--emt-tile-max-height, feedback 2026-12-11: few tiles must not fill the whole screen) and shrinks when the screen
 * is lower (min 0). Nothing scrolls: the page gives the wrap exactly the rest of the screen height, a tile that has less room cuts its text.
 */
.emt-grid-wrap {
  flex: 1 1 0;
  min-height: 0;
  box-sizing: border-box;
  padding: 8px;
  display: flex;
  flex-direction: column;
}

.emt-grid {
  list-style: none;
  margin: 0;
  padding: 0;
  flex: 1 1 0;
  /* Embedded in a window without a fixed height the rows still get a usable size. */
  min-height: calc(var(--emt-grid-rows, 2) * 6rem);
  display: grid;
  gap: 0.75rem;
  --emt-tile-max-height: 10rem;
  /* The columns share the whole width (no gap on the right, feedback 2026-12-11); only the height of a row is limited. */
  grid-template-columns: repeat(var(--emt-grid-columns, 2), minmax(0, 1fr));
  grid-template-rows: repeat(var(--emt-grid-rows, 2), minmax(0, var(--emt-tile-max-height)));
  /* The rows start at the top, under the workstation line. */
  align-content: start;
}

.emt-grid__cell {
  display: flex;
  min-width: 0;
  min-height: 0;
}

.emt-tile {
  flex: 1;
  width: 100%;
  min-width: 0;
  min-height: 0;
  padding: 0.5rem 1rem;
  border: 0;
  border-radius: 8px;
  background: var(--color-background, #fff);
  color: var(--color-text, #222);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
  font: inherit;
  line-height: 1.25;
  overflow: hidden;
  overflow-wrap: anywhere;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  text-align: center;
  transition: background-color 0.3s ease;
  /* Touch: no double-tap zoom delay and no grey flash; nothing depends on hover. */
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}

/* A long title is cut after two lines (the full text is the tooltip), so all tiles keep their size. */
.emt-tile__title {
  max-width: 100%;
  font-size: 1.15rem;
  font-weight: 600;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  overflow-wrap: normal;
  word-break: break-word;
}

/* Supporting information (time) stays small and quiet next to the title. */
.emt-tile__meta {
  font-size: 0.85rem;
  font-weight: 400;
  opacity: 0.75;
  white-space: nowrap;
}

.emt-tile__state {
  white-space: nowrap;
}

.emt-tile:active:not(:disabled) {
  transform: scale(0.98);
}

.emt-tile:focus-visible {
  outline: 3px solid var(--color-primary, #1a73e8);
  outline-offset: 2px;
}

.emt-tile:disabled {
  cursor: default;
}

.emt-tile--busy {
  opacity: 0.6;
}

/* A tile filled with the tone of its state: the same host variables as the surface of the tag of that tone (--fstag-<tone>-bg), so tile and tag match. */
.emt-tile--tone-success {
  background: var(--success-bg, #ddf1bc);
}

.emt-tile--tone-warning {
  background: var(--warning-bg, #ffefe7);
}

.emt-tile--tone-error {
  background: var(--error-bg, #f2dede);
}

.emt-tile--tone-info {
  background: color-mix(in srgb, var(--blue-409aff, #409aff) 12%, var(--background-primary-interface, #fff));
}

.emt-tile--tone-neutral {
  background: var(--gray-dcdcdc, #dcdcdc);
}
</style>
