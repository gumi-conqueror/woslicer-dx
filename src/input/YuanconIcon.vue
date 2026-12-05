<script setup lang="ts">
import { computed, useId } from 'vue';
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
/** The turntable direction to show: the guide control, or the live direction. */
const turn = computed(
  () => props.control ?? (props.direction ? (props.direction > 0 ? 'positive' : 'negative') : ''),
);
const layers = computed(() => {
  if (preferences.resolvedAppIcon !== 'retro' || !props.numbered) return undefined;
  const names = [
    'yuancon',
    ...YUANCON_KEYS.filter((_, bit) => (props.keys ?? 0) & (1 << bit)).map(
      (key) => `yuancon-${key}`,
    ),
    ...(turn.value ? [`yuancon-${turn.value}`] : []),
  ];
  const found = names.flatMap((name) => {
    const layer = frames(name, ['136x64', '204x96', '272x128']);
    return layer ? [{ name, frames: layer }] : [];
  });
  return found.length === names.length ? found : undefined;
});
/**
 * The flat drawings follow the retro pictures: the platter is solid with a light center, the
 * keys 2, 4 and 6 are solid and the keys 1, 3, 5 and 7 are outlined, as the black and white keys
 * of the controller. A held key and a turning platter take the accent color. The center, the
 * circle arrow of a direction and the numbers on solid keys are cut out of the solid parts.
 */
const mask = useId();
const keys = computed(() =>
  [
    { bit: 0, x: 27, y: 16 },
    { bit: 1, x: 32, y: 3 },
    { bit: 2, x: 37, y: 16 },
    { bit: 3, x: 42, y: 3 },
    { bit: 4, x: 47, y: 16 },
    { bit: 5, x: 52, y: 3 },
    { bit: 6, x: 57, y: 16 },
  ].map((key) => {
    const lit = ((props.keys ?? 0) & (1 << key.bit)) !== 0;
    return { ...key, lit, solid: lit || key.bit % 2 === 1 };
  }),
);
/** The circle arrow of the positive direction about (12, 12); the negative arrow is its mirror. */
const ARROW = { ring: 'M17.63 8.75A6.5 6.5 0 1 1 12 5.5', head: 'M14.8 5.5 11.8 3v5Z' };
const mirror = computed(() => (turn.value === 'negative' ? 'matrix(-1 0 0 1 24 0)' : ''));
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
    v-else-if="control && !numbered"
    class="yuancon-icon turntable"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <mask :id="mask">
      <rect
        width="24"
        height="24"
        fill="#fff"
      />
      <circle
        cx="12"
        cy="12"
        r="2.6"
      />
      <g :transform="mirror">
        <path
          :d="ARROW.ring"
          fill="none"
          stroke="#000"
          stroke-width="1.6"
        />
        <path :d="ARROW.head" />
      </g>
    </mask>
    <circle
      class="solid"
      cx="12"
      cy="12"
      r="10.2"
      :mask="`url(#${mask})`"
    />
  </svg>
  <svg
    v-else
    class="yuancon-icon"
    viewBox="0 0 68 32"
    aria-hidden="true"
  >
    <mask :id="mask">
      <rect
        width="68"
        height="32"
        fill="#fff"
      />
      <circle
        cx="12"
        cy="16"
        r="3"
      />
      <g
        v-if="turn"
        :transform="`translate(0 4) ${mirror}`"
      >
        <path
          :d="ARROW.ring"
          fill="none"
          stroke="#000"
          stroke-width="1.6"
        />
        <path :d="ARROW.head" />
      </g>
      <template v-if="numbered">
        <text
          v-for="key in keys.filter((item) => item.solid)"
          :key="key.bit"
          :x="key.x + 4"
          :y="key.y + 8.5"
          text-anchor="middle"
          font-size="7"
          font-weight="600"
        >
          {{ key.bit + 1 }}
        </text>
      </template>
    </mask>
    <g :mask="`url(#${mask})`">
      <circle
        :class="turn ? 'lit' : 'solid'"
        cx="12"
        cy="16"
        r="10.2"
      />
      <rect
        v-for="key in keys.filter((item) => item.solid)"
        :key="key.bit"
        :class="key.lit ? 'lit' : 'solid'"
        :x="key.x"
        :y="key.y"
        width="8"
        height="12"
        rx="1"
      />
    </g>
    <template
      v-for="key in keys.filter((item) => !item.solid)"
      :key="key.bit"
    >
      <rect
        class="outlined"
        :x="key.x"
        :y="key.y"
        width="8"
        height="12"
        rx="1"
      />
      <text
        v-if="numbered"
        :x="key.x + 4"
        :y="key.y + 8.5"
        text-anchor="middle"
        font-size="7"
        font-weight="600"
        fill="currentColor"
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
.yuancon-icon.turntable {
  width: 24px;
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
/* Solid parts are in the text color, outlined keys carry a light tint of it, and lit parts take
   the accent color. The stroke keeps solid and outlined keys the same size. */
.solid,
.lit,
.outlined {
  stroke-width: 1.2;
}
.solid {
  fill: currentColor;
  stroke: currentColor;
}
.lit {
  fill: var(--el-color-primary);
  stroke: var(--el-color-primary);
}
.outlined {
  fill: currentColor;
  fill-opacity: 0.16;
  stroke: currentColor;
}
</style>
