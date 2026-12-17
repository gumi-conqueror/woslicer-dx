/** Dragging up by this many CSS pixels doubles the zoom; dragging down by as many halves it. */
export const DRAG_ZOOM_DOUBLING_PX = 80;
/** The zoom factor for a vertical drag; `dy` is the downward distance in CSS pixels. */
export function dragZoomFactor(dy: number): number {
  return 2 ** (-dy / DRAG_ZOOM_DOUBLING_PX);
}
/** A wheel notch or a zoom command zooms in by this factor, or out by its inverse. */
export const ZOOM_STEP = 1.25;

/** At the largest zoom, one audio frame is this many CSS pixels wide. */
export const MAX_ZOOM_PX_PER_FRAME = 4;
/** Without audio, the zoom range uses the frames per tick of audio at 48 kHz and 120 BPM. */
export const NO_AUDIO_FRAMES_PER_TICK = 500;
/**
 * A zoom in CSS pixels per tick that the zoom range always includes: the smallest zoom is not
 * larger, and the largest zoom is not smaller. Thus the smallest zoom never passes the largest.
 */
export const ZOOM_PIVOT_PX_PER_TICK = 600;

export interface ZoomState {
  readonly scroll: number;
  readonly scale: number;
}
export interface ZoomBounds {
  readonly min: number;
  readonly max: number;
}
export function zoomAt(
  state: ZoomState,
  anchor: number,
  factor: number,
  bounds: ZoomBounds,
): ZoomState {
  const scale = Math.max(bounds.min, Math.min(bounds.max, state.scale * factor));
  const screen = (anchor - state.scroll) * state.scale;
  const scroll = Math.max(0, anchor - screen / scale);
  return { scale, scroll };
}
