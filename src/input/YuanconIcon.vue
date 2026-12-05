<script setup lang="ts">
import { computed } from 'vue';
import PixelPicture from '../ui/PixelPicture.vue';
import { useUiPreferencesStore } from '../ui/preferences';
import { YUANCON_KEYS, type YuanconGuideControl } from './yuancon/protocol';
const props = defineProps<{
  control?: YuanconGuideControl;
  keys?: number;
  direction?: number;
  numbered?: boolean;
}>();
/**
 * While the retro icons are on, a turntable direction shows the turntable icon of 24 CSS pixels,
 * and the numbered YuanCon shows a picture of 136 x 64 CSS pixels in layers: the controller, a
 * lit key for each held key, and the arrow of the turntable direction. The wosdx-icons repository
 * draws them for the 1x, 1.5x and 2x display scales; scripts/retro-icons.test.mjs checks the names
 * and sizes.
 */
const files: Record<string, string> = import.meta.glob('./retro-yuancon/*.png', {
  eager: true,
  import: 'default',
});
const preferences = useUiPreferencesStore();
function frames(name: string, sizes: readonly string[]) {
  const [x1, x15, x2] = sizes.map((size) => files[`./retro-yuancon/${name}-${size}.png`]);
  return x1 && x15 && x2 ? ([x1, x15, x2] as const) : undefined;
}
const turntable = computed(() =>
  preferences.resolvedAppIcon === 'retro' && props.control && !props.numbered
    ? frames(props.control, ['24', '36', '48'])
    : undefined,
);
const layers = computed(() => {
  if (preferences.resolvedAppIcon !== 'retro' || !props.numbered) return undefined;
  const turn =
    props.control ?? (props.direction ? (props.direction > 0 ? 'positive' : 'negative') : '');
  const names = [
    'yuancon',
    ...YUANCON_KEYS.filter((_, bit) => (props.keys ?? 0) & (1 << bit)).map(
      (key) => `yuancon-${key}`,
    ),
    ...(turn ? [`yuancon-${turn}`] : []),
  ];
  const found = names.flatMap((name) => {
    const layer = frames(name, ['136x64', '204x96', '272x128']);
    return layer ? [{ name, frames: layer }] : [];
  });
  return found.length === names.length ? found : undefined;
});
const keyPositions = [
  { bit: 0, x: 27, y: 16 },
  { bit: 1, x: 32, y: 3 },
  { bit: 2, x: 37, y: 16 },
  { bit: 3, x: 42, y: 3 },
  { bit: 4, x: 47, y: 16 },
  { bit: 5, x: 52, y: 3 },
  { bit: 6, x: 57, y: 16 },
];
</script>
<template>
  <span
    v-if="turntable"
    class="yuancon-turntable"
    aria-hidden="true"
    ><PixelPicture
      :frames="turntable"
      :width="24"
  /></span>
  <span
    v-else-if="layers"
    class="yuancon-layers"
    aria-hidden="true"
    ><PixelPicture
      v-for="layer in layers"
      :key="layer.name"
      :frames="layer.frames"
      :width="136"
      :height="64"
  /></span>
  <svg
    v-else
    class="yuancon-icon"
    viewBox="0 0 68 32"
    fill="currentColor"
    fill-opacity="0.16"
    stroke="currentColor"
    stroke-width="1.5"
    aria-hidden="true"
  >
    <circle
      cx="12"
      cy="16"
      r="10"
      :class="{ active: direction || control === 'positive' || control === 'negative' }"
    />
    <circle
      cx="12"
      cy="16"
      r="3"
    />
    <path
      v-if="control === 'positive'"
      fill="none"
      d="M5 14a7 7 0 0 1 12-3m-4 0h4V7"
    />
    <path
      v-if="control === 'negative'"
      fill="none"
      d="M19 14A7 7 0 0 0 7 11m4 0H7V7"
    />
    <rect
      v-for="key in keyPositions"
      :key="key.bit"
      :x="key.x"
      :y="key.y"
      width="8"
      height="12"
      rx="1"
      :class="{ active: ($props.keys ?? 0) & (1 << key.bit) }"
    />
    <template v-if="numbered">
      <text
        v-for="key in keyPositions"
        :key="key.bit"
        :x="key.x + 4"
        :y="key.y + 8.5"
        text-anchor="middle"
        font-size="7"
        fill="currentColor"
        fill-opacity="1"
        stroke="none"
      >
        {{ key.bit + 1 }}
      </text>
    </template>
  </svg>
</template>
<style scoped>
.yuancon-icon {
  width: 51px;
  height: 24px;
  flex: none;
  vertical-align: middle;
}
.yuancon-turntable {
  display: inline-flex;
  flex: none;
  vertical-align: middle;
}
/* The layers of the retro picture lie on top of each other. */
.yuancon-layers {
  display: inline-grid;
  flex: none;
  vertical-align: middle;
}
.yuancon-layers > * {
  grid-area: 1 / 1;
}
/* Bodies carry a light tint of the outline color. Active parts take the accent
   color with a light fill, so arrows and key numbers on them stay readable. */
.active {
  fill: var(--el-color-primary);
  fill-opacity: 0.3;
  stroke: var(--el-color-primary);
  stroke-width: 2;
}
</style>
