import { MARKER_COUNT } from '@gumi-conqueror/wos-file';

/** Ticks per quarter note. The BMSE clipboard and BMHelper cut positions use the same unit. */
export const TICKS_PER_BEAT = 48;
/** A measure has four beats. */
export const MEASURE_TICKS = 4 * TICKS_PER_BEAT;
/** The first tick of the measure that contains `tick`. */
export function measureStartTick(tick: number): number {
  return Math.floor(tick / MEASURE_TICKS) * MEASURE_TICKS;
}
/** The measure that contains `tick`, counted from 1 as the UI shows it. */
export function measureNumber(tick: number): number {
  return Math.floor(tick / MEASURE_TICKS) + 1;
}
/** A .wos marker bitmap covers ticks 0 through WOS_TICKS - 1; .wos export drops later markers. */
export const WOS_TICKS = MARKER_COUNT;
/**
 * Project ticks are 0 through MAX_TICKS - 1. The limit only keeps tick values
 * safe integers; the timeline itself is as long as its audio and markers.
 */
export const MAX_TICKS = 2 ** 31 - 1;
/** Without audio or markers, the timeline shows this many ticks. */
export const EMPTY_TIMELINE_TICKS = 64 * MEASURE_TICKS;

/**
 * Maps project ticks to source samples. `shift` is in ticks and moves tick 0 within the source.
 * `bpm` and `sampleRate` are positive: the project schema and the decoder guarantee it.
 */
export interface TimeBase {
  readonly bpm: number;
  readonly shift: number;
  readonly sampleRate: number;
}

/** Source samples per tick. */
export function samplesPerTick(base: TimeBase): number {
  return (base.sampleRate * 60) / (base.bpm * TICKS_PER_BEAT);
}

/** Fractional sample position, for drawing. */
export function tickToSample(tick: number, base: TimeBase): number {
  return (tick + base.shift) * samplesPerTick(base);
}

/** Integer sample position for preview and export. */
export function tickToSampleExport(tick: number, base: TimeBase): number {
  return Math.trunc(tickToSample(tick, base));
}

/** Fractional tick position, for drawing. */
export function sampleToTick(sample: number, base: TimeBase): number {
  return sample / samplesPerTick(base) - base.shift;
}

/**
 * Nearest tick to a playhead sample position, clamped to the marker map.
 * This maps the playhead to the marker under it.
 */
export function sampleToTickNearest(sample: number, base: TimeBase): number {
  return Math.max(0, Math.min(MAX_TICKS - 1, Math.round(sampleToTick(sample, base))));
}

/**
 * A marker must be a whole tick on the marker map. With audio, its export
 * position must not lie after the source end; a marker exactly at the source
 * end is allowed and exports an empty slice. Before the source start, the
 * slice begins with silence.
 */
export function markerTickAllowed(tick: number, audio: AudioExtent | null): boolean {
  return tickOnMarkerMap(tick) && !(audio && tickAfterAudioEnd(tick, audio));
}

/** A track's time base and audio length in frames. */
export interface AudioExtent {
  readonly base: TimeBase;
  readonly length: number;
}

/** A whole tick on the marker map. */
export function tickOnMarkerMap(tick: number): boolean {
  return Number.isInteger(tick) && tick >= 0 && tick < MAX_TICKS;
}

/** The tick exports after the last audio frame. The audio end itself is not after it. */
export function tickAfterAudioEnd(tick: number, audio: AudioExtent): boolean {
  return tickToSampleExport(tick, audio.base) > audio.length;
}

/**
 * Break-point placement: with Snap on, a placed marker aligns to the nearest
 * multiple of `grid`; holding Alt (`bypass`) drops it at the exact position.
 * Every result is a whole tick clamped into [0, MAX_TICKS). `grid` is a
 * positive whole number of ticks.
 */
export function resolveBreakpointTick(
  tick: number,
  snap: boolean,
  grid: number,
  bypass: boolean,
): number {
  if (!snap || bypass) return Math.max(0, Math.min(MAX_TICKS - 1, Math.round(tick)));
  return Math.max(0, Math.min(MAX_TICKS - 1, Math.round(tick / grid) * grid));
}
