import type { PcmChannel } from '../../core/audio/pcm';
// RMS requires actual source samples, never min/max estimates.
export function rms(samples: PcmChannel, start: number, end: number): number {
  const begin = Math.max(0, Math.ceil(start)),
    limit = Math.min(samples.length, Math.ceil(end));
  if (begin >= limit) return 0;
  let sum = 0;
  for (let i = begin; i < limit; i++) {
    const value = samples[i];
    sum += value * value;
  }
  return Math.sqrt(sum / (limit - begin));
}
