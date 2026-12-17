import { sampleToTick, tickToSample, type TimeBase } from '../../core/timebase.js';
import type { PcmChannel } from '../../core/audio/pcm.js';
import { tickToX, xToTick, type TimelineView } from '../geometry.js';
/** The visible part of the timeline: sizes in CSS pixels, `dpr` device pixels per CSS pixel. */
export interface WaveView extends TimelineView {
  width: number;
  dpr: number;
  timeBase: TimeBase;
}
function sampleX(sample: number, view: WaveView): number {
  return tickToX(sampleToTick(sample, view.timeBase), view);
}
export function xSample(x: number, view: WaveView): number {
  return tickToSample(xToTick(x, view), view.timeBase);
}
export interface SamplePoint {
  readonly x: number;
  readonly y: number;
}
export function samplePoints(
  samples: PcmChannel,
  view: WaveView,
  baseline: number,
  halfHeight: number,
): SamplePoint[] {
  // Keep adjacent samples so a viewport between two samples still shows their segment.
  const begin = Math.max(0, Math.floor(xSample(0, view))),
    end = Math.min(samples.length - 1, Math.ceil(xSample(view.width, view)));
  const points: SamplePoint[] = [];
  for (let i = begin; i <= end; i++)
    points.push({ x: sampleX(i, view), y: baseline - samples[i] * halfHeight });
  return points;
}
