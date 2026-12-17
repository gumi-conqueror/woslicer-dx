<script setup lang="ts">
import { computed } from 'vue';
import AppIcon from '../ui/AppIcon.vue';
import PixelPicture from '../ui/PixelPicture.vue';
import { useRetroImages } from '../ui/retro-images';
import YuanconIcon from './YuanconIcon.vue';

/**
 * The icon of an input device. While the retro icons are on, a device with a retro image shows
 * it, in the size of its frames; scripts/retro-icons.test.mjs checks the names and sizes.
 */
const props = defineProps<{ device: 'keyboard' | 'gamepad' | 'yuancon' }>();
const retroImage = useRetroImages(
  import.meta.glob('./retro-devices/*.png', { eager: true, import: 'default' }),
);
const retro = computed(() => retroImage(props.device));
</script>

<template>
  <PixelPicture
    v-if="retro"
    v-bind="retro"
  />
  <YuanconIcon v-else-if="device === 'yuancon'" />
  <AppIcon
    v-else
    :name="device"
  />
</template>
