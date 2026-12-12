import { beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useEditorStore } from '../../src/slicing/editor-store';
import { createTimelineGestures, type TimelinePointer } from '../../src/timeline/gestures';
import { createEmptyProject } from '../../src/project/codec';
import { editorSource } from '../support/web-audio';

const point = (x: number, values: Partial<TimelinePointer> = {}): TimelinePointer => ({
  x,
  y: 10,
  button: 0,
  altKey: false,
  shiftKey: false,
  ctrlKey: false,
  touch: false,
  ...values,
});
beforeEach(() => setActivePinia(createPinia()));
function fixture(ticks: number[] = []) {
  const editor = useEditorStore();
  editor.pxPerTick = 1;
  const doc = createEmptyProject();
  doc.tracks[0].slicing.markers = ticks;
  editor.replaceDocument(doc);
  return { editor, gestures: createTimelineGestures(editor) };
}

describe('timeline gesture transactions', () => {
  it('keeps a click pending and commits one snapped marker with undo/redo', () => {
    const { editor, gestures } = fixture();
    gestures.begin(point(49));
    expect(editor.ticks).toEqual([]);
    gestures.move(point(50));
    expect(editor.ticks).toEqual([]);
    gestures.end(point(50));
    expect(editor.ticks).toEqual([48]);
    editor.undo();
    expect(editor.ticks).toEqual([]);
    editor.redo();
    expect(editor.ticks).toEqual([48]);
  });
  it('fills skipped grid cells during a fast paint sweep as one undo entry', () => {
    const { editor, gestures } = fixture();
    gestures.begin(point(24));
    gestures.move(point(120));
    gestures.move(point(168));
    gestures.end(point(168));
    expect(editor.ticks).toEqual([24, 48, 72, 96, 120, 144, 168]);
    editor.undo();
    expect(editor.ticks).toEqual([]);
    expect(editor.canUndo).toBe(false);
  });
  it('cancels a stroke without consuming undo history', () => {
    const { editor, gestures } = fixture([0]);
    const before = editor.status;
    gestures.begin(point(48));
    gestures.move(point(120));
    expect(editor.previewTicks).toEqual([0, 48, 72, 96, 120]);
    // The status bar shows the stroke while it runs, and the earlier status after a cancel.
    expect(editor.status.segments).toEqual([{ key: 'paintingMarkers', params: { count: 4 } }]);
    expect(gestures.cancel()).toBe(true);
    expect(editor.status).toEqual(before);
    expect(editor.ticks).toEqual([0]);
    expect(editor.canUndo).toBe(false);
    expect(gestures.cancel()).toBe(false);
  });
  it('erases every crossed marker even between sparse pointer events', () => {
    const { editor, gestures } = fixture([24, 48, 72, 96]);
    gestures.begin(point(24, { button: 2 }));
    gestures.move(point(96, { button: 2 }));
    gestures.end(point(96, { button: 2 }));
    expect(editor.ticks).toEqual([]);
    editor.undo();
    expect(editor.ticks).toEqual([24, 48, 72, 96]);
    expect(editor.canUndo).toBe(false);
  });
  it('restores erased bitmap on cancellation', () => {
    const { editor, gestures } = fixture([24, 48]);
    editor.setSelectedTicks([24, 48]);
    gestures.begin(point(24, { button: 2 }));
    expect(editor.previewTicks).toEqual([48]);
    expect(editor.selectedTicks).toEqual([24, 48]);
    gestures.cancel();
    expect(editor.ticks).toEqual([24, 48]);
    expect(editor.selectedTicks).toEqual([24, 48]);
    expect(editor.canUndo).toBe(false);
  });
  it('uses Alt integer placement and throttles freehand movement by CSS pixels', () => {
    const { editor, gestures } = fixture();
    editor.pxPerTick = 0.25;
    gestures.begin(point(10, { altKey: true }));
    gestures.move(point(14, { altKey: true }));
    gestures.move(point(15, { altKey: true }));
    gestures.end(point(15, { altKey: true }));
    expect(editor.ticks).toEqual([40, 56]);
  });
  it('adds and toggles box selections without painting, and restores cancelled selection', () => {
    const { editor, gestures } = fixture([24, 48, 72]);
    editor.setSelectedTicks([24]);
    gestures.begin(point(40, { shiftKey: true }));
    gestures.move(point(80, { shiftKey: true }));
    // Ticks 40 to 80 hold the markers at 48 and 72.
    expect(editor.status.segments).toEqual([{ key: 'boxSelecting', params: { count: 2 } }]);
    gestures.end(point(80, { shiftKey: true }));
    expect(editor.selectedTicks).toEqual([24, 48, 72]);
    expect(editor.status.segments).toEqual([
      { key: 'boxSelectSelected', params: { count: 3, mode: 'add' } },
    ]);
    gestures.begin(point(40, { ctrlKey: true }));
    gestures.move(point(60, { ctrlKey: true }));
    gestures.end(point(60, { ctrlKey: true }));
    expect(editor.selectedTicks).toEqual([24, 72]);
    const toggled = editor.status;
    gestures.begin(point(0, { shiftKey: true }));
    gestures.cancel();
    expect(editor.selectedTicks).toEqual([24, 72]);
    expect(editor.status).toEqual(toggled);
    expect(editor.ticks).toEqual([24, 48, 72]);
    expect(editor.canUndo).toBe(false);
  });
  it('moves a group through a ghost, clamps its shared delta, and preserves spacing', () => {
    const { editor, gestures } = fixture([24, 48]);
    editor.transact('addMarkers', (draft) => {
      draft.tracks[0].slicing.markerKeys = [{ tick: 24, keys: [1, 5] }];
    });
    editor.setSelectedTicks([24, 48]);
    gestures.begin(point(24));
    gestures.move(point(-100));
    expect(gestures.ghost.value).toEqual({ ticks: [24, 48], delta: -24 });
    expect(editor.ticks).toEqual([24, 48]);
    gestures.end(point(-100));
    expect(editor.ticks).toEqual([0, 24]);
    expect(editor.markerKeys).toEqual([{ tick: 0, keys: [1, 5] }]);
    expect(editor.selectedTicks).toEqual([0, 24]);
    editor.undo();
    expect(editor.ticks).toEqual([24, 48]);
    expect(editor.markerKeys).toEqual([{ tick: 24, keys: [1, 5] }]);
  });
  it('rejects cuts beyond source end and clamps group motion to the same end', () => {
    const { editor, gestures } = fixture([24, 48]);
    editor.setSource(editorSource(36000));
    gestures.begin(point(96));
    gestures.end(point(96));
    expect(editor.ticks).toEqual([24, 48]);
    editor.setSelectedTicks([24, 48]);
    gestures.begin(point(24));
    gestures.move(point(120));
    gestures.end(point(120));
    expect(editor.ticks).toEqual([48, 72]);
  });
  it('allows a dragged cut at the same fractional-time EOF accepted by marker placement', () => {
    const { editor, gestures } = fixture([24]);
    editor.setDocumentOptions({ bpm: 123 });
    editor.setSource(editorSource(48780));
    expect(editor.legalTick(100)).toBe(true);
    expect(editor.legalTick(101)).toBe(false);
    gestures.begin(point(24, { altKey: true }));
    gestures.move(point(200, { altKey: true }));
    gestures.end(point(200, { altKey: true }));
    expect(editor.ticks).toEqual([100]);
    editor.undo();
    expect(editor.ticks).toEqual([24]);
  });
  it('pans, cancels pan, scrolls, and keeps a zoom anchor at the same pixel', () => {
    const { editor, gestures } = fixture();
    editor.setScrollTick(100);
    gestures.begin(point(100, { button: 1 }));
    gestures.move(point(150));
    expect(editor.scrollTick).toBe(50);
    gestures.cancel();
    expect(editor.scrollTick).toBe(100);
    gestures.wheel(200, 20, 30, false);
    expect(editor.scrollTick).toBe(150);
    const anchor = 350;
    gestures.wheel(200, 0, -1, true);
    expect((anchor - editor.scrollTick) * editor.pxPerTick).toBeCloseTo(200);
  });
  it('lets a finger grab a marker from farther away, and a tap that slides a little only selects', () => {
    const { editor, gestures } = fixture([48]);
    // 20 px from the marker, a mouse press paints at the snapped tick 72.
    gestures.begin(point(68));
    gestures.end(point(68));
    expect(editor.ticks).toEqual([48, 72]);
    editor.undo();
    // A finger grabs the marker there. A slide of 5 px is still a tap: the marker stays.
    gestures.begin(point(68, { touch: true }));
    gestures.move(point(73, { touch: true }));
    gestures.end(point(73, { touch: true }));
    expect(editor.ticks).toEqual([48]);
    expect(editor.selectedTicks).toEqual([48]);
    // A slide of 30 px moves the marker by one grid step of 24 ticks.
    gestures.begin(point(68, { touch: true }));
    gestures.move(point(98, { touch: true }));
    gestures.end(point(98, { touch: true }));
    expect(editor.ticks).toEqual([72]);
  });
  it('adds one free marker for a finger tap that slides a little', () => {
    const { editor, gestures } = fixture();
    // A mouse drag of 5 px with Alt paints at the press and at the release.
    gestures.begin(point(100, { altKey: true }));
    gestures.move(point(105, { altKey: true }));
    gestures.end(point(105, { altKey: true }));
    expect(editor.ticks).toEqual([100, 105]);
    editor.undo();
    gestures.begin(point(100, { altKey: true, touch: true }));
    gestures.move(point(105, { altKey: true, touch: true }));
    gestures.end(point(105, { altKey: true, touch: true }));
    expect(editor.ticks).toEqual([100]);
  });
  it('puts the cursor back after a cancelled stroke, unless another action moved it', () => {
    const { editor, gestures } = fixture();
    editor.setCursorTick(10);
    gestures.begin(point(48));
    gestures.move(point(120));
    expect(editor.cursorTick).toBe(120);
    gestures.cancel();
    expect(editor.cursorTick).toBe(10);
    gestures.begin(point(48));
    editor.setCursorTick(200);
    gestures.cancel();
    expect(editor.cursorTick).toBe(200);
  });
  it('selects with a finger that stays down: a box from the press, or the marker under it', () => {
    const { editor, gestures } = fixture([48, 96, 144]);
    const finger = (x: number) => point(x, { touch: true });
    editor.setSelectedTicks([144]);
    // A long press on empty space and a drag select the markers in the box, in place of the
    // selection.
    gestures.begin(finger(10));
    expect(gestures.longPress(finger(10))).toBe(true);
    gestures.move(finger(100));
    gestures.end(finger(100));
    expect(editor.selectedTicks).toEqual([48, 96]);
    // 20 px from a marker, a long press without a drag selects that marker.
    gestures.begin(finger(124));
    gestures.longPress(finger(124));
    gestures.end(finger(124));
    expect(editor.selectedTicks).toEqual([144]);
    // Far from the markers, it clears the selection.
    gestures.begin(finger(200));
    gestures.longPress(finger(200));
    gestures.end(finger(200));
    expect(editor.selectedTicks).toEqual([]);
    expect(editor.ticks).toEqual([48, 96, 144]);
    // After the release, a long press does nothing.
    expect(gestures.longPress(finger(200))).toBe(false);
  });
});
