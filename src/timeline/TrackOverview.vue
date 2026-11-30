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
const overviewHeightCss = `${OVERVIEW_HEIGHT}px`;
import type { LoadingActivity } from '../workspace/workspace';

const props = defineProps<{
  trackId: string;
  viewportWidth: number;
  loading?: LoadingActivity | null;
}>();
const { t } = useI18n();
const editor = useEditorStore();
const preferences = useUiPreferencesStore();
const palette = computed(() => paletteFor(preferences.theme));
const canvas = useTemplateRef<HTMLCanvasElement>('canvas');
const surface = useTemplateRef<HTMLElement>('surface');
const width = ref(0);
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
  const { bpm, shiftTicks: shift } = editor.document.timing;
  const ticks = Math.max(
    0,
    sampleToTick(audio.frames, { bpm, shift, sampleRate: audio.sampleRate }),
  );
  const timeline = editor.timelineLength({ trackId: props.trackId, ticks });
  return {
    width: `${(100 * Math.min(1, ticks / timeline)).toFixed(3)}%`,
    done: `${(100 * Math.min(1, audio.decoded / audio.frames)).toFixed(3)}%`,
  };
});
function measure(): void {
  width.value = surface.value?.clientWidth ?? 0;
}
function invalidate(): void {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    if (!canvas.value || width.value <= 0) return;
    const context = setupCanvas(canvas.value, {
      width: width.value,
      height: OVERVIEW_HEIGHT,
      dpr: pixelRatio.value || 1,
    });
    if (context)
      drawOverview(
        context,
        snapshot.value,
        width.value,
        current.value ? props.viewportWidth : null,
        palette.value,
      );
  });
}
// setupCanvas assigns a pixel CSS width. Observe the fluid wrapper so opening
// modules or resizing the window cannot leave that canvas at its previous size.
useResizeObserver(surface, measure);
onMounted(measure);
watch(
  [
    width,
    pixelRatio,
    palette,
    () => props.viewportWidth,
    snapshot,
    current,
    () => editor.docRevision,
    () => editor.scrollTick,
    () => editor.pxPerTick,
  ],
  invalidate,
);
function seek(event: PointerEvent): void {
  if (props.loading || !canvas.value || width.value <= 0) return;
  const ratio = (event.clientX - canvas.value.getBoundingClientRect().left) / width.value;
  const span = props.viewportWidth / editor.pxPerTick;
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
  if (canvas.value?.hasPointerCapture(event.pointerId))
    canvas.value.releasePointerCapture(event.pointerId);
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
    </div>
  </div>
</template>

<style scoped>
.track-overview-container {
  position: relative;
  min-width: 0;
  height: v-bind(overviewHeightCss);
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
  display: block;
  width: 100%;
  height: v-bind(overviewHeightCss);
  min-width: 0;
  touch-action: none;
}
</style>
