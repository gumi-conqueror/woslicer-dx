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
  // The toolbar commands. A slice marker is a line with a round head, and the playhead is a line
  // with a head that points down, as on the timeline.
  undo: 'M9 4 4 9l5 5M4 9h11a5 5 0 0 1 0 10h-4',
  redo: 'm15 4 5 5-5 5M20 9H9a5 5 0 0 0 0 10h4',
  scissors:
    'M6 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm12 0a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM8.1 14.9 18 3M15.9 14.9 6 3',
  copy: 'M8 8V5.5A1.5 1.5 0 0 1 9.5 4h9A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H16M5.5 8h9A1.5 1.5 0 0 1 16 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 4 18.5v-9A1.5 1.5 0 0 1 5.5 8Z',
  clipboard:
    'M9 4H6.5A1.5 1.5 0 0 0 5 5.5v14A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-14A1.5 1.5 0 0 0 17.5 4H15M9 2.5h6v3H9Z',
  // A dashed selection frame with two markers in it, or with an X.
  marquee:
    'M4 4h3m3 0h4m3 0h3v3m0 3v4m0 3v3h-3m-3 0h-4m-3 0H4v-3m0-3v-4m0-3V4M9.5 7.75a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5Zm0 2.5V16M14.5 7.75a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5Zm0 2.5V16',
  deselect:
    'M4 4h3m3 0h4m3 0h3v3m0 3v4m0 3v3h-3m-3 0h-4m-3 0H4v-3m0-3v-4m0-3V4M9.5 9.5l5 5M14.5 9.5l-5 5',
  marker: 'M8 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm0 4v14M17 11v8M13 15h8',
  remove: 'M8 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm0 4v14M14 12l6 6M20 12l-6 6',
  // Markers that stand on the ticks of a ruler.
  quantize:
    'M3 17h18v4H3ZM6 3.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm0 3V19M12 3.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm0 3V19M18 3.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm0 3V19',
  earlier: 'M17 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm0 4v14M3 13h9M7 9l-4 4 4 4',
  later: 'M7 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm0 4v14M21 13h-9M17 9l4 4-4 4',
  // Two chain links; the same links apart; an arrow around one link.
  link: 'M7.76 20.76 12.76 15.76A3.2 3.2 0 0 0 8.24 11.24L3.24 16.24A3.2 3.2 0 0 0 7.76 20.76ZM15.76 12.76 20.76 7.76A3.2 3.2 0 0 0 16.24 3.24L11.24 8.24A3.2 3.2 0 0 0 15.76 12.76Z',
  unlink:
    'M10.62 17.62 6.62 21.62A3 3 0 0 1 2.38 17.38L6.38 13.38M17.62 10.62 21.62 6.62A3 3 0 0 0 17.38 2.38L13.38 6.38M8 8l1.5 1.5M14.5 14.5 16 16',
  relink:
    'M20 12a8 8 0 1 1-8-8M10 1.5l2.5 2.5-2.5 2.5M11.2 16.2 16.2 11.2A2.4 2.4 0 0 0 12.8 7.8L7.8 12.8A2.4 2.4 0 0 0 11.2 16.2Z',
  // Two track lanes and one marker across both.
  shared: 'M3 7h18v4H3ZM3 14h18v4H3ZM12 1.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm0 4V22',
  magnet: 'M5 3v9a7 7 0 0 0 14 0V3h-4v9a3 3 0 0 1-6 0V3ZM5 7h4M15 7h4',
  // The corners of a viewfinder around the playhead.
  follow: 'M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5M9.5 6.5h5L12 9.5ZM12 9.5V18',
  // FF: the highest #WAV number of the FF limit.
  hex: 'M5 19V5h6M5 12h5M14 19V5h6M14 12h5',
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
