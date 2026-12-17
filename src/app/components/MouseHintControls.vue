<script setup lang="ts">
import KeyCaps from '../../input/KeyCaps.vue';
import MouseIcon from '../../ui/MouseIcon.vue';
import type { MouseHint } from '../hint-areas';

/**
 * The controls of a mouse action: the held keys as key caps, then the mouse gesture. The controls
 * panel and the user guide show them beside the text of the action.
 */
defineProps<{ hint: MouseHint }>();
</script>

<template>
  <KeyCaps
    v-if="hint.keys"
    :keys="hint.keys"
  /><MouseIcon
    v-if="hint.mouse"
    v-bind="hint.mouse"
  />
</template>
