<script setup lang="ts">
/** The frames of a 16 CSS pixel image, each drawn for one display scale: 1x, 1.5x and 2x. */
defineProps<{ frames: readonly [x1: string, x15: string, x2: string] }>();
</script>

<template>
  <!-- Chromium picks the 2x image of a srcset at 1.5x, so media queries choose the frame. The
       size is inline, so that a rule for the line icons of the same class keeps the frames. -->
  <picture
    class="pixel-picture"
    style="width: 16px; height: 16px"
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
      width="16"
      height="16"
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
