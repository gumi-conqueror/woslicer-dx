<script setup lang="ts">
/**
 * The retro picture of the places where no audio is loaded: the device of the retro app icon,
 * with a flat line on its screen. The wosdx-icons repository renders the frames.
 */
import PixelPicture from './PixelPicture.vue';
import x1 from './retro-pictures/empty-32.png';
import x15 from './retro-pictures/empty-48.png';
import x2 from './retro-pictures/empty-64.png';
</script>

<template>
  <PixelPicture
    :width="32"
    :frames="[x1, x15, x2]"
  />
</template>
