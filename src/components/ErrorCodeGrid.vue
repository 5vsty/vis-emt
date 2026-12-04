<template>
  <div class="emt-grid-wrap">
    <ul class="emt-grid">
      <li v-for="code in codes" :key="code.ErrorCodeId" class="emt-grid__cell">
        <button
          type="button"
          class="emt-tile"
          :class="[{ 'emt-tile--busy': busyCodeId === code.ErrorCodeId }, tileToneOf(code) !== undefined ? `emt-tile--tone-${tileToneOf(code)}` : '']"
          :disabled="busyCodeId !== null"
          :aria-busy="busyCodeId === code.ErrorCodeId"
          @click="emit('select', code)"
        >
          <!-- What a tile shows comes from the module config (ReportPage.TileFields, at most 3), in that order -->
          <template v-for="field in fields" :key="field">
            <span v-if="field === 'Title'" class="emt-tile__title" :title="code.Title">{{ code.Title }}</span>
            <span v-else-if="field === 'Code'" class="emt-tile__meta">{{ code.Code }}</span>
            <span v-else-if="field === 'Status' && errorOf(code) !== undefined && busyCodeId !== code.ErrorCodeId" class="emt-tile__state">
              <!--
                Designer review 2026-12-04: the filled pill of FlexTag at size l (28px, 13.3px), as in the gallery. A tile filled with the tone has the
                surface of that tone, so the tag there has no tone (neutral surface) and stays visible; on a white tile it carries the tone of the status.
              -->
              <FlexTag size="l" :tone="tileToneOf(code) !== undefined ? '' : statusTone(errorOf(code)?.Status ?? '')" :text="statusLabels[errorOf(code)?.Status ?? ''] ?? ''" />
            </span>
            <span v-else-if="field === 'ReportedAt' && errorOf(code) !== undefined" class="emt-tile__meta">{{ formatDateTime(errorOf(code)?.ReportedAt ?? 0) }}</span>
            <span v-else-if="field === 'ErrorNumber' && errorOf(code) !== undefined" class="emt-tile__meta">{{ errorOf(code)?.ErrorNumber }}</span>
          </template>
          <span v-if="busyCodeId === code.ErrorCodeId" class="emt-tile__meta">{{ busyLabel }}</span>
        </button>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { FlexTag } from '@fsdev/tag';
import type { ErrorCodeOption, ErrorSummary } from '@/types';
import type { TileField } from '@/utils/errorCodeGrid';
import { formatDateTime } from '@/utils/format';
import { statusTone, tileTone, type StatusTone } from '@/utils/statusTone';

const props = defineProps<{
  codes: ErrorCodeOption[];
  /** The newest own error per code that a tile shows (new, acknowledged, in progress). */
  errorByCode: ReadonlyMap<string, ErrorSummary>;
  /** What a tile shows, in this order (module config ReportPage.TileFields). */
  fields: readonly TileField[];
  /** Translated text per status. */
  statusLabels: Record<string, string>;
  /** The code that is being sent; all tiles are locked meanwhile so that a double tap sends once. */
  busyCodeId: string | null;
  busyLabel: string;
}>();

const emit = defineEmits<{
  (event: 'select', code: ErrorCodeOption): void;
}>();

function errorOf(code: ErrorCodeOption): ErrorSummary | undefined {
  return props.errorByCode.get(code.ErrorCodeId);
}

/** The tone that fills a tile follows the status of its newest error (StatusColors, for the statuses in ReportPage.ColoredTiles); otherwise the tile stays white. */
function tileToneOf(code: ErrorCodeOption): StatusTone | undefined {
  const error = errorOf(code);
  return error === undefined ? undefined : tileTone(error.Status);
}
</script>

<style scoped>
/*
 * The tiles are the screen of an operator: big, the name of the problem first. The columns follow the width of the grid itself (container
 * query), not the width of the screen, so the same grid fits the page, the narrow report window next to another screen and a phone:
 * 4 columns from 1400 px, 3 from 760 px, 2 from 480 px, otherwise one per row.
 */
.emt-grid-wrap {
  container-type: inline-size;
}

.emt-grid {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.75rem;
  grid-template-columns: minmax(0, 1fr);
}

/* Every tile of a row is as tall as the tallest one (long titles wrap). */
.emt-grid__cell {
  display: flex;
}

.emt-tile {
  flex: 1;
  width: 100%;
  min-height: 4.5rem;
  padding: 0.75rem 1rem;
  border: 0;
  border-radius: 8px;
  background: var(--color-background, #fff);
  color: var(--color-text, #222);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
  font: inherit;
  line-height: 1.25;
  overflow-wrap: anywhere;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 12px;
  text-align: left;
  transition: background-color 0.3s ease;
  /* Touch: no double-tap zoom delay and no grey flash; nothing depends on hover. */
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}

/* A long title is cut after two lines (the full text is the tooltip), so all tiles keep their height. */
.emt-tile__title {
  max-width: 100%;
  font-size: 1.05rem;
  font-weight: 600;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  overflow-wrap: normal;
  word-break: break-word;
}

/* Supporting information (code, time, number) stays small and quiet next to the title. */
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

/* A tile filled with the tone of its status: the same host variables as the surface of the tag of that tone (--fstag-<tone>-bg), so tile and tag match. */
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

/* Two or more columns: big centred tiles for a finger. */
@container (min-width: 480px) {
  .emt-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .emt-tile {
    min-height: 7.5rem;
    align-items: center;
    text-align: center;
  }

  .emt-tile__title {
    font-size: 1.15rem;
  }
}

@container (min-width: 760px) {
  .emt-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@container (min-width: 1400px) {
  .emt-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
</style>
