/**
 * Tap calibration measures how much later than a click a tap comes. The sound output, the
 * reaction of the person and the input each add a delay; together they are the tap offset.
 * Playback plays the clicks on the grid of the song, and taps take the same path as the taps
 * that add markers, so the measurement includes every delay that a marker tap has.
 */
import {
  TICKS_PER_BEAT,
  sampleToTick,
  samplesPerTick,
  tickToSample,
  type TimeBase,
} from './timebase';

/**
 * The shortest time between two clicks, in milliseconds as heard. A tap counts for its nearest
 * click, so a tap offset up to half of this time can be measured.
 */
const MIN_CLICK_INTERVAL_MS = 600;
/** Clicks come at most on every 3rd tick, a 16th of a beat, also at very slow tempos. */
const MIN_CLICK_SPACING = TICKS_PER_BEAT / 16;

/**
 * The ticks from one click to the next: a beat times or divided by a power of two, so that the
 * clicks come at least MIN_CLICK_INTERVAL_MS apart and less than twice that, while playback
 * moves `samplesPerMs` samples per millisecond. The clicks are on the multiples of this.
 */
export function clickSpacingTicks(base: TimeBase, samplesPerMs: number): number {
  const tickMs = samplesPerTick(base) / samplesPerMs;
  let spacing = TICKS_PER_BEAT;
  while (spacing * tickMs < MIN_CLICK_INTERVAL_MS) spacing *= 2;
  while (spacing > MIN_CLICK_SPACING && (spacing / 2) * tickMs >= MIN_CLICK_INTERVAL_MS)
    spacing /= 2;
  return spacing;
}

/** The tick of the first click at or after a sample position. */
export function firstClickTick(sample: number, base: TimeBase, spacing: number): number {
  return Math.ceil(sampleToTick(sample, base) / spacing) * spacing;
}

/**
 * How much later than the nearest click a tap came, in milliseconds as heard. A tap before the
 * click gives a negative value. `sample` and `samplesPerMs` are the playback position and speed
 * at the tap.
 */
export function tapDeviationMs(sample: number, samplesPerMs: number, base: TimeBase): number {
  const spacing = clickSpacingTicks(base, samplesPerMs);
  const click = Math.round(sampleToTick(sample, base) / spacing) * spacing;
  return (sample - tickToSample(click, base)) / samplesPerMs;
}

export interface TapSummary {
  count: number;
  /** The tap offset to apply: one or two missed or double taps do not change it much. */
  medianMs: number;
  meanMs: number;
  /** The standard deviation: how evenly the taps came. */
  spreadMs: number;
}

/** The statistics of the tap deviations; all values are 0 without taps. */
export function summarizeTaps(deviations: readonly number[]): TapSummary {
  const count = deviations.length;
  if (!count) return { count, medianMs: 0, meanMs: 0, spreadMs: 0 };
  const sorted = [...deviations].sort((a, b) => a - b);
  const middle = Math.floor(count / 2);
  const medianMs = count % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  const meanMs = deviations.reduce((sum, value) => sum + value, 0) / count;
  const variance = deviations.reduce((sum, value) => sum + (value - meanMs) ** 2, 0) / count;
  return { count, medianMs, meanMs, spreadMs: Math.sqrt(variance) };
}
