<script setup lang="ts">
/**
 * The frames of a pixel image of `width` x `height` CSS pixels, each drawn for one display scale:
 * 1x, 1.5x and 2x. Without a height, the image is square.
 */
const props = withDefaults(
  defineProps<{
    frames: readonly [x1: string, x15: string, x2: string];
    width?: number;
    height?: number;
  }>(),
  { width: 16, height: undefined },
);
</script>

<template>
  <!-- Chromium picks the 2x image of a srcset at 1.5x, so media queries choose the frame. The
       size is inline, so that a rule for the line icons of the same class keeps the frames. -->
  <picture
    class="pixel-picture"
    :style="{ width: `${props.width}px`, height: `${props.height ?? props.width}px` }"
  >
    <source
      media="(min-resolution: 1.75dppx)"
      :srcset="frames[2]"
    />
    <source
      media="(min-resolution: 1.25dppx)"
      :srcset="frames[1]"
    />
    <img
      :src="frames[0]"
      :width="props.width"
      :height="props.height ?? props.width"
      alt=""
      draggable="false"
    />
  </picture>
</template>

<style scoped>
.pixel-picture {
  display: inline-flex;
  flex: none;
  vertical-align: middle;
}
/* The classic theme embosses a disabled icon (classic.css). */
:disabled .pixel-picture {
  filter: grayscale(1);
  opacity: 0.45;
}
</style>
