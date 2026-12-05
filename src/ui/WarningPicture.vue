<script setup lang="ts">
/**
 * The retro picture of a warning in a message box, as in classic Windows. The wosdx-icons
 * repository draws the frames.
 */
import PixelPicture from './PixelPicture.vue';
import x1 from './retro-pictures/warning-32.png';
import x15 from './retro-pictures/warning-48.png';
import x2 from './retro-pictures/warning-64.png';
</script>

<template>
  <PixelPicture
    :width="32"
    :frames="[x1, x15, x2]"
  />
</template>
