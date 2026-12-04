import { peakRange, type PeakCache } from '../core/peaks';
import { BAND_DRAW_MIN_ABS } from '../core/bands';
import { tickToSample } from '../core/timebase';
import { FULL_SCALE, type PcmChannel } from '../core/audio/pcm';
import { samplePeak } from './waveform/peaks';
import { rms } from './waveform/rms';
import { samplePoints, xSample, type WaveView } from './waveform/sample-geometry';

/** One channel's band of the canvas: its center line and the height from center to edge. */
export interface ChannelArea {
  center: number;
  halfHeight: number;
}

/**
 * Draws one channel on the timeline canvas. `samples` are the decoded samples on the
 * FULL_SCALE amplitude scale, so drawing never converts a whole channel on the main thread.
 * At one sample or less for each device pixel, it draws the connected curve with a dot
 * on each sample. Farther out, it draws one envelope column for each device pixel, with
 * the RMS level inside the column when `rmsVisible` is set.
 */
export function drawWaveLane(
  context: CanvasRenderingContext2D,
  view: WaveView,
  samples: PcmChannel,
  area: ChannelArea,
  colors: { outer: string; rms: string },
  rmsVisible: boolean,
): void {
  const { center, halfHeight } = area;
  if (!samples.length || view.width <= 0 || halfHeight <= 0) return;
  context.save();
  // The host owns the background. Draw on physical pixels, including at fractional DPR.
  context.setTransform(1, 0, 0, 1, 0, Math.round((center - halfHeight) * view.dpr));
  context.lineWidth = 1;
  const width = Math.round(view.width * view.dpr);
  const height = Math.round(halfHeight * 2 * view.dpr);
  context.beginPath();
  context.rect(0, 0, width, height);
  context.clip();
  // The lane fills the clip box: the baseline is its middle row, and full scale is half of it.
  const baseline = height / 2,
    half = height / 2 / FULL_SCALE;
  const density = xSample(1 / view.dpr, view) - xSample(0, view);
  if (density <= 1) {
    const points = samplePoints(samples, view, baseline, half);
    context.strokeStyle = colors.outer;
    context.fillStyle = colors.outer;
    context.beginPath();
    points.forEach((p, i) => {
      const x = Math.floor(p.x * view.dpr) + 0.5;
      const y = Math.floor(p.y) + 0.5;
      if (i === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
      context.fillRect(x - 0.5, y - 0.5, 1, 1);
    });
    if (points.length) context.stroke();
  } else {
    for (let x = 0; x < width; x++) {
      const start = xSample(x / view.dpr, view),
        end = xSample(Math.min(view.width, (x + 1) / view.dpr), view);
      const peak = samplePeak(samples, start, end);
      if (!peak) continue;
      const top = baseline - peak.max * half;
      const y = Math.round(top);
      const bottom = Math.max(y + 1, Math.round(top + (peak.max - peak.min) * half));
      context.fillStyle = colors.outer;
      context.fillRect(x, y, 1, bottom - y);
      if (rmsVisible) {
        const level = rms(samples, start, end);
        context.fillStyle = colors.rms;
        // RMS stays inside the actual signed envelope and leaves its border visible.
        const upper = Math.max(y + 1, Math.round(baseline - level * half));
        const lower = Math.min(bottom - 1, Math.round(baseline + level * half));
        if (lower > upper) context.fillRect(x, upper, 1, lower - upper);
      }
    }
  }
  context.restore();
}

/** Interpolated band envelopes with silence gaps; cache values stay source-time. */
export function drawBandEnvelope(
  context: CanvasRenderingContext2D,
  view: WaveView,
  band: { peaks: PeakCache; length: number; color: string; dash: readonly number[] },
  area: ChannelArea,
): void {
  const { peaks, length, color, dash } = band;
  const { center, halfHeight } = area;
  const base = peaks.levels[0];
  if (!base) return;
  context.strokeStyle = color;
  context.lineWidth = 1 / view.dpr;
  context.setLineDash([...dash]);
  for (const upper of [true, false]) {
    context.beginPath();
    let drawing = false;
    for (let column = 0; column <= Math.round(view.width * view.dpr); column++) {
      const x = (column + 0.5) / view.dpr;
      const first = tickToSample(view.scrollTick + x / view.pxPerTick, view.timeBase);
      const last = tickToSample(
        view.scrollTick + (x + 1 / view.dpr) / view.pxPerTick,
        view.timeBase,
      );
      if (last <= 0 || first >= length) {
        drawing = false;
        continue;
      }
      let value: number, loud: boolean;
      if (last - first <= base.framesPerBucket) {
        const center = (first + last) / (2 * base.framesPerBucket);
        const bucket = Math.floor(center),
          fraction = center - bucket;
        const valueAt = (index: number) =>
          base.minMax[Math.max(0, Math.min(base.buckets - 1, index)) * 2 + (upper ? 1 : 0)] ?? 0;
        const a = valueAt(bucket),
          b = valueAt(bucket + 1);
        value = a + (b - a) * fraction;
        loud = Math.max(Math.abs(a), Math.abs(b)) >= BAND_DRAW_MIN_ABS;
      } else {
        const range = peakRange(peaks, length, first, last);
        value = upper ? range.max : range.min;
        loud = Math.max(Math.abs(range.min), Math.abs(range.max)) >= BAND_DRAW_MIN_ABS;
      }
      if (!loud) {
        drawing = false;
        continue;
      }
      const y =
        (Math.floor((center - (value / FULL_SCALE) * halfHeight) * view.dpr) + 0.5) / view.dpr;
      if (drawing) context.lineTo(x, y);
      else {
        context.moveTo(x, y);
        drawing = true;
      }
    }
    context.stroke();
  }
  context.setLineDash([]);
}
