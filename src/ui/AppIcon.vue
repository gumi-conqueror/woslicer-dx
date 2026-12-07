<script setup lang="ts">
import { computed } from 'vue';
import PixelPicture from './PixelPicture.vue';
import { useUiPreferencesStore } from './preferences';

const props = defineProps<{ name: keyof typeof paths }>();
const paths = {
  keyboard: 'M2 5h20v14H2ZM5 9h1m3 0h1m3 0h1m3 0h1M5 12h1m3 0h1m3 0h1m3 0h1M7 16h10',
  gamepad: 'M7 7h10c4 0 6 12 3 12l-5-4H9l-5 4C1 19 3 7 7 7ZM7 9v5m-2-2h4m7-2h.1m2 3h.1',
  wave: 'M3 10v4m4-8v12m5-16v20m5-16v12m4-8v4',
  grip: 'M9 6h.1m6 0h.1M9 12h.1m6 0h.1M9 18h.1m6 0h.1',
  chevron: 'm6 9 6 6 6-6',
  // The power symbol: a line in a circle that is open at the top.
  power: 'M12 3v9M17.14 6.87a8 8 0 1 1-10.28 0',
  'chevron-up': 'm6 15 6-6 6 6',
  globe:
    'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3c2.4 2.5 3.6 5.5 3.6 9s-1.2 6.5-3.6 9M12 3c-2.4 2.5-3.6 5.5-3.6 9s1.2 6.5 3.6 9',
  play: 'm8 4 12 8-12 8Z',
  record: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z',
  pause: 'M8 4v16M16 4v16',
  stop: 'M5 5h14v14H5Z',
  cuts: 'M8 3v18M16 3v18M3 8h5m8 8h5',
  detect: 'M3 17 7 7l5 13 5-16 4 9',
  output: 'M12 16V3m-5 5 5-5 5 5M4 14v7h16v-7',
  // Three faders, as on a mixing desk.
  sliders: 'M6 3v10M6 16v5M4 13h4v3H4ZM12 3v3M12 9v12M10 6h4v3h-4ZM18 3v7M18 13v8M16 10h4v3h-4Z',
  notes: 'M9 18V5l11-2v13M9 8l11-2M9 18c0 4-6 5-6 1s6-5 6-1Zm11-2c0 4-6 5-6 1s6-5 6-1Z',
  help: 'M4 3v14l3.5-3.5 2.5 5.5 2-1-2.5-5.5H14ZM15.5 6.5a2.5 2.5 0 1 1 3.75 2.17c-.8.46-1.25 1.03-1.25 1.83v1M18 14.5h.1',
  close: 'm6 6 12 12M6 18 18 6',
  minimize: 'M5 12h14',
  maximize: 'M5 5h14v14H5Z',
  restore: 'M8 8V4h12v12h-4M4 8h12v12H4Z',
} as const;
// Some icons have a retro look: pixel frames for 1x, 1.5x and 2x displays, drawn in the
// wosdx-icons repository. scripts/retro-icons.test.mjs checks that each of these icons has all
// three frames.
const files: Partial<Record<string, string>> = import.meta.glob('./retro-icons/*.png', {
  eager: true,
  import: 'default',
});
const preferences = useUiPreferencesStore();
const retro = computed(() => {
  if (preferences.resolvedAppIcon !== 'retro') return undefined;
  const [x1, x15, x2] = [16, 24, 32].map(
    (size) => files[`./retro-icons/${props.name}-${size}.png`],
  );
  return x1 && x15 && x2 ? ([x1, x15, x2] as const) : undefined;
});
</script>

<template>
  <PixelPicture
    v-if="retro"
    class="app-icon"
    :frames="retro"
  />
  <svg
    v-else
    class="app-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path :d="paths[name]" />
  </svg>
</template>

<style scoped>
.app-icon {
  width: 18px;
  height: 18px;
  flex: none;
  vertical-align: middle;
}
</style>
