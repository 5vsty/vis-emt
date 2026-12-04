<template>
  <FlexStack direction="row" gap="s" wrap>
    <FlexButton type="Error" size="M" icon-type="icon-trash" :text="$translate('EMT_DELETE')" :handle-click="onConfirm" />
    <FlexButton type="Secondary" size="M" icon-type="icon-cross" :text="$translate('EMT_CANCEL')" :handle-click="closeOverlay" />
  </FlexStack>
</template>

<script setup lang="ts">
import { FlexStack } from '@fsdev/base';
import { FlexButton } from '@fsdev/button';

/**
 * Footer for delete confirmations shown with showOverlay of @fsdev/overlay — the package only ships a
 * single "Understood" footer. FlexOverlay passes footerProps plus its own closeOverlay.
 */
const props = defineProps<{
  confirm: () => void;
  closeOverlay: () => void;
}>();

function onConfirm() {
  props.confirm();
  props.closeOverlay();
}
</script>
