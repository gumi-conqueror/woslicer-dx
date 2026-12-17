/**
 * The horizontal view of the timeline: `scrollTick` is the tick at the left edge, and `pxPerTick`
 * is the zoom in CSS pixels per tick. Drawing and pointer input map between ticks and x positions
 * only with the functions below, so a press lands on the tick that is drawn under it.
 */
export interface TimelineView {
  readonly scrollTick: number;
  readonly pxPerTick: number;
}

/** The x position of a tick, in CSS pixels from the left edge of the view. */
export function tickToX(tick: number, view: TimelineView): number {
  return (tick - view.scrollTick) * view.pxPerTick;
}

/** The tick at an x position in CSS pixels from the left edge of the view. It can be fractional. */
export function xToTick(x: number, view: TimelineView): number {
  return view.scrollTick + x / view.pxPerTick;
}

/** The scroll position that shows `tick` at the x position `x`, at the zoom `pxPerTick`. */
export function scrollTickFor(tick: number, x: number, pxPerTick: number): number {
  return tick - x / pxPerTick;
}
