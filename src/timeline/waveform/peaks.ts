import type { PcmChannel } from '../../core/audio/pcm';
// Adapted from waveform-playlist. Copyright (c) 2015 Naomi.
// MIT license: LICENSE. Credits: NOTICE.
export interface Peak {
  readonly min: number;
  readonly max: number;
}
export function samplePeak(samples: PcmChannel, start: number, end: number): Peak | null {
  if (!samples.length || end <= 0 || start >= samples.length || start >= end) return null;
  const begin = Math.max(0, Math.ceil(start)),
    limit = Math.min(samples.length, Math.ceil(end));
  // Include the signal at both pixel edges. Sample-only bins leave gaps where
  // the line crosses a pixel boundary between two source samples.
  const left = interpolateSample(samples, start),
    right = interpolateSample(samples, end);
  let min = Math.min(left, right),
    max = Math.max(left, right);
  for (let i = begin; i < limit; i++) {
    const value = samples[i];
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  return { min, max };
}

function interpolateSample(samples: PcmChannel, position: number): number {
  const clamped = Math.max(0, Math.min(samples.length - 1, position));
  const index = Math.floor(clamped),
    fraction = clamped - index;
  const left = samples[index],
    right = samples[Math.min(index + 1, samples.length - 1)];
  return left + (right - left) * fraction;
}
