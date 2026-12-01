<template>
  <span class="emt-status-tag" :style="onColor ? { background: 'var(--background-primary-interface, #fff)', color: statusColor(status).color } : statusColor(status)">{{ label }}</span>
</template>

<script setup lang="ts">
import { statusColor } from '@/utils/statusTone';

/** A status as a small pill, like the status tags of the UI kit tables; the colours come from the module config (utils/statusTone.ts). */
/** `onColor`: the tag sits on a surface that already has the status colour (a tile of the operator page); it is white with the status text colour then. */
withDefaults(defineProps<{ status: string; label: string; onColor?: boolean }>(), { onColor: false });
</script>

<style scoped>
/* Same look as the status labels of the device table (DeviceManager.vue .status-label): bold, upper case, 13.3px, 4px corners. */
.emt-status-tag {
  display: inline-block;
  width: fit-content;
  padding: 4px 10px;
  border-radius: 4px;
  font-size: 13.3px;
  font-weight: 700;
  line-height: 1.2;
  text-align: center;
  text-transform: uppercase;
  white-space: nowrap;
}
</style>
