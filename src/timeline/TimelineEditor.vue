<script setup lang="ts">
import { CANCEL, matchesChords, primaryPressed } from '../input/bindings';
import TrackHeader from './TrackHeader.vue';
import CommandMenu from '../input/CommandMenu.vue';
import { TRACK_MENU } from '../commands/menu';
import type { AppCommand } from '../commands/commands';
import { computed, onBeforeUnmount, onMounted, shallowRef, useTemplateRef, watch } from 'vue';
import { useDevicePixelRatio, useEventListener, useResizeObserver } from '@vueuse/core';
import { useI18n } from 'vue-i18n';
import { ElButton } from 'element-plus';
import { useEditorStore } from '../slicing/editor-store';
import { usePlayback } from '../playback';
import { useUiPreferencesStore } from '../ui/preferences';
import NoAudioPicture from '../ui/NoAudioPicture.vue';
import { paletteFor } from '../ui/palette';
import { dragZoomFactor } from '../core/zoom';
import { createTimelineGestures, dragStartPx, keepTaps, type TimelinePointer } from './gestures';
import { scrollTickFor, xToTick } from './geometry';
import {
  drawOverlay,
  drawRuler,
  drawTimeline,
  OVERVIEW_HEIGHT,
  RULER_HEIGHT,
  setupCanvas,
  TOUCH_TRACK_INFO_HEIGHT,
  TRACK_BORDER_WIDTH,
  TRACK_INFO_HEIGHT,
} from './render';
const rulerHeightCss = `${RULER_HEIGHT}px`;
/** Without a height from the splitter, the track list is at most this many expanded rows high. */
const VISIBLE_TRACK_ROWS = 3;
/** That height, for rows of TrackHeader.vue whose name line is `infoHeight` high. */
const maxListHeightCss = (infoHeight: number) =>
  `${VISIBLE_TRACK_ROWS * (infoHeight + OVERVIEW_HEIGHT + TRACK_BORDER_WIDTH)}px`;
const listHeightCss = maxListHeightCss(TRACK_INFO_HEIGHT);
const touchListHeightCss = maxListHeightCss(TOUCH_TRACK_INFO_HEIGHT);
import type { LoadingActivity } from '../workspace/workspace';

defineProps<{ loading?: LoadingActivity | null }>();
const editor = useEditorStore();
const playback = usePlayback();
const preferences = useUiPreferencesStore();
const { t } = useI18n();
// Canvas colors follow the UI theme.
const palette = computed(() => paletteFor(preferences.theme));
// Layer stack: track overview, ruler, wave and overlay inside the viewport.
const viewport = useTemplateRef<HTMLElement>('viewport');
const ruler = useTemplateRef<HTMLCanvasElement>('ruler');
const wave = useTemplateRef<HTMLCanvasElement>('wave');
const overlay = useTemplateRef<HTMLCanvasElement>('overlay');
const { pixelRatio } = useDevicePixelRatio();
const dimensions = shallowRef({ width: 0, height: 0 });
const trackMenu = shallowRef<{ x: number; y: number } | null>(null);
const emit = defineEmits<{
  command: [command: AppCommand];
  /** A track header asks to switch its track on or off. */
  switchTrack: [trackId: string, enabled: boolean];
}>();
// Gestures own the marker gestures of one pointer; this component owns the DOM, the view moves
// of the ruler and of two fingers, and the RAF and observer lifecycle.
const gestures = createTimelineGestures(editor);
const { ghost, cursor } = gestures;
// One pending animation frame coalesces redraws; fullDraw marks a full repaint of all
// layers versus an overlay-only pass (playhead, hover ghost). activePointer is the
// captured viewport pointer.
let frame = 0;
let fullDraw = false;
let activePointer: number | null = null;
watch(
  () => dimensions.value.width,
  (width) => {
    editor.viewportWidth = width;
  },
  { immediate: true },
);
// Coalesced repaint: one RAF redraws wave/ruler when fullDraw, then the overlay.
function invalidate(all = true): void {
  fullDraw ||= all;
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    const size = { ...dimensions.value, dpr: pixelRatio.value || 1 };
    if (size.width <= 0 || size.height <= 0) {
      fullDraw = false;
      return;
    }
    if (fullDraw) {
      if (wave.value) {
        const context = setupCanvas(wave.value, size);
        if (context) drawTimeline(context, editor, size, palette.value);
      }
      if (ruler.value) {
        const context = setupCanvas(ruler.value, { ...size, height: RULER_HEIGHT });
        if (context) drawRuler(context, editor, size.width, palette.value);
      }
    }
    if (overlay.value) {
      const context = setupCanvas(overlay.value, size);
      if (context) drawOverlay(context, editor, size, palette.value, ghost.value);
    }
    fullDraw = false;
  });
}
function measure(): void {
  if (viewport.value)
    dimensions.value = { width: viewport.value.clientWidth, height: viewport.value.clientHeight };
}
// The canvas text draws in a fallback font until the font of the app loads. The canvas does not
// change by itself, so it draws again.
useEventListener(document.fonts, 'loadingdone', () => invalidate());
// Viewport size from the resize observer, re-measured once after mount.
useResizeObserver(viewport, measure);
onMounted(measure);
// Full repaints: layout, palette, document revision, preview ticks, source/peaks,
// grid/zoom/scroll, selections and rms/band overlays.
watch(
  [
    dimensions,
    pixelRatio,
    palette,
    () => editor.docRevision,
    () => editor.previewTicks,
    () => editor.source,
    () => editor.peaks,
    () => editor.grid,
    () => editor.pxPerTick,
    () => editor.scrollTick,
    () => editor.selectedTicks,
    () => editor.selectionRange,
    () => editor.rmsVisible,
    () => editor.bandsVisible,
    () => editor.bandAnalysis,
  ],
  () => invalidate(),
);
// Overlay-only repaints: the moving playhead and the gesture hover ghost.
watch([() => editor.playheadSample, () => editor.cursorTick, ghost], () => invalidate(false));
// Auto-scroll: while playing with follow enabled, keep the playhead inside the window.
watch([() => editor.playheadSample, () => editor.followPlayhead], () => {
  if (editor.playing && editor.followPlayhead) editor.showPlayhead();
});
function point(event: PointerEvent): TimelinePointer {
  const rect = viewport.value?.getBoundingClientRect();
  return {
    x: event.clientX - (rect?.left ?? 0),
    y: event.clientY - (rect?.top ?? 0),
    button: event.button,
    altKey: event.altKey,
    shiftKey: event.shiftKey,
    ctrlKey: primaryPressed(event),
    touch: event.pointerType === 'touch',
  };
}
/**
 * Viewport gesture protocol: one captured pointer drives begin/move/end; cancel and lost
 * capture abort the gesture and drop the capture slot. One finger works as the left button.
 * A second finger cancels that gesture, so a pinch leaves no marker; then the fingers hold the
 * view until all are up. A third finger, and a finger during a mouse gesture, do nothing.
 */
const fingers = new Map<number, { x: number; y: number }>();
/** The view that the fingers hold: the tick under them, their distance and the zoom then. */
let grip: { tick: number; distance: number; scale: number } | null = null;
/** Milliseconds: a finger that stays down this long without a drag starts a box selection. */
const LONG_PRESS_MS = 500;
/** The press of the one finger, until it moves, lifts or becomes a long press. */
let holding: { x: number; y: number; timer: ReturnType<typeof setTimeout> } | null = null;
function stopHolding(): void {
  if (holding) clearTimeout(holding.timer);
  holding = null;
}
function pointerDown(event: PointerEvent): void {
  if (event.pointerType === 'touch') {
    if ((activePointer !== null && !fingers.has(activePointer)) || fingers.size === 2) return;
    fingers.set(event.pointerId, point(event));
    if (fingers.size === 2) {
      event.preventDefault();
      viewport.value?.setPointerCapture(event.pointerId);
      cancelGesture();
      holdView();
      return;
    }
  }
  if (activePointer !== null || event.button > 2) return;
  event.preventDefault();
  viewport.value?.focus();
  activePointer = event.pointerId;
  viewport.value?.setPointerCapture(event.pointerId);
  const start = point(event);
  gestures.begin(start);
  if (start.touch)
    holding = {
      x: start.x,
      y: start.y,
      timer: setTimeout(() => {
        holding = null;
        gestures.longPress(start);
      }, LONG_PRESS_MS),
    };
}
function pointerMove(event: PointerEvent): void {
  if (event.pointerType === 'touch') {
    if (!fingers.has(event.pointerId)) return;
    const next = point(event);
    fingers.set(event.pointerId, next);
    if (holding && Math.hypot(next.x - holding.x, next.y - holding.y) >= dragStartPx(true))
      stopHolding();
    if (grip) {
      // The tick under the fingers stays under them; their distance scales the zoom.
      const { x, distance } = fingerSpread();
      const scale =
        grip.distance > 0 && distance > 0 ? (grip.scale * distance) / grip.distance : grip.scale;
      holdTick(grip.tick, x, scale);
    } else if (event.pointerId === activePointer) gestures.move(next);
    return;
  }
  if (activePointer !== null && event.pointerId !== activePointer) return;
  gestures.move(point(event));
}
function pointerUp(event: PointerEvent): void {
  if (releaseFinger(event.pointerId)) return;
  if (event.pointerId !== activePointer) return;
  stopHolding();
  gestures.end(point(event));
  activePointer = null;
}
/** A cancelled pointer, or a pointer that lost its capture before it was up. */
function pointerLost(event: PointerEvent): void {
  if (!releaseFinger(event.pointerId) && event.pointerId === activePointer) cancelGesture();
}
function cancelGesture(): void {
  stopHolding();
  gestures.cancel();
  activePointer = null;
}
/** The middle of the fingers and the distance between them; one finger has no distance. */
function fingerSpread(): { x: number; distance: number } {
  const [first, second] = [...fingers.values()];
  if (!first) return { x: 0, distance: 0 };
  if (!second) return { x: first.x, distance: 0 };
  return {
    x: (first.x + second.x) / 2,
    distance: Math.hypot(first.x - second.x, first.y - second.y),
  };
}
/** The fingers take hold of the view where they are now. */
function holdView(): void {
  const { x, distance } = fingerSpread();
  grip = { tick: xToTick(x, editor), distance, scale: editor.pxPerTick };
}
/** Removes a finger. Returns true when the fingers hold the view: the others keep it. */
function releaseFinger(pointerId: number): boolean {
  if (!fingers.delete(pointerId) || !grip) return false;
  if (fingers.size) holdView();
  else grip = null;
  return true;
}
/** Keeps `tick` under the viewport position `x` at the zoom `scale`, as far as the view goes. */
function holdTick(tick: number, x: number, scale: number): void {
  editor.zoomAt(tick, scale / editor.pxPerTick);
  editor.setScrollTick(scrollTickFor(tick, x, editor.pxPerTick));
}
// Escape aborts an active gesture before any other key handling.
function keydown(event: KeyboardEvent): void {
  if (matchesChords(event, CANCEL) && gestures.cancel()) {
    stopHolding();
    activePointer = null;
    event.preventDefault();
    event.stopPropagation();
  }
}
// Wheel pans in timeline ticks; Ctrl/Meta (or ruler-originated wheel) zooms instead.
// Delta units are normalized to pixels per deltaMode (line=16px, page=viewport width).
function wheel(event: WheelEvent, rulerZoom = false): void {
  event.preventDefault();
  const rect = viewport.value?.getBoundingClientRect();
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? dimensions.value.width : 1;
  gestures.wheel(
    event.clientX - (rect?.left ?? 0),
    event.deltaX * unit,
    event.deltaY * unit,
    // A trackpad pinch arrives as a wheel with Ctrl held, also on macOS.
    rulerZoom || event.ctrlKey || primaryPressed(event),
  );
}
/**
 * The ruler: a click seeks to the snapped tick under the pointer. A drag keeps the
 * grabbed tick under the pointer, so it moves the view, and its vertical distance sets
 * the zoom: up zooms in, down zooms out.
 */
let rulerDrag: {
  pointer: number;
  x: number;
  y: number;
  tick: number;
  scale: number;
  moved: boolean;
} | null = null;
function rulerX(event: PointerEvent): number {
  return event.clientX - (ruler.value?.getBoundingClientRect().left ?? 0);
}
function rulerDown(event: PointerEvent): void {
  if (event.button !== 0 || rulerDrag) return;
  event.preventDefault();
  ruler.value?.setPointerCapture(event.pointerId);
  const x = rulerX(event);
  rulerDrag = {
    pointer: event.pointerId,
    x,
    y: event.clientY,
    tick: xToTick(x, editor),
    scale: editor.pxPerTick,
    moved: false,
  };
}
function rulerMove(event: PointerEvent): void {
  const drag = rulerDrag;
  if (!drag || event.pointerId !== drag.pointer) return;
  const x = rulerX(event),
    dy = event.clientY - drag.y;
  if (!drag.moved && Math.hypot(x - drag.x, dy) < dragStartPx(event.pointerType === 'touch'))
    return;
  drag.moved = true;
  holdTick(drag.tick, x, drag.scale * dragZoomFactor(dy));
}
function rulerUp(event: PointerEvent): void {
  const drag = rulerDrag;
  if (!drag || event.pointerId !== drag.pointer) return;
  rulerDrag = null;
  if (drag.moved) return;
  // A click seeks: snapped cursor tick, then playback re-anchored to the same tick.
  editor.setCursorTick(editor.snapTick(xToTick(rulerX(event), editor)));
  playback.seekTick(editor.cursorTick);
}
function rulerCancel(): void {
  rulerDrag = null;
}
/**
 * The splitter between the track list and the ruler sets the height of the track list.
 * The waveform keeps at least `MIN_WAVE_HEIGHT` pixels below the ruler.
 */
const section = useTemplateRef<HTMLElement>('section');
const trackList = useTemplateRef<HTMLElement>('trackList');
const MIN_TRACK_LIST_HEIGHT = 40;
const MIN_WAVE_HEIGHT = 80;
let split: { pointer: number; y: number; height: number } | null = null;
const splitting = shallowRef(false);
function setTrackListHeight(height: number): void {
  const room = (section.value?.clientHeight ?? 0) - RULER_HEIGHT - MIN_WAVE_HEIGHT;
  preferences.setTrackListHeight(
    Math.round(
      Math.max(MIN_TRACK_LIST_HEIGHT, Math.min(Math.max(MIN_TRACK_LIST_HEIGHT, room), height)),
    ),
  );
}
function splitDown(event: PointerEvent): void {
  if (event.button !== 0 || split) return;
  event.preventDefault();
  if (event.currentTarget instanceof HTMLElement)
    event.currentTarget.setPointerCapture(event.pointerId);
  split = {
    pointer: event.pointerId,
    y: event.clientY,
    height: trackList.value?.offsetHeight ?? 0,
  };
  splitting.value = true;
}
function splitMove(event: PointerEvent): void {
  if (split?.pointer === event.pointerId)
    setTrackListHeight(split.height + event.clientY - split.y);
}
function splitEnd(event: PointerEvent): void {
  if (split?.pointer !== event.pointerId) return;
  split = null;
  splitting.value = false;
}
/**
 * Dragging a track number moves the track up or down the list. A line shows where it
 * lands, and the drop is one undoable edit. Past the top or bottom edge, the list scrolls.
 */
let reorder: { pointer: number; trackId: string; from: number } | null = null;
const reorderingId = shallowRef<string | null>(null);
/** The top of the line where the dragged track lands, in pixels inside the list. */
const dropLine = shallowRef<number | null>(null);
function trackRows(): HTMLElement[] {
  return [
    ...(trackList.value?.querySelectorAll<HTMLElement>('.track-header[data-track-id]') ?? []),
  ];
}
/** How many tracks lie above the pointer: the position that a dropped track takes. */
function insertionAt(clientY: number): number {
  return trackRows().filter((row) => {
    const bounds = row.getBoundingClientRect();
    return clientY > bounds.top + bounds.height / 2;
  }).length;
}
function reorderDown(event: PointerEvent): void {
  if (event.button !== 0 || reorder || editor.document.tracks.length < 2) return;
  const handle = event.target instanceof Element ? event.target.closest('.track-number') : null;
  const trackId = handle?.closest<HTMLElement>('.track-header')?.dataset.trackId;
  const from = editor.document.tracks.findIndex((item) => item.trackId === trackId);
  if (!trackId || from < 0) return;
  event.preventDefault();
  trackList.value?.setPointerCapture(event.pointerId);
  reorder = { pointer: event.pointerId, trackId, from };
  reorderingId.value = trackId;
}
function reorderMove(event: PointerEvent): void {
  const list = trackList.value;
  if (reorder?.pointer !== event.pointerId || !list) return;
  const bounds = list.getBoundingClientRect();
  if (event.clientY < bounds.top) list.scrollTop -= 8;
  else if (event.clientY > bounds.bottom) list.scrollTop += 8;
  const index = insertionAt(event.clientY);
  const rows = trackRows();
  const last = rows.at(-1);
  // Just above or below its own row, the track stays where it is: no line.
  dropLine.value =
    index === reorder.from || index === reorder.from + 1
      ? null
      : (rows[index]?.offsetTop ?? (last ? last.offsetTop + last.offsetHeight : 0));
}
function reorderEnd(event: PointerEvent): void {
  if (reorder?.pointer !== event.pointerId) return;
  const { trackId, from } = reorder;
  reorder = null;
  reorderingId.value = null;
  dropLine.value = null;
  if (event.type !== 'pointerup') return;
  const index = insertionAt(event.clientY);
  const target = index > from ? index - 1 : index;
  if (target !== from) editor.placeTrack(trackId, target);
}
function splitKey(event: KeyboardEvent): void {
  const step = event.key === 'ArrowUp' ? -16 : event.key === 'ArrowDown' ? 16 : 0;
  if (!step) return;
  event.preventDefault();
  setTrackListHeight((trackList.value?.offsetHeight ?? 0) + step);
}
// Cleanup: abort the gesture, unregister the editor draft-cancellation hook,
// and cancel any pending animation frame.
onBeforeUnmount(() => {
  cancelGesture();
  gestures.dispose();
  cancelAnimationFrame(frame);
});
</script>

<template>
  <section
    ref="section"
    class="timeline"
    :aria-label="t('chrome.tabCuts')"
  >
    <div
      ref="trackList"
      class="track-list"
      :class="{ 'moving-track': reorderingId !== null }"
      role="list"
      :aria-label="t('chrome.tracks')"
      :style="
        preferences.trackListHeight === null
          ? undefined
          : { height: `${preferences.trackListHeight}px`, maxHeight: 'none' }
      "
      @pointerdown="reorderDown"
      @pointermove="reorderMove"
      @pointerup="reorderEnd"
      @pointercancel="reorderEnd"
      @lostpointercapture="reorderEnd"
    >
      <TrackHeader
        v-for="(item, index) in editor.document.tracks"
        :key="item.trackId"
        role="listitem"
        :track-id="item.trackId"
        :index="index"
        :loading="loading"
        :reorderable="editor.document.tracks.length > 1"
        :reordering="reorderingId === item.trackId"
        @menu="trackMenu = $event"
        @power="(enabled) => emit('switchTrack', item.trackId, enabled)"
      />
      <!-- where a dragged track lands -->
      <div
        v-if="dropLine !== null"
        class="track-drop-line"
        :style="{ top: `${dropLine}px` }"
      />
      <!-- A new track that is still decoding -->
      <TrackHeader
        v-if="loading?.newTrack && loading.trackId && loading.stage !== 'opening'"
        role="listitem"
        :track-id="loading.trackId"
        :index="editor.document.tracks.length"
        :loading="loading"
      />
    </div>
    <!-- splitter: drag or press the up and down keys to resize the track list -->
    <div
      class="pane-splitter"
      :class="{ dragging: splitting }"
      role="separator"
      aria-orientation="horizontal"
      tabindex="0"
      :aria-label="t('chrome.resizeTracks')"
      @pointerdown="splitDown"
      @pointermove="splitMove"
      @pointerup="splitEnd"
      @pointercancel="splitEnd"
      @keydown="splitKey"
    />
    <CommandMenu
      v-if="trackMenu"
      :commands="TRACK_MENU"
      :x="trackMenu.x"
      :y="trackMenu.y"
      :state="editor"
      :label="t('chrome.trackMenu')"
      @run="(command) => emit('command', command)"
      @close="trackMenu = null"
    />
    <!-- ruler: click to seek, drag to move and zoom, wheel zooms -->
    <canvas
      ref="ruler"
      class="timeline-ruler"
      data-hint-area="ruler"
      @pointerdown="rulerDown"
      @pointermove="rulerMove"
      @pointerup="rulerUp"
      @pointercancel="rulerCancel"
      @lostpointercapture="rulerCancel"
      @click="keepTaps"
      @wheel="wheel($event, true)"
    />
    <!-- viewport: keyboard-focusable gesture surface over stacked wave + overlay canvases -->
    <div
      ref="viewport"
      class="timeline-viewport"
      data-hint-area="timeline"
      :aria-busy="!!loading"
      tabindex="0"
      :style="{ cursor }"
      @pointerdown="pointerDown"
      @pointermove="pointerMove"
      @pointerup="pointerUp"
      @pointercancel="pointerLost"
      @lostpointercapture="pointerLost"
      @contextmenu.prevent
      @wheel="wheel($event)"
      @keydown="keydown"
    >
      <canvas
        ref="wave"
        class="timeline-canvas"
      />
      <canvas
        ref="overlay"
        class="timeline-canvas timeline-overlay"
      />
      <!-- empty placeholder while no audio source is loaded; a track that is off shows its markers.
           Its button opens the audio, or relinks the file of a project whose audio is missing.
           A press on the button does not start a timeline gesture. -->
      <div
        v-if="!editor.source && editor.track.enabled && !loading"
        class="timeline-empty"
      >
        <div class="empty-prompt">
          <NoAudioPicture v-if="preferences.resolvedAppIcon === 'retro'" />
          <span
            v-else
            class="empty-wave"
            aria-hidden="true"
            >▂ ▅ ▃ ▇ ▅ ▂</span
          ><strong>{{ t('chrome.emptyTitle') }}</strong>
          <template v-if="editor.track.media">
            <span>{{ t('chrome.mediaMissing', { name: editor.track.media.name }) }}</span>
            <ElButton
              type="primary"
              @pointerdown.stop
              @click="emit('command', 'relink-audio')"
              >{{ t('menu.relinkAudio') }}</ElButton
            >
          </template>
          <template v-else>
            <span class="empty-drop">{{ t('chrome.emptySub') }}</span>
            <ElButton
              type="primary"
              @pointerdown.stop
              @click="emit('command', 'open-audio')"
              >{{ t('menu.openAudio') }}</ElButton
            >
          </template>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* Up to VISIBLE_TRACK_ROWS track rows stay visible; more tracks scroll inside the list. When the
   splitter sets a taller list, the expanded rows grow to fill it. */
.track-list {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: none;
  max-height: v-bind(listHeightCss);
  overflow-y: auto;
}
/* During a drag the pointer leaves the track number; the move pointer stays. */
.track-list.moving-track {
  cursor: move;
}
.track-drop-line {
  position: absolute;
  left: 0;
  right: 0;
  height: 2px;
  margin-top: -1px;
  background: var(--el-color-primary);
  pointer-events: none;
}
/* Timeline column: tracks, ruler and viewport stacked vertically. */
.timeline {
  min-width: 0;
  min-height: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* Ruler strip: fixed height. Dragging it moves and zooms the view, also with a finger: the
   browser does not take the drag to scroll the page. */
.timeline-ruler {
  flex: 0 0 v-bind(rulerHeightCss);
  height: v-bind(rulerHeightCss);
  min-height: 0;
  min-width: 0;
  cursor: move;
  touch-action: none;
}

/* Splitter between the track list and the ruler: a gap in the color of the gaps between
   panels, with a grip in the middle that takes the accent color while it is used. */
.pane-splitter {
  position: relative;
  flex: 0 0 8px;
  background: var(--wos-workspace);
  cursor: ns-resize;
  touch-action: none;
}
.pane-splitter::before {
  content: '';
  position: absolute;
  top: 3px;
  left: 50%;
  width: 40px;
  height: 2px;
  translate: -50% 0;
  border-radius: 1px;
  background: var(--el-text-color-regular);
}
.pane-splitter:is(:hover, :focus-visible, .dragging)::before {
  width: 64px;
  background: var(--el-color-primary);
}
.pane-splitter:focus-visible {
  outline: none;
}

/* Viewport fills the remaining height; pointer events drive gestures. */
.timeline-viewport {
  position: relative;
  flex: 1;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
  touch-action: none;
  outline-offset: -2px;
}

/* Wave and overlay canvases are stacked layers; gestures hit the viewport only. */
.timeline-canvas {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

/* Overlay sits above the wave to carry playhead, selection and ghost. */
.timeline-overlay {
  z-index: 1;
}

/* Empty hint centered over the canvases while no source is loaded. */
.timeline-empty {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  pointer-events: none;
  color: var(--el-text-color-secondary);
  font-size: 13px;
}
.empty-prompt {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 24px;
  border: 1px solid var(--el-border-color);
  border-radius: calc(1.5 * var(--el-border-radius-base));
  background: var(--el-bg-color);
  max-width: calc(100% - 32px);
  text-align: center;
  box-shadow: 0 4px 24px #00000012;
}
.empty-prompt strong {
  color: var(--el-text-color-primary);
  font-size: 15px;
  font-weight: 500;
}
/* The placeholder lets the pointer through to the timeline, except on its button. */
.empty-prompt .el-button {
  pointer-events: auto;
}
/* Touch screens: the higher track rows of TrackHeader, and a splitter that takes a press
   8 pixels above and below its bar. A touch screen cannot drop a file: the button alone opens
   the audio. */
@media (pointer: coarse) {
  .track-list {
    max-height: v-bind(touchListHeightCss);
  }
  .pane-splitter::after {
    content: '';
    position: absolute;
    inset: -8px 0;
    z-index: 1;
  }
  .empty-drop {
    display: none;
  }
}
.empty-wave {
  color: var(--el-color-primary);
  letter-spacing: 2px;
  font-size: 25px;
  line-height: 1.5;
}
</style>
