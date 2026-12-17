/**
 * Exact vertical-line positions for the timeline, shared by the ruler, the
 * waveform lanes and (indirectly) the snap grid.
 *
 * Contract: every line ever drawn sits on a TRUE grid multiple, and measure
 * lines are always the multiples of MEASURE_TICKS. No adaptive "nice" units
 * are invented while zooming — when a grid cell gets thinner than
 * GRID_LINE_MIN_PX the subdivisions stop being drawn and only the exact
 * measure lines remain. Measure NUMBER labels may thin out (doubling
 * intervals via measureLabelStep), but only on real measure positions.
 *
 * Units: the UI exposes the grid as CELLS PER MEASURE (the Grid select, the
 * Q/W ladder and the README all use "1 = whole measure per cell, 2 = half
 * measure, 8 = 24 ticks"). Everything below works in TICKS, so a density is
 * converted exactly once through gridStepTicks() before it reaches a line
 * set, a snap or a band request. Passing the density straight through would
 * draw a cell every N ticks — 96 lines per measure instead of 2 at density 2.
 */

import { MAX_TICKS, MEASURE_TICKS } from './timebase.js';

/** Minimum pixel width at which grid subdivision lines are still drawn. */
export const GRID_LINE_MIN_PX = 2;
/** Minimum pixel spacing before measure labels double their interval. */
export const MEASURE_LABEL_MIN_PX = 48;

export interface GridLineTick {
  tick: number;
  /** True on multiples of MEASURE_TICKS (highlighted / labelled in the ruler). */
  isMeasure: boolean;
}

/**
 * Enumerate the line positions in the tick range [fromTick, toTick].
 *
 * `grid` is the cell width in ticks from gridStepTicks(), so it divides the
 * measure. While a cell is at least GRID_LINE_MIN_PX wide, every multiple of
 * `grid` is returned (measure multiples flagged `isMeasure`). Below that
 * width, only the measure lines are returned.
 */
export function gridLineTicks(
  fromTick: number,
  toTick: number,
  grid: number,
  pxPerTick: number,
): GridLineTick[] {
  const lines: GridLineTick[] = [];
  const step = grid * pxPerTick >= GRID_LINE_MIN_PX ? grid : MEASURE_TICKS;
  const first = Math.floor(fromTick / step) * step;
  for (let tick = first; tick <= toTick; tick += step) {
    if (tick < 0) continue;
    if (tick >= MAX_TICKS) break;
    lines.push({ tick, isMeasure: tick % MEASURE_TICKS === 0 });
  }
  return lines;
}

/**
 * Grid densities offered by the UI, in cells per measure (coarse to fine).
 * The Grid select of the toolbars (src/toolbars/ToolbarValue.vue) lists exactly these values.
 */
export const GRID_DENSITIES: readonly number[] = [1, 2, 4, 6, 8, 12, 16, 24, 32];

/**
 * Width in ticks of ONE grid cell for a density given in cells per measure:
 * 1 -> 192 (whole measure), 2 -> 96 (half measure), 4 -> 48, 8 -> 24,
 * 16 -> 12, 32 -> 6.
 *
 * A density divides MEASURE_TICKS: every GRID_DENSITIES value does, and
 * recovery data restores only such divisors (src/workspace/session.ts). So a
 * cell is always a whole number of ticks and the measure lines ride the grid
 * series.
 */
export function gridStepTicks(density: number): number {
  return MEASURE_TICKS / density;
}

/**
 * How many measures to skip between number labels: every measure while the
 * spacing allows, otherwise the interval doubles until the label fits. The
 * returned step only thins LABELS — line positions come from gridLineTicks
 * and never move.
 */
export function measureLabelStep(pxPerMeasure: number): number {
  let step = 1;
  if (pxPerMeasure > 0) {
    while (pxPerMeasure * step < MEASURE_LABEL_MIN_PX) step *= 2;
  }
  return step;
}
