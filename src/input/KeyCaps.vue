<script setup lang="ts">
import { computed } from 'vue';
import { useUiPreferencesStore } from '../ui/preferences';
import { chordKeys, type KeyChord } from './bindings';

/**
 * Keys drawn as key caps: the keys of one chord, or several chords separated
 * by a slash, for example Ctrl+Z / Ctrl+Y. While the retro icons are on, each key is a beige key
 * cap. The labels can be any key, so the wosdx-icons repository draws only the frame of the key
 * cap, for the 1x, 1.5x and 2x display scales; the key shows it as a border image around its
 * label. scripts/retro-icons.test.mjs checks the frame sizes.
 */
const props = defineProps<{ keys?: readonly string[]; chords?: readonly KeyChord[] }>();
const preferences = useUiPreferencesStore();
const groups = computed(() => {
  if (props.keys) return [props.keys];
  const labels = (props.chords ?? []).map(chordKeys);
  // Chords that look the same, such as + with or without Shift, are shown once.
  return labels.filter(
    (keys, index) => labels.findIndex((other) => other.join('+') === keys.join('+')) === index,
  );
});
</script>
<template>
  <span
    class="key-caps"
    :class="{ retro: preferences.resolvedAppIcon === 'retro' }"
    ><template
      v-for="(group, index) in groups"
      :key="index"
      ><span
        v-if="index"
        class="separator"
        >/</span
      ><kbd
        v-for="key in group"
        :key="key"
        >{{ key }}</kbd
      ></template
    ></span
  >
</template>
<style scoped>
.key-caps {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  vertical-align: middle;
}
.separator {
  margin: 0 3px;
  color: var(--el-text-color-secondary);
}
kbd {
  min-width: 16px;
  padding: 0 4px;
  border: 1px solid var(--el-border-color);
  border-bottom-width: 2px;
  border-radius: var(--el-border-radius-small);
  background: var(--el-fill-color-blank);
  color: var(--el-text-color-regular);
  font:
    600 10px / 15px 'Consolas',
    monospace;
  text-align: center;
}
/* The frame of the retro key cap has borders of 2 CSS pixels at the top and the sides, and of
   4 CSS pixels at the bottom, where the front side of the key shows. Its middle pixel fills the
   top face. As in PixelPicture.vue, media queries choose the frame of the display scale. */
.retro kbd {
  padding: 0 3px;
  border-width: 2px 2px 4px;
  border-style: solid;
  border-radius: 0;
  border-image: url('./retro-keycap/keycap-5x7.png') 2 2 4 fill;
  background: none;
  color: #4e4a40;
  line-height: 13px;
  image-rendering: pixelated;
}
@media (min-resolution: 1.25dppx) {
  .retro kbd {
    border-image-source: url('./retro-keycap/keycap-7x10.png');
    border-image-slice: 3 3 6 fill;
  }
}
@media (min-resolution: 1.75dppx) {
  .retro kbd {
    border-image-source: url('./retro-keycap/keycap-9x13.png');
    border-image-slice: 4 4 8 fill;
  }
}
</style>
