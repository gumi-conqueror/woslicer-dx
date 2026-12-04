/** Dragging up by this many CSS pixels doubles the zoom; dragging down by as many halves it. */
export const DRAG_ZOOM_DOUBLING_PX = 80;
/** The zoom factor for a vertical drag; `dy` is the downward distance in CSS pixels. */
export function dragZoomFactor(dy: number): number {
  return 2 ** (-dy / DRAG_ZOOM_DOUBLING_PX);
}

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
