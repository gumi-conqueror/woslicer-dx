import { readonly, shallowRef } from 'vue';
import { createSharedComposable, useEventListener } from '@vueuse/core';
import type { AppCommand } from '../commands/commands';
import { CANCEL, chordKeys, PRIMARY_KEY } from '../input/bindings';
import type { MouseGesture } from '../ui/mouse';

/** A mouse action: optional held keys, a mouse gesture, and what it does. */
export interface MouseHint {
  keys?: readonly string[];
  mouse?: MouseGesture;
  label: string;
}
/** The finger gestures of the touch actions, and the text of each. */
export const TOUCH_GESTURES = {
  tap: 'hints.touchTap',
  drag: 'hints.touchDrag',
  holdDrag: 'hints.touchHoldDrag',
  twoFingerDrag: 'hints.touchTwoFingerDrag',
  pinch: 'hints.touchPinch',
} as const;
export type TouchGesture = keyof typeof TOUCH_GESTURES;
/** A touch action: the gestures that do it, and what it does. */
export interface TouchHint {
  touch: readonly TouchGesture[];
  label: string;
}

/**
 * Areas whose mouse and keyboard actions the controls panel shows after the pointer was over
 * them. The user guide lists the same mouse actions. An element names
 * its area with `data-hint-area`; the innermost area under the pointer wins. Keyboard shortcuts
 * come from the bindings. After a finger, the panel shows the touch actions of an area that has
 * them.
 */
export const HINT_AREAS = {
  timeline: {
    title: 'hints.areaTimeline',
    mouse: [
      { mouse: { button: 'left', action: 'drag' }, label: 'hints.addMarkers' },
      { mouse: { button: 'right', action: 'drag' }, label: 'hints.removeMarkers' },
      { mouse: { button: 'left', action: 'drag' }, label: 'hints.moveMarkers' },
      { keys: ['Shift'], mouse: { button: 'left', action: 'drag' }, label: 'hints.addRange' },
      {
        keys: [PRIMARY_KEY],
        mouse: { button: 'left', action: 'drag' },
        label: 'hints.toggleRange',
      },
      { keys: ['Alt'], label: 'hints.noSnap' },
      { keys: CANCEL.flatMap(chordKeys), label: 'hints.cancelDrag' },
      { mouse: { button: 'middle', action: 'drag' }, label: 'hints.moveView' },
      { mouse: { button: 'wheel' }, label: 'hints.scroll' },
      { keys: [PRIMARY_KEY], mouse: { button: 'wheel' }, label: 'hints.zoom' },
    ],
    touch: [
      { touch: ['tap', 'drag'], label: 'hints.addMarkers' },
      { touch: ['tap'], label: 'hints.selectMarker' },
      { touch: ['drag'], label: 'hints.moveMarkers' },
      { touch: ['holdDrag'], label: 'hints.selectMarkers' },
      { touch: ['twoFingerDrag'], label: 'hints.moveView' },
      { touch: ['pinch'], label: 'hints.zoom' },
    ],
    commands: ['toggle-marker', 'play-pause', 'undo'],
  },
  ruler: {
    title: 'hints.areaRuler',
    mouse: [
      { mouse: { button: 'left', action: 'click' }, label: 'hints.seek' },
      { mouse: { button: 'left', action: 'drag' }, label: 'hints.dragZoom' },
      { mouse: { button: 'wheel' }, label: 'hints.zoom' },
    ],
    touch: [
      { touch: ['tap'], label: 'hints.seek' },
      { touch: ['drag'], label: 'hints.dragZoom' },
    ],
    commands: ['zoom-fit', 'zoom-in', 'zoom-out'],
  },
  overview: {
    title: 'hints.areaOverview',
    mouse: [{ mouse: { button: 'left', action: 'drag' }, label: 'hints.dragZoom' }],
    touch: [{ touch: ['drag'], label: 'hints.dragZoom' }],
    commands: ['zoom-fit'],
  },
  track: {
    title: 'hints.areaTrack',
    mouse: [
      { mouse: { button: 'left', action: 'click' }, label: 'hints.selectTrack' },
      { mouse: { button: 'left', action: 'double' }, label: 'hints.renameTrack' },
      { mouse: { button: 'left', action: 'drag' }, label: 'hints.reorderTracks' },
      { mouse: { button: 'right', action: 'click' }, label: 'hints.trackMenu' },
    ],
    touch: [
      { touch: ['tap'], label: 'hints.selectTrack' },
      { touch: ['drag'], label: 'hints.reorderTracks' },
    ],
    commands: [
      'rename-track',
      'toggle-track-mute',
      'toggle-track-solo',
      'toggle-track-collapse',
      'previous-track',
      'next-track',
    ],
  },
  markers: {
    title: 'hints.areaMarkers',
    mouse: [
      { mouse: { button: 'left', action: 'click' }, label: 'hints.selectCell' },
      { mouse: { button: 'left', action: 'double' }, label: 'hints.selectLinked' },
      { mouse: { button: 'left', action: 'triple' }, label: 'hints.selectRow' },
      { mouse: { button: 'middle', action: 'click' }, label: 'hints.linkCells' },
      { mouse: { button: 'right', action: 'click' }, label: 'hints.goToMarker' },
      { mouse: { button: 'right', action: 'double' }, label: 'hints.toggleCellMarker' },
    ],
    commands: ['link-markers-all-tracks', 'unlink-markers'],
  },
} as const satisfies Record<
  string,
  {
    title: string;
    mouse: readonly MouseHint[];
    touch?: readonly TouchHint[];
    commands: readonly AppCommand[];
  }
>;
export type HintArea = keyof typeof HINT_AREAS;

export function isHintArea(value: unknown): value is HintArea {
  return typeof value === 'string' && Object.hasOwn(HINT_AREAS, value);
}

/**
 * The last hint area that the pointer was over, and whether that pointer was a finger. Other
 * parts of the page, such as the controls panel, do not change them, so the panel keeps the
 * area while the pointer moves to the panel.
 */
export const useHintArea = createSharedComposable(() => {
  const last = shallowRef<HintArea | null>(null);
  const touch = shallowRef(false);
  useEventListener(window, 'pointerover', (event) => {
    if (!(event.target instanceof Element)) return;
    const name = event.target.closest('[data-hint-area]')?.getAttribute('data-hint-area');
    if (!isHintArea(name)) return;
    last.value = name;
    touch.value = event.pointerType === 'touch';
  });
  return { last: readonly(last), touch: readonly(touch) };
});
