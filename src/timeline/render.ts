import type { EditorStore } from '../slicing/editor-store';
import { BAND_LINES, type Palette } from '../ui/palette';
import { BAND_NAMES } from '../core/bands';
import { MEASURE_TICKS, sampleToTick, tickToSample } from '../core/timebase';
import { gridLineTicks, gridStepTicks, measureLabelStep } from '../core/gridlines';
import { peakRange } from '../core/peaks';
import { drawBandEnvelope, drawWaveLane } from './waveform';
import { tickToX, xToTick } from './geometry';
import { FULL_SCALE } from '../core/audio/pcm';

export const RULER_HEIGHT = 28;
/** The height of a track overview in a row of the default track list. Rows grow from it. */
export const OVERVIEW_HEIGHT = 36;
/**
 * The height of the line with the name and the controls above the overview in a track row.
 * A coarse pointer, such as a finger, gets a higher line.
 */
export const TRACK_INFO_HEIGHT = 28;
export const TOUCH_TRACK_INFO_HEIGHT = 36;
/** The border below each track row. */
export const TRACK_BORDER_WIDTH = 1;
export type TimelineSnapshot = Pick<
  EditorStore,
  | 'timeBase'
  | 'timelineTicks'
  | 'ticks'
  | 'markerKeys'
  | 'linkedTicks'
  | 'previewTicks'
  | 'source'
  | 'peaks'
  | 'grid'
  | 'scrollTick'
  | 'pxPerTick'
  | 'rmsVisible'
  | 'bandsVisible'
  | 'bandAnalysis'
  | 'selectedTicks'
  | 'selectionRange'
  | 'cursorTick'
  | 'playheadSample'
  | 'playheadTimeBase'
>;
export interface Ghost {
  ticks: readonly number[];
  delta: number;
}
export interface CanvasSize {
  width: number;
  height: number;
  dpr: number;
}

export function setupCanvas(
  canvas: HTMLCanvasElement,
  { width, height, dpr }: CanvasSize,
): CanvasRenderingContext2D | null {
  const pixelWidth = Math.max(1, Math.round(width * dpr)),
    pixelHeight = Math.max(1, Math.round(height * dpr));
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const context = canvas.getContext('2d');
  context?.setTransform(dpr, 0, 0, dpr, 0, 0);
  return context;
}
function vertical(context: CanvasRenderingContext2D, x: number, top: number, bottom: number): void {
  context.beginPath();
  context.moveTo(x + 0.5, top);
  context.lineTo(x + 0.5, bottom);
  context.stroke();
}
/** Cell size of the checkerboard that marks timeline without audio. */
const EMPTY_CELL_PX = 6;
/**
 * Marks timeline without audio between `from` and `to` with the checkerboard that image
 * editors use for empty areas. `origin` is where the cells start, so the pattern moves
 * with the timeline.
 */
function checkerboard(
  context: CanvasRenderingContext2D,
  from: number,
  to: number,
  height: number,
  origin: number,
  palette: Readonly<Palette>,
): void {
  const left = Math.max(0, from);
  if (to <= left) return;
  context.save();
  context.beginPath();
  context.rect(left, 0, to - left, height);
  context.clip();
  context.fillStyle = palette.panel;
  context.fillRect(left, 0, to - left, height);
  context.fillStyle = palette.checker;
  context.beginPath();
  const first = Math.floor((left - origin) / EMPTY_CELL_PX);
  for (let column = first; origin + column * EMPTY_CELL_PX < to; column++)
    for (let row = 0; row * EMPTY_CELL_PX < height; row++)
      if ((((column + row) % 2) + 2) % 2 === 0)
        context.rect(
          origin + column * EMPTY_CELL_PX,
          row * EMPTY_CELL_PX,
          EMPTY_CELL_PX,
          EMPTY_CELL_PX,
        );
  context.fill();
  context.restore();
}
/**
 * The timeline without audio: a checkerboard before the audio starts and after it ends.
 * Red lines mark the start and the end of the audio. Markers after the end are not
 * exported; slices that start before the audio begin with silence.
 */
function drawNoAudio(
  context: CanvasRenderingContext2D,
  start: number,
  end: number,
  { width, height, origin }: { width: number; height: number; origin: number },
  palette: Readonly<Palette>,
): void {
  checkerboard(context, 0, Math.min(start, width), height, origin, palette);
  checkerboard(context, end, width, height, origin, palette);
  context.strokeStyle = palette.danger;
  for (const x of [start, end])
    if (x >= 0 && x <= width)
      vertical(context, Math.min(Math.floor(x), Math.ceil(width) - 1), 0, height);
}

/** A font of `size` in the monospace font of the app (--wos-font-mono in fonts.css). */
function monoFont(size: string): string {
  return `${size} ${getComputedStyle(document.documentElement).getPropertyValue('--wos-font-mono')}`;
}

export function drawRuler(
  context: CanvasRenderingContext2D,
  state: TimelineSnapshot,
  width: number,
  palette: Readonly<Palette>,
): void {
  context.fillStyle = palette.panel;
  context.fillRect(0, 0, width, RULER_HEIGHT);
  context.font = monoFont('10px');
  context.textBaseline = 'middle';
  context.lineWidth = 1;
  const labelStep = measureLabelStep(state.pxPerTick * MEASURE_TICKS);
  for (const line of gridLineTicks(
    state.scrollTick,
    xToTick(width, state),
    gridStepTicks(state.grid),
    state.pxPerTick,
  )) {
    const x = tickToX(line.tick, state);
    context.strokeStyle = line.isMeasure ? palette.text2 : palette.text3;
    vertical(context, x, line.isMeasure ? 10 : 18, RULER_HEIGHT);
    const measure = line.tick / MEASURE_TICKS;
    if (line.isMeasure && measure % labelStep === 0) {
      context.fillStyle = palette.text2;
      context.fillText(String(measure + 1).padStart(3, '0'), x + 3, 12);
    }
  }
}

/** The timeline canvas, drawn bottom to top. Each layer sets its own drawing state. */
export function drawTimeline(
  context: CanvasRenderingContext2D,
  state: TimelineSnapshot,
  size: CanvasSize,
  palette: Readonly<Palette>,
): void {
  context.clearRect(0, 0, size.width, size.height);
  drawBackground(context, size, palette);
  drawGrid(context, state, size, palette);
  drawAudioBounds(context, state, size, palette);
  drawTrack(context, state, { top: 0, height: size.height }, size, palette);
  drawMarkers(context, state, size, palette);
  drawSelection(context, state, size, palette);
}

function drawBackground(
  context: CanvasRenderingContext2D,
  { width, height }: CanvasSize,
  palette: Readonly<Palette>,
): void {
  context.fillStyle = palette.surface1;
  context.fillRect(0, 0, width, height);
}

function drawGrid(
  context: CanvasRenderingContext2D,
  state: TimelineSnapshot,
  { width, height }: CanvasSize,
  palette: Readonly<Palette>,
): void {
  context.lineWidth = 1;
  for (const line of gridLineTicks(
    state.scrollTick,
    xToTick(width, state),
    gridStepTicks(state.grid),
    state.pxPerTick,
  )) {
    context.strokeStyle = line.isMeasure ? palette.surface3 : palette.surface2;
    vertical(context, tickToX(line.tick, state), 0, height);
  }
}

/** Marks the parts of the timeline that the audio does not cover. */
function drawAudioBounds(
  context: CanvasRenderingContext2D,
  state: TimelineSnapshot,
  { width, height }: CanvasSize,
  palette: Readonly<Palette>,
): void {
  if (!state.source || !state.timeBase) return;
  drawNoAudio(
    context,
    tickToX(sampleToTick(0, state.timeBase), state),
    tickToX(sampleToTick(state.source.length, state.timeBase), state),
    { width, height, origin: tickToX(0, state) },
    palette,
  );
}

type TrackDrawing = Pick<
  TimelineSnapshot,
  | 'source'
  | 'peaks'
  | 'timeBase'
  | 'timelineTicks'
  | 'scrollTick'
  | 'pxPerTick'
  | 'rmsVisible'
  | 'bandsVisible'
  | 'bandAnalysis'
>;

/**
 * One track's channels: center lines, waveforms and band envelopes inside the
 * given vertical area. A multi-track view calls this once per track.
 */
function drawTrack(
  context: CanvasRenderingContext2D,
  track: TrackDrawing,
  area: { top: number; height: number },
  { width, dpr }: CanvasSize,
  palette: Readonly<Palette>,
): void {
  const { source, timeBase } = track;
  if (!source || !timeBase) return;
  const view = { width, dpr, scrollTick: track.scrollTick, pxPerTick: track.pxPerTick, timeBase };
  const bands = track.bandsVisible ? track.bandAnalysis : null;
  const channelHeight = area.height / source.channels;
  context.lineWidth = 1;
  for (let channel = 0; channel < source.channels; channel++) {
    const channelArea = {
      center: area.top + channelHeight * (channel + 0.5),
      halfHeight: Math.max(0, channelHeight / 2 - 4),
    };
    context.strokeStyle = palette.surface3;
    context.beginPath();
    context.moveTo(0, channelArea.center + 0.5);
    context.lineTo(width, channelArea.center + 0.5);
    context.stroke();
    // The second channel uses the bright variants; band overlays dim the waveform.
    const second = channel > 0;
    // A view of the playback buffer, never a copy. Audio without frames has one silent frame.
    const data = source.buffer.getChannelData(channel).subarray(0, source.length);
    if (track.peaks)
      drawWaveLane(
        context,
        view,
        data,
        channelArea,
        bands
          ? {
              outer: second ? palette.waveBrightDim : palette.waveDim,
              rms: second ? palette.waveRmsBrightDim : palette.waveRmsDim,
            }
          : {
              outer: second ? palette.waveBright : palette.wave,
              rms: second ? palette.waveRmsBright : palette.waveRms,
            },
        track.rmsVisible,
      );
    if (!bands) continue;
    for (const name of BAND_NAMES) {
      const peaks = bands[name].peaks[channel];
      const { color, dash } = BAND_LINES[name];
      if (peaks)
        drawBandEnvelope(
          context,
          view,
          { peaks, length: source.length, color: palette[color], dash },
          channelArea,
        );
    }
  }
}

/** Marker lines with their head triangles and recorded key labels. Linked markers have their own color. */
function drawMarkers(
  context: CanvasRenderingContext2D,
  state: TimelineSnapshot,
  { width, height }: CanvasSize,
  palette: Readonly<Palette>,
): void {
  const toTick = xToTick(width, state);
  context.lineWidth = 1;
  const recordedKeys = new Map(state.markerKeys.map((entry) => [entry.tick, entry.keys]));
  context.font = monoFont('11px');
  context.textBaseline = 'top';
  let labelRight = -Infinity;
  for (const tick of state.previewTicks ?? state.ticks) {
    if (tick < state.scrollTick || tick > toTick) continue;
    const x = tickToX(tick, state);
    const color = state.selectedTicks.includes(tick)
      ? palette.selection
      : state.linkedTicks.has(tick)
        ? palette.linked
        : palette.accent;
    context.strokeStyle = context.fillStyle = color;
    vertical(context, x, 0, height);
    context.beginPath();
    // The head shape tells the link apart without color, as in the Markers panel:
    // a circle for a marker of this track only, a diamond for a linked marker.
    if (state.linkedTicks.has(tick)) {
      context.moveTo(x, 0);
      context.lineTo(x + 4, 4);
      context.lineTo(x, 8);
      context.lineTo(x - 4, 4);
    } else context.arc(x, 4, 4, 0, 2 * Math.PI);
    context.closePath();
    context.fill();
    const keys = recordedKeys.get(tick);
    // A label that would overlap the previous label is skipped.
    if (keys?.length && x >= labelRight) {
      const label = keys.join('+');
      const labelWidth = label.length * 7 + 4;
      context.fillStyle = palette.panel;
      context.fillRect(x + 3, 8, labelWidth, 15);
      context.fillStyle = color;
      context.fillText(label, x + 5, 10);
      labelRight = x + labelWidth + 8;
    }
  }
}

function drawSelection(
  context: CanvasRenderingContext2D,
  state: TimelineSnapshot,
  { height }: CanvasSize,
  palette: Readonly<Palette>,
): void {
  if (!state.selectionRange) return;
  const { first, last } = state.selectionRange;
  const x = tickToX(first, state),
    span = (last - first) * state.pxPerTick;
  context.lineWidth = 1;
  context.fillStyle = palette.selectionFill;
  context.fillRect(x, 0, span, height);
  context.strokeStyle = palette.selection;
  context.strokeRect(x + 0.5, 0.5, span, height - 1);
}

export function drawOverlay(
  context: CanvasRenderingContext2D,
  state: TimelineSnapshot,
  size: CanvasSize,
  palette: Readonly<Palette>,
  ghost?: Ghost,
): void {
  const { width, height } = size;
  context.clearRect(0, 0, width, height);
  context.lineWidth = 1;
  if (ghost && ghost.delta !== 0) {
    context.fillStyle = palette.ghost;
    for (const tick of ghost.ticks)
      context.fillRect(tickToX(tick + ghost.delta, state) - 1, 0, 2, height);
  }
  if (state.playheadTimeBase) {
    const x = tickToX(sampleToTick(state.playheadSample, state.playheadTimeBase), state);
    if (x >= -2 && x <= width + 2) {
      context.strokeStyle = context.fillStyle = palette.playhead;
      vertical(context, x, 0, height);
      context.beginPath();
      context.moveTo(x - 5, 0);
      context.lineTo(x + 5, 0);
      context.lineTo(x, 8);
      context.closePath();
      context.fill();
    }
  }
  context.save();
  context.strokeStyle = palette.accent;
  context.setLineDash([4, 4]);
  vertical(context, tickToX(state.cursorTick, state), 0, height);
  context.restore();
}

/**
 * A track's whole-length thumbnail. `viewportWidth` draws the visible range of
 * the timeline over it; other tracks pass `null`.
 */
export function drawOverview(
  context: CanvasRenderingContext2D,
  state: Pick<
    TimelineSnapshot,
    'source' | 'peaks' | 'timeBase' | 'scrollTick' | 'pxPerTick' | 'timelineTicks'
  >,
  size: { width: number; height: number },
  viewportWidth: number | null,
  palette: Readonly<Palette>,
): void {
  const { width, height } = size;
  context.fillStyle = palette.panel;
  context.fillRect(0, 0, width, height);
  context.lineWidth = 1;
  const source = state.source,
    cache = state.peaks,
    base = state.timeBase;
  if (source && cache && base) {
    const laneHeight = height / source.channels;
    context.fillStyle = palette.wave;
    for (let lane = 0; lane < source.channels; lane++) {
      for (let x = 0; x < width; x += 2) {
        const first = tickToSample((x / width) * state.timelineTicks, base),
          last = tickToSample(((x + 2) / width) * state.timelineTicks, base);
        if (last <= 0 || first >= source.length) continue;
        const range = peakRange(cache, source.length, first, last);
        const middle = laneHeight * (lane + 0.5),
          half = laneHeight / 2 - 2;
        const top = middle - (range.max / FULL_SCALE) * half,
          bottom = middle - (range.min / FULL_SCALE) * half;
        context.fillRect(x, top, 2, Math.max(1, bottom - top));
      }
    }
    const x = (tick: number) => (tick / state.timelineTicks) * width;
    drawNoAudio(
      context,
      x(sampleToTick(0, base)),
      x(sampleToTick(source.length, base)),
      { width, height, origin: 0 },
      palette,
    );
  }
  if (viewportWidth === null) return;
  const left = (state.scrollTick / state.timelineTicks) * width,
    span = Math.max(2, (viewportWidth / state.pxPerTick / state.timelineTicks) * width);
  context.fillStyle = palette.viewportFill;
  context.fillRect(left, 0, span, height);
  context.strokeStyle = palette.accent;
  context.strokeRect(left + 0.5, 0.5, span, height - 1);
}
