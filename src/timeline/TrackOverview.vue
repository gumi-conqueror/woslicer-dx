<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { useDevicePixelRatio, useResizeObserver } from '@vueuse/core';
import { useI18n } from 'vue-i18n';
import { useEditorStore } from '../slicing/editor-store';
import { useUiPreferencesStore } from '../ui/preferences';
import { paletteFor } from '../ui/palette';
import { drawOverview, OVERVIEW_HEIGHT, setupCanvas } from './render';
import { sampleToTick } from '../core/timebase';
import { dragZoomFactor } from '../core/zoom';
import { keepTaps } from './gestures';
const overviewHeightCss = `${OVERVIEW_HEIGHT}px`;
import type { LoadingActivity } from '../workspace/workspace';

const props = defineProps<{
  trackId: string;
  loading?: LoadingActivity | null;
}>();
const { t } = useI18n();
const editor = useEditorStore();
const preferences = useUiPreferencesStore();
const palette = computed(() => paletteFor(preferences.theme));
const canvas = useTemplateRef<HTMLCanvasElement>('canvas');
const surface = useTemplateRef<HTMLElement>('surface');
const size = ref({ width: 0, height: OVERVIEW_HEIGHT });
const { pixelRatio } = useDevicePixelRatio();
let frame = 0;
let pointer: number | null = null;
const current = computed(() => editor.track.trackId === props.trackId);
// Other tracks draw their own audio without the viewport box and do not scroll the view.
const snapshot = computed(() => {
  const session = editor.sessions.get(props.trackId);
  return {
    source: session?.source ?? null,
    peaks: session?.peaks ?? null,
    timeBase: editor.timeBaseOf(props.trackId),
    scrollTick: editor.scrollTick,
    pxPerTick: editor.pxPerTick,
    timelineTicks: editor.timelineTicks,
  };
});

/**
 * The loading box: as long as the declared audio on the timeline that the
 * project will have with it, filled as far as decoding has come. Without a
 * declared length, it covers the whole row.
 */
const loadingBox = computed(() => {
  const audio = props.loading?.audio;
  if (!audio?.frames) return null;
  const ticks = Math.max(0, sampleToTick(audio.frames, editor.timeBaseAt(audio.sampleRate)));
  const timeline = editor.timelineLength({ trackId: props.trackId, ticks });
  return {
    width: `${(100 * Math.min(1, ticks / timeline)).toFixed(3)}%`,
    done: `${(100 * Math.min(1, audio.decoded / audio.frames)).toFixed(3)}%`,
  };
});
/**
 * The rough waveform of the decoded part, as a closed path in a box as wide as its parts
 * and 2 high: the highest samples from left to right, then the lowest back.
 */
const roughWave = computed(() => {
  const rough = props.loading?.audio?.rough;
  if (!rough?.minMax.length) return null;
  const { minMax } = rough;
  const count = minMax.length / 2;
  const points: string[] = [];
  for (let part = 0; part < count; part++)
    points.push(`${part + 0.5} ${(1 - minMax[2 * part + 1]).toFixed(3)}`);
  for (let part = count - 1; part >= 0; part--)
    points.push(`${part + 0.5} ${(1 - minMax[2 * part]).toFixed(3)}`);
  return { viewBox: `0 0 ${rough.parts} 2`, path: `M${points.join('L')}Z` };
});
function measure(): void {
  size.value = {
    width: surface.value?.clientWidth ?? 0,
    height: surface.value?.clientHeight ?? OVERVIEW_HEIGHT,
  };
}
function invalidate(): void {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    if (!canvas.value || size.value.width <= 0) return;
    const context = setupCanvas(canvas.value, { ...size.value, dpr: pixelRatio.value || 1 });
    if (context)
      drawOverview(
        context,
        snapshot.value,
        size.value,
        current.value ? editor.viewportWidth : null,
        palette.value,
      );
  });
}
// setupCanvas assigns a pixel CSS size. Observe the fluid wrapper so opening modules,
// resizing the window or the track list cannot leave that canvas at its previous size.
useResizeObserver(surface, measure);
onMounted(measure);
watch([size, pixelRatio, palette, () => editor.viewportWidth, snapshot, current], invalidate);
function seek(event: PointerEvent): void {
  if (props.loading || !canvas.value || size.value.width <= 0) return;
  const ratio = (event.clientX - canvas.value.getBoundingClientRect().left) / size.value.width;
  const span = editor.viewportWidth / editor.pxPerTick;
  editor.setScrollTick(ratio * editor.timelineTicks - span / 2);
}
/** A drag also zooms with its vertical distance: up zooms in, down zooms out. */
let zoomStart = { y: 0, scale: 1 };
const dragCursor = ref('default');
function down(event: PointerEvent): void {
  if (props.loading || event.button !== 0 || pointer !== null || !current.value) return;
  event.preventDefault();
  pointer = event.pointerId;
  zoomStart = { y: event.clientY, scale: editor.pxPerTick };
  dragCursor.value = 'move';
  canvas.value?.setPointerCapture(event.pointerId);
  seek(event);
}
function drag(event: PointerEvent): void {
  if (event.pointerId !== pointer) return;
  const factor = dragZoomFactor(event.clientY - zoomStart.y);
  editor.zoomAt(editor.scrollTick, (zoomStart.scale * factor) / editor.pxPerTick);
  seek(event);
}
function end(event: PointerEvent): void {
  if (event.pointerId !== pointer) return;
  pointer = null;
  dragCursor.value = 'default';
}
onBeforeUnmount(() => cancelAnimationFrame(frame));
</script>

<template>
  <div
    ref="surface"
    class="track-overview-container"
    data-hint-area="overview"
    :class="{ 'is-loading': !!loading }"
  >
    <canvas
      ref="canvas"
      class="track-overview"
      :style="{ cursor: dragCursor }"
      @pointerdown="down"
      @pointermove="drag"
      @pointerup="end"
      @pointercancel="end"
      @lostpointercapture="end"
      @click="keepTaps"
    />
    <div
      v-if="loading"
      class="track-loading"
      role="status"
      aria-live="polite"
      :aria-label="t(`loading.${loading.stage}`)"
      :data-media-id="loading.mediaId"
      :style="loadingBox ? { width: loadingBox.width } : undefined"
    >
      <div
        v-if="loadingBox"
        class="track-loading-done"
        :style="{ width: loadingBox.done }"
      />
      <svg
        v-if="roughWave"
        class="track-loading-wave"
        :viewBox="roughWave.viewBox"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          :d="roughWave.path"
          :fill="palette.wave"
        />
      </svg>
    </div>
  </div>
</template>

<style scoped>
/* The overview fills the row below the name line. */
.track-overview-container {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: v-bind(overviewHeightCss);
  overflow: hidden;
}
.is-loading .track-overview {
  visibility: hidden;
  pointer-events: none;
}
/* The effect overlays the existing thumbnail; loading never changes its box.
   With a known audio length, the box ends where the audio ends. */
.track-loading {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-right: 1px solid var(--el-color-primary-light-5);
  background: var(--wos-panel-header);
}
/* The decoded part of the audio, under the animation, which keeps moving until the track is ready. */
.track-loading-done {
  position: absolute;
  z-index: 0;
  inset: 0 auto 0 0;
  border-right: 2px solid var(--el-color-primary);
  background: rgba(var(--el-color-primary-rgb), 0.18);
}
/* The rough waveform of the decoded part, over that part and under the animation. */
.track-loading-wave {
  position: absolute;
  z-index: 0;
  inset: 0;
  width: 100%;
  height: 100%;
}
.track-loading::before,
.track-loading::after {
  content: '';
  position: absolute;
  z-index: 1;
  inset: 0;
}
.track-loading::before {
  background: repeating-linear-gradient(90deg, var(--el-color-primary) 0 2px, transparent 2px 7px);
  mask-image: linear-gradient(transparent, #000 40% 60%, transparent);
  opacity: 0.4;
  animation: track-loading-pulse 1.8s ease-in-out infinite alternate;
}
.track-loading::after {
  background: linear-gradient(
    100deg,
    transparent 20%,
    var(--el-color-primary-light-7) 50%,
    transparent 80%
  );
  animation: track-loading-sweep 1.8s ease-in-out infinite;
}
@keyframes track-loading-pulse {
  from {
    transform: scaleY(0.45);
    opacity: 0.25;
  }
  to {
    transform: scaleY(1);
    opacity: 0.55;
  }
}
@keyframes track-loading-sweep {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(100%);
  }
}
@media (prefers-reduced-motion: reduce) {
  .track-loading::before,
  .track-loading::after {
    animation: none;
  }
}
.track-overview {
  position: absolute;
  inset: 0;
  touch-action: none;
}
</style>
