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
          <!--
            Design 2026-12-17: the title is always in the middle of the tile (both ways), whether a state is shown or not, so it never moves when the state
            comes or goes; the state (or the busy text) sits fixed at the top centre, out of the flow.
          -->
          <span class="emt-tile__title" :title="code.Title">{{ code.Title }}</span>
          <template v-if="stateOf(code) !== 'Normal' && busyCodeId !== code.ErrorCodeId">
            <!-- The same FlexTag as in the cancel dialog (ReportedErrorFacts: default size, tone text colour), only on a white background, so it also reads on a tile filled with the tone. -->
            <span class="emt-tile__top">
              <FlexTag :tone="tagToneOf(code)" :text="stateLabelOf(code)" background-color="#ffffff" />
            </span>
            <!-- Feedback 2026-12-16: the tile shows the title and the state only; ticket, time of the report, waiting time and remarks are in the dialog of the tile. -->
          </template>
          <span v-if="busyCodeId === code.ErrorCodeId && busyLabel !== ''" class="emt-tile__top emt-tile__meta">{{ busyLabel }}</span>
          <!-- Unread chat messages about the error of the tile, in the corner and out of the flow; the tap does what it always does. -->
          <ChatUnreadBadge class="emt-tile__unread" :count="unreadOf(code)" />
        </button>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { FlexTag } from '@fsdev/tag';
import ChatUnreadBadge from '@/chat/components/ChatUnreadBadge.vue';
import type { ErrorCodeOption, ErrorSummary } from '@/types';
import { gridLayout, TILE_STATE_TONE_STATUS, tileState, type TileState } from '@/utils/errorCodeGrid';
import { statusTone, tileTone, type StatusTone } from '@/utils/statusTone';

const props = defineProps<{
  codes: ErrorCodeOption[];
  /** The newest own error with a button state per code (Reported, ticket created, in progress). */
  errorByCode: ReadonlyMap<string, ErrorSummary>;
  /** Unread chat messages per ErrorId (empty without the chat). */
  unreadByError?: ReadonlyMap<string, number>;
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

function errorOf(code: ErrorCodeOption): ErrorSummary | undefined {
  return props.errorByCode.get(code.ErrorCodeId);
}

function stateOf(code: ErrorCodeOption): TileState {
  return tileState(errorOf(code));
}

/** Only for an error that the tile shows. */
function unreadOf(code: ErrorCodeOption): number {
  const error = errorOf(code);
  return error === undefined || stateOf(code) === 'Normal' ? 0 : (props.unreadByError?.get(error.ErrorId) ?? 0);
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

/** The tone that fills a tile (StatusColors, for the statuses in ReportPage.ColoredTiles); otherwise the tile keeps its grey surface (#f5f5f5). */
function tileToneOf(code: ErrorCodeOption): StatusTone | undefined {
  const status = toneStatusOf(code);
  return status === undefined ? undefined : tileTone(status);
}

/** The tone of the tag (it has a white background on every tile). */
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
 * One spacing value (--emt-space, 16px, design 2026-12-17) between the tiles, both ways, and to the sides and the bottom of the page; the header row of the page
 * uses the same 16px at its sides, and header + page gap (8px) + the 8px on top of the wrap make 16px down to the first row.
 */
.emt-grid-wrap {
  --emt-space: 16px;
  flex: 1 1 0;
  min-height: 0;
  box-sizing: border-box;
  padding: 8px var(--emt-space) var(--emt-space);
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
  gap: var(--emt-space);
  /* A row may grow up to 15rem (feedback 2026-12-17: the reporter works on an iPad, 9 tiles there left half the screen empty); it shrinks on lower screens. */
  --emt-tile-max-height: 15rem;
  /* The columns share the whole width (no gap on the right, feedback 2026-12-11); only the height of a row is limited. */
  grid-template-columns: repeat(var(--emt-grid-columns, 3), minmax(0, 1fr));
  grid-template-rows: repeat(var(--emt-grid-rows, 2), minmax(0, var(--emt-tile-max-height)));
  /* The rows start at the top, under the workstation line. */
  align-content: start;
}

/*
 * The global rule of the shell (Spectre: `ul li, ol li { margin-top: .4rem }`) also hits these <li>: every row was pushed down by 7.6px, so the space between
 * the rows was larger than between the columns (feedback 2026-12-17, "padding between the buttons not uniform"). The cell has no margin of its own.
 */
.emt-grid__cell {
  display: flex;
  min-width: 0;
  min-height: 0;
  margin: 0;
  padding: 0;
}

/*
 * Looks like a Horizon control (feedback + design 2026-12-17): flat, a 1px border in the colour of the border of a select (FlexInput: --outline) and no shadow, radius 6px; a tile of a tone takes the tone for its
 * border as well, so it has one edge only; pressed = darker surface, no scaling.
 */
.emt-tile {
  /* The room kept free above AND below the title for the state at the top (12px + the 28px tag + 8px), so the title stays in the middle in every state. */
  --emt-tile-top-room: 48px;
  position: relative;
  flex: 1;
  width: 100%;
  min-width: 0;
  min-height: 0;
  padding: var(--emt-tile-top-room) 16px;
  border: 1px solid var(--outline, #e3e3e3);
  border-radius: 6px;
  /* Not reported: a light grey surface, not white (designer trial 2026-12-21: the white tiles were too bright); --neutral-50 = #f5f5f5, dark title 11.6:1. */
  background-color: var(--neutral-50, #f5f5f5);
  color: var(--text-body, #343437);
  font: inherit;
  line-height: 1.25;
  overflow: hidden;
  overflow-wrap: anywhere;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  transition:
    background-color 0.3s ease,
    border-color 0.3s ease;
  /* Touch: no double-tap zoom delay and no grey flash; nothing depends on hover. */
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}

/*
 * At most two lines, then an ellipsis (feedback 2026-12-17; the full text is the tooltip and the dialog of the tile), so all tiles keep their size.
 * 1.2rem bold (the root of Horizon is 19px: 22.8px bold) is "large text" of WCAG (>= 18.66px bold): 3:1 is enough, the tones below reach it.
 */
.emt-tile__title {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  max-width: 100%;
  max-height: 2.5em;
  font-size: 1.2rem;
  font-weight: 700;
  line-height: 1.25;
  overflow: hidden;
  white-space: normal;
}

/* The state (or the busy text) at the top centre, out of the flow: it never moves the title. */
.emt-tile__top {
  position: absolute;
  top: 12px;
  left: 50%;
  transform: translateX(-50%);
  max-width: calc(100% - 32px);
  height: 28px;
  display: flex;
  align-items: center;
  white-space: nowrap;
}

.emt-tile__unread {
  position: absolute;
  top: 8px;
  right: 8px;
}

/* The busy text ("Sending …"); only shown on a busy tile, so the quiet grey is measured on the busy surface (4.88:1). Not opacity. */
.emt-tile__meta {
  font-size: 0.85rem;
  font-weight: 400;
  color: var(--gray-5c5c5c, #5c5c5c);
}

/*
 * Keyboard / scanner focus: a dark ring around the tile, outside it on the page (#343437 on #fff = 12.6:1, on #f5f5f5 = 11.6:1; WCAG 1.4.11 needs 3:1).
 * The 20% ring of @fsdev/button is too faint next to a solid coloured tile.
 */
.emt-tile:focus-visible {
  outline: 2px solid var(--text-body, #343437);
  outline-offset: 2px;
}

/* Pressed: the surface gets a darker layer (touch feedback without moving or scaling the tile). */
.emt-tile:active:not(:disabled) {
  background-image: linear-gradient(color-mix(in srgb, var(--text-body, #343437) 12%, transparent), color-mix(in srgb, var(--text-body, #343437) 12%, transparent));
}

.emt-tile:disabled {
  cursor: default;
}

/*
 * Solid Horizon status colours, no tints and no opacity. Title colour per tone (contrast of the title, WCAG):
 *   success #83bb26 + dark #343437 = 5.38:1     warning #ed6c26 + dark #343437 = 4.00:1 (large text; white would be 3.10)
 *   error   #b40a0f + white #fff   = 7.02:1     info    #1284e7 + white #fff   = 3.83:1 (large text; dark would be 3.24)
 *   neutral #dcdcdc + dark #343437 = 9.05:1
 * The state tag on these tiles has a white background (see the template).
 */
/* Success (Reported): the light success surface (designer trial 2026-12-17: --success-bg = --success-80 #ddf1bc; dark title 10.27:1), not the solid green. */
.emt-tile--tone-success {
  border-color: var(--success-bg, #ddf1bc);
  background-color: var(--success-bg, #ddf1bc);
}

.emt-tile--tone-warning {
  border-color: var(--warning-color, #ed6c26);
  background-color: var(--warning-color, #ed6c26);
}

.emt-tile--tone-error {
  border-color: var(--error-color, #b40a0f);
  background-color: var(--error-color, #b40a0f);
  color: var(--text-inverted, #ffffff);
}

.emt-tile--tone-info {
  border-color: var(--blue-1284e7, #1284e7);
  background-color: var(--blue-1284e7, #1284e7);
  color: var(--text-inverted, #ffffff);
}

.emt-tile--tone-neutral {
  border-color: var(--gray-dcdcdc, #dcdcdc);
  background-color: var(--gray-dcdcdc, #dcdcdc);
}

/* Busy (sending / cancelling): a disabled surface, grey with quiet text (#5c5c5c on #dcdcdc = 4.88:1), whatever the tone; no opacity. After the tones, so it wins. */
.emt-tile--busy {
  background-color: var(--gray-dcdcdc, #dcdcdc);
  border-color: var(--gray-dcdcdc, #dcdcdc);
  color: var(--gray-5c5c5c, #5c5c5c);
}
</style>
