import { shallowRef } from 'vue';
import type { EditorStore } from '../slicing/editor-store';
import { gridStepTicks } from '../core/gridlines';
import { MAX_TICKS, resolveBreakpointTick } from '../core/timebase';
import { ZOOM_STEP } from '../core/zoom';
import type { Ghost } from './render';
import { xToTick } from './geometry';
import { groupMoveDelta, moveMarkers } from '../slicing/editor-actions';

/** CSS pixels: a press this close to a marker grabs it. A finger covers more. */
const HIT_RADIUS_PX = 10;
const TOUCH_HIT_RADIUS_PX = 24;
/** CSS pixels: the eraser removes markers this close to the pointer path. */
const ERASE_RADIUS_PX = 8;
/** CSS pixels: free (unsnapped) painting adds a marker after this much movement. */
const FREEHAND_STEP_PX = 2;

/**
 * CSS pixels: a press becomes a drag once the pointer moves this far. A finger moves a little
 * during a tap.
 */
export function dragStartPx(touch: boolean): number {
  return touch ? 8 : 3;
}

/**
 * Does nothing. As a click listener, it keeps finger taps on a surface that takes only pointer
 * events. Chromium moves a tap to a near element that takes clicks when the element under the
 * finger takes no clicks (touch adjustment). Without this listener, a canvas next to a button or
 * a splitter loses the taps near its edges to that element.
 */
export function keepTaps(): void {}

export interface TimelinePointer {
  x: number;
  y: number;
  button: number;
  altKey: boolean;
  shiftKey: boolean;
  ctrlKey: boolean;
  /** The pointer is a finger. */
  touch: boolean;
}
type Selection = { ticks: number[]; start: number | null; end: number | null };
/** One active pointer gesture with its private draft state. */
interface Gesture {
  /** Document revision at the start; drafts of an outdated document are discarded. */
  revision?: number;
  /** Selection to restore when the gesture is cancelled. */
  selection?: Selection;
  move(point: TimelinePointer): void;
  /** Commits the gesture. */
  end(point: TimelinePointer): void;
  /** Undoes the gesture's own live changes, such as scrolling. */
  cancel(): void;
}

/** Gesture transaction state, independent of DOM listeners and canvas drawing. */
export function createTimelineGestures(editor: EditorStore) {
  let gesture: Gesture | null = null;
  const ghost = shallowRef<Ghost>();
  // System pointers only, as the pointer rule in app/styles.css says.
  const cursor = shallowRef('crosshair');
  const unregister = editor.registerDraftCancellation(() => {
    cancel();
  });
  /** The status of the active gesture. */
  const progress = editor.taskStatus();
  /** The markers of a paint or erase draft. */
  function bitmap(): Set<number> {
    return new Set(editor.ticks);
  }
  const markerTicks = (draft: ReadonlySet<number>) => [...draft].sort((a, b) => a - b);
  const clamped = (tick: number) => Math.max(0, Math.min(MAX_TICKS - 1, Math.round(tick)));
  const paintTick = (point: TimelinePointer) =>
    resolveBreakpointTick(
      xToTick(point.x, editor),
      editor.snap,
      gridStepTicks(editor.grid),
      point.altKey,
    );
  const selection = (): Selection => ({
    ticks: [...editor.selectedTicks],
    start: editor.selectionStartTick,
    end: editor.selectionEndTick,
  });
  function restoreSelection(value: Selection): void {
    editor.setSelectedTicks(value.ticks);
    editor.setSelection(value.start, value.end);
  }
  function near(x: number, touch: boolean): number | undefined {
    const target = xToTick(x, editor);
    let nearest: number | undefined,
      distance = (touch ? TOUCH_HIT_RADIUS_PX : HIT_RADIUS_PX) / editor.pxPerTick;
    for (const tick of editor.ticks)
      if (Math.abs(tick - target) <= distance) {
        nearest = tick;
        distance = Math.abs(tick - target);
      }
    return nearest;
  }
  function paint(tick: number, changed: Set<number>, draft: Set<number>): void {
    if (!editor.legalTick(tick) || draft.has(tick)) return;
    draft.add(tick);
    changed.add(tick);
  }
  function paintSegment(
    from: number,
    to: number,
    point: TimelinePointer,
    changed: Set<number>,
    draft: Set<number>,
  ): void {
    const step = gridStepTicks(editor.grid);
    if (editor.snap && !point.altKey) {
      for (let tick = Math.min(from, to); tick <= Math.max(from, to); tick += step)
        paint(Math.round(tick), changed, draft);
    } else paint(to, changed, draft);
  }
  function erase(first: number, last: number, draft: Set<number>): number {
    const radius = ERASE_RADIUS_PX / editor.pxPerTick;
    const hits = markerTicks(draft).filter(
      (tick) => tick >= Math.min(first, last) - radius && tick <= Math.max(first, last) + radius,
    );
    for (const tick of hits) draft.delete(tick);
    editor.setPreviewTicks(markerTicks(draft));
    return hits.length;
  }
  /** Starts the gesture this press means. Order matters: button, then modifiers, then hit test. */
  function begin(point: TimelinePointer): void {
    cancel();
    if (point.button === 1) gesture = pan(point);
    else if (point.button === 2) gesture = eraseStroke(point);
    else if (point.button !== 0) return;
    else if (point.shiftKey || point.ctrlKey) gesture = boxSelect(point);
    else {
      const hit = near(point.x, point.touch);
      gesture = hit === undefined ? paintStroke(point) : moveMarkersGesture(point, hit);
    }
  }

  /** Middle drag scrolls the view; cancelling restores the scroll position. */
  function pan(point: TimelinePointer): Gesture {
    const anchorX = point.x,
      scroll = editor.scrollTick;
    cursor.value = 'move';
    return {
      move: (next) => editor.setScrollTick(scroll - (next.x - anchorX) / editor.pxPerTick),
      end: () => {},
      cancel: () => editor.setScrollTick(scroll),
    };
  }

  /** Right drag removes markers near the pointer path, committed as one edit on release. */
  function eraseStroke(point: TimelinePointer): Gesture {
    const draft = bitmap();
    let lastTick = xToTick(point.x, editor);
    let count = erase(lastTick, lastTick, draft);
    cursor.value = 'no-drop';
    return {
      revision: editor.docRevision,
      selection: selection(),
      move: (next) => {
        const tick = xToTick(next.x, editor);
        count += erase(lastTick, tick, draft);
        lastTick = tick;
        progress.show('erasingMarkers', { count });
      },
      end: () => {
        const committed = editor.setTicks('deleteMarkers', markerTicks(draft));
        editor.setStatus(committed ? 'erasedMarkers' : 'eraseGestureNoop', { count });
      },
      cancel: () => {},
    };
  }

  /**
   * Shift drag adds to the selection, Ctrl/Cmd drag toggles it, plain box drag replaces it.
   * The box starts at `anchor`, or at the pointer.
   */
  function boxSelect(point: TimelinePointer, anchor?: number): Gesture {
    const anchorTick = anchor ?? clamped(xToTick(point.x, editor));
    const previous = selection();
    const markersTo = (end: number) =>
      editor.ticks.filter(
        (tick) => tick >= Math.min(anchorTick, end) && tick <= Math.max(anchorTick, end),
      );
    function selectTo(end: number): void {
      editor.setSelection(anchorTick, end);
      progress.show('boxSelecting', { count: markersTo(end).length });
    }
    selectTo(anchorTick);
    editor.setSelectedTicks([]);
    cursor.value = 'default';
    return {
      revision: editor.docRevision,
      selection: previous,
      move: (next) => selectTo(clamped(xToTick(next.x, editor))),
      end: (last) => {
        const inside = markersTo(editor.selectionEndTick ?? anchorTick);
        const before = previous.ticks;
        const selected = last.shiftKey
          ? [...new Set([...before, ...inside])]
          : last.ctrlKey
            ? [
                ...before.filter((tick) => !inside.includes(tick)),
                ...inside.filter((tick) => !before.includes(tick)),
              ]
            : inside;
        editor.setSelectedTicks(selected);
        const mode = last.shiftKey ? 'add' : last.ctrlKey ? 'toggle' : 'replace';
        editor.setStatus(selected.length ? 'boxSelectSelected' : 'boxSelectEmpty', {
          count: selected.length,
          mode,
        });
      },
      cancel: () => {},
    };
  }

  /**
   * Dragging a marker moves the selected group, or the marker alone; a ghost shows the target.
   * A press that does not become a drag only selects.
   */
  function moveMarkersGesture(point: TimelinePointer, hit: number): Gesture {
    const previous = selection();
    const ticks = editor.selectedTicks.includes(hit) ? [...editor.selectedTicks] : [hit];
    const anchorTick = xToTick(point.x, editor);
    let dragging = false;
    editor.setSelectedTicks(ticks);
    editor.setSelection(null, null);
    cursor.value = 'ew-resize';
    progress.show('draggingMarkers', { count: ticks.length });
    return {
      revision: editor.docRevision,
      selection: previous,
      move: (next) => {
        if (!dragging && Math.hypot(next.x - point.x, next.y - point.y) < dragStartPx(point.touch))
          return;
        dragging = true;
        const raw = xToTick(next.x, editor) - anchorTick,
          cell = gridStepTicks(editor.grid);
        const requested =
          editor.snap && !next.altKey ? Math.round(raw / cell) * cell : Math.round(raw);
        ghost.value = { ticks, delta: groupMoveDelta(editor, ticks, requested) };
      },
      end: () => {
        const applied = moveMarkers(editor, ticks, ghost.value?.delta ?? 0);
        if (applied) editor.setStatus('movedMarkersBy', { count: ticks.length, delta: applied });
      },
      cancel: () => {},
    };
  }

  /**
   * Left press on empty space adds a marker at the cursor; dragging paints markers
   * along the path (on the grid when snapping, freehand otherwise).
   */
  function paintStroke(point: TimelinePointer): Gesture {
    const draft = bitmap();
    const changed = new Set<number>();
    const anchorTick = paintTick(point);
    const cursorBefore = editor.cursorTick;
    let painting = false,
      lastTick = anchorTick,
      lastX = point.x;
    editor.setCursorTick(anchorTick);
    let cursorPlaced = editor.cursorTick;
    cursor.value = 'crosshair';
    return {
      revision: editor.docRevision,
      selection: selection(),
      move: (next) => {
        if (!painting) {
          if (Math.hypot(next.x - point.x, next.y - point.y) < dragStartPx(point.touch)) return;
          painting = true;
          paint(anchorTick, changed, draft);
        }
        if ((!editor.snap || next.altKey) && Math.abs(next.x - lastX) < FREEHAND_STEP_PX) return;
        const tick = paintTick(next);
        paintSegment(lastTick, tick, next, changed, draft);
        lastTick = tick;
        lastX = next.x;
        editor.setPreviewTicks(markerTicks(draft));
        editor.setCursorTick(tick);
        cursorPlaced = editor.cursorTick;
        progress.show('paintingMarkers', { count: changed.size });
      },
      end: () => {
        if (!painting) paint(anchorTick, changed, draft);
        const committed = editor.setTicks('addMarkers', markerTicks(draft));
        editor.setStatus(committed ? 'paintedMarkers' : 'paintGestureNoop', {
          count: changed.size,
        });
      },
      // The cursor goes back, unless another action has moved it since the stroke did.
      cancel: () => {
        if (editor.cursorTick === cursorPlaced) editor.setCursorTick(cursorBefore);
      },
    };
  }

  /** Hover feedback when no gesture is active. */
  function hover(point: TimelinePointer): void {
    cursor.value =
      point.shiftKey || point.ctrlKey
        ? 'default'
        : near(point.x, point.touch) === undefined
          ? 'crosshair'
          : 'ew-resize';
  }
  function finish(): void {
    gesture = null;
    progress.end();
    editor.setPreviewTicks(null);
    ghost.value = undefined;
    cursor.value = 'crosshair';
  }
  function move(point: TimelinePointer): void {
    if (gesture) gesture.move(point);
    else hover(point);
  }
  function end(point: TimelinePointer): void {
    const current = gesture;
    if (!current) {
      finish();
      return;
    }
    // A document replaced or edited elsewhere invalidates the draft.
    if (current.revision !== undefined && current.revision !== editor.docRevision) {
      cancel();
      return;
    }
    // Release the draft before entering the store's transaction gate.
    gesture = null;
    editor.setPreviewTicks(null);
    current.end(point);
    finish();
  }
  function cancel(): boolean {
    const current = gesture;
    if (!current) return false;
    if (current.selection && current.revision === editor.docRevision)
      restoreSelection(current.selection);
    current.cancel();
    finish();
    return true;
  }
  /**
   * A finger that stays down selects, as a press with Shift or Ctrl does: the press becomes a
   * box selection that replaces the selection. On a marker the box starts at the marker, so a
   * release without a drag selects that marker. Elsewhere such a release clears the selection.
   * Returns false, and does nothing, when the press has ended or was cancelled.
   */
  function longPress(point: TimelinePointer): boolean {
    if (!gesture) return false;
    cancel();
    gesture = boxSelect(point, near(point.x, point.touch));
    return true;
  }
  function wheel(x: number, deltaX: number, deltaY: number, zoom: boolean): void {
    if (zoom) editor.zoomAt(xToTick(x, editor), deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP);
    else editor.setScrollTick(editor.scrollTick + (deltaX + deltaY) / editor.pxPerTick);
  }
  return { begin, move, end, cancel, longPress, wheel, ghost, cursor, dispose: unregister };
}
