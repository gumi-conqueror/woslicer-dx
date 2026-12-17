import type { TimelinePointer } from '../../src/timeline/gestures';

/**
 * A mouse pointer on the timeline at `x` in CSS pixels, with the primary button and no modifier
 * keys. `values` replace any of these.
 */
export const point = (x: number, values: Partial<TimelinePointer> = {}): TimelinePointer => ({
  x,
  y: 10,
  button: 0,
  altKey: false,
  shiftKey: false,
  ctrlKey: false,
  touch: false,
  ...values,
});
