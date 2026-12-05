<script setup lang="ts">
import { computed } from 'vue';
import AppIcon from '../ui/AppIcon.vue';
import PixelPicture from '../ui/PixelPicture.vue';
import { useUiPreferencesStore } from '../ui/preferences';
import YuanconIcon from './YuanconIcon.vue';

/**
 * The icon of an input device. While the retro icons are on, a device with a retro picture shows
 * it. The wosdx-icons repository draws its frames for the 1x, 1.5x and 2x display scales, named
 * <device>-<width>x<height>.png; scripts/retro-icons.test.mjs checks the names and sizes.
 */
const props = defineProps<{ device: 'keyboard' | 'gamepad' | 'yuancon' }>();
const files: Record<string, string> = import.meta.glob('./retro-devices/*.png', {
  eager: true,
  import: 'default',
});
const preferences = useUiPreferencesStore();
const retro = computed(() => {
  if (preferences.resolvedAppIcon !== 'retro') return undefined;
  const [x1, x15, x2] = Object.entries(files)
    .flatMap(([path, url]) => {
      const name = /\/([a-z]+)-(\d+)x(\d+)\.png$/.exec(path);
      return name?.[1] === props.device ? [{ url, width: +name[2], height: +name[3] }] : [];
    })
    .sort((a, b) => a.width - b.width);
  return x1 && x15 && x2
    ? { frames: [x1.url, x15.url, x2.url] as const, width: x1.width, height: x1.height }
    : undefined;
});
</script>

<template>
  <PixelPicture
    v-if="retro"
    :frames="retro.frames"
    :width="retro.width"
    :height="retro.height"
  />
  <YuanconIcon v-else-if="device === 'yuancon'" />
  <AppIcon
    v-else
    :name="device"
  />
</template>
