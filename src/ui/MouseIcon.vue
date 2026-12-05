<script setup lang="ts">
import { computed, useId } from 'vue';
import { useI18n } from 'vue-i18n';
import type { MouseGesture } from './mouse';
import PixelPicture from './PixelPicture.vue';
import { useUiPreferencesStore } from './preferences';

const props = defineProps<MouseGesture>();
const { t } = useI18n();
const clip = useId();
const label = computed(() =>
  [t(`mouse.${props.button}`), props.action ? t(`mouse.${props.action}`) : '']
    .filter(Boolean)
    .join(' '),
);
/** The click count shown beside the mouse. */
const count = computed(() =>
  props.action === 'double' ? '2' : props.action === 'triple' ? '3' : '',
);
/**
 * While the retro icons are on, each gesture shows its pixel frames. The wosdx-icons repository
 * draws them for the 1x, 1.5x and 2x display scales of a 32 x 24 CSS pixel icon, named
 * <button>-<action>-<width>x<height>.png, or wheel-<width>x<height>.png for the wheel. A button
 * without an action shows its click. scripts/retro-icons.test.mjs checks the names and sizes.
 */
const files: Record<string, string> = import.meta.glob('./retro-mouse/*.png', {
  eager: true,
  import: 'default',
});
const preferences = useUiPreferencesStore();
const retro = computed(() => {
  if (preferences.resolvedAppIcon !== 'retro') return undefined;
  const name = props.button === 'wheel' ? 'wheel' : `${props.button}-${props.action ?? 'click'}`;
  const [x1, x15, x2] = ['32x24', '48x36', '64x48'].map(
    (size) => files[`./retro-mouse/${name}-${size}.png`],
  );
  return x1 && x15 && x2 ? ([x1, x15, x2] as const) : undefined;
});
</script>
<template>
  <span
    v-if="retro"
    class="mouse-icon retro"
    role="img"
    :aria-label="label"
    ><PixelPicture
      :frames="retro"
      :width="32"
      :height="24"
  /></span>
  <svg
    v-else
    class="mouse-icon"
    viewBox="0 0 26 24"
    role="img"
    :aria-label="label"
  >
    <defs>
      <clipPath :id="clip">
        <rect
          x="4"
          y="2"
          width="12"
          height="20"
          rx="6"
        />
      </clipPath>
    </defs>
    <!-- The pressed button is filled. -->
    <rect
      v-if="button === 'left' || button === 'right'"
      :x="button === 'left' ? 4 : 10"
      y="2"
      width="6"
      height="8"
      fill="currentColor"
      :clip-path="`url(#${clip})`"
    />
    <rect
      class="body"
      x="4"
      y="2"
      width="12"
      height="20"
      rx="6"
      fill="none"
      stroke="currentColor"
    />
    <path
      d="M4 10h12M10 2v8"
      fill="none"
      stroke="currentColor"
      stroke-width="1"
    />
    <rect
      x="8.8"
      y="4"
      width="2.4"
      height="4"
      rx="1.2"
      :fill="button === 'middle' || button === 'wheel' ? 'currentColor' : 'none'"
      stroke="currentColor"
      stroke-width="0.8"
    />
    <!-- Wheel: up and down arrows. Drag: a two-way arrow. Clicks: the count. -->
    <path
      v-if="button === 'wheel'"
      d="M21 3l2.5 3h-5ZM21 21l2.5-3h-5Z"
      fill="currentColor"
    />
    <path
      v-else-if="action === 'drag'"
      d="M17.5 16h8M17.5 16l2-2M17.5 16l2 2M25.5 16l-2-2M25.5 16l-2 2"
      fill="none"
      stroke="currentColor"
      stroke-width="1.2"
    />
    <text
      v-else-if="count"
      x="21.5"
      y="21"
      text-anchor="middle"
      font-size="9"
      font-weight="600"
      fill="currentColor"
    >
      {{ count }}
    </text>
  </svg>
</template>
<style scoped>
.mouse-icon {
  flex: none;
  width: 21px;
  height: 19px;
  vertical-align: middle;
}
/* The pixel frames are 32 x 24 CSS pixels. The mouse is at their left edge, so a margin keeps it
   apart from the key caps of a chord, as the gap between two key caps. */
.mouse-icon.retro {
  display: inline-flex;
  width: 32px;
  height: 24px;
  margin-left: 2px;
}
/* The mouse body is filled with a tint of its outline color, as the controller icons. */
.body {
  fill: currentColor;
  fill-opacity: 0.16;
}
</style>
