import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { PcmChannel } from '../../src/core/audio/pcm';
import { buildPeakCache, peakRange } from '../../src/core/peaks';
import { samplePeak } from '../../src/timeline/waveform/peaks';

/**
 * Audio of one to three channels, as PCM16 or as decoded floating-point audio: silence
 * with up to 12 single-frame peaks, so that a summary that drops a frame loses a peak.
 */
const spikes: fc.Arbitrary<PcmChannel[]> = fc
  .record({
    frames: fc.integer({ min: 0, max: 50_000 }),
    float: fc.boolean(),
    channels: fc.array(
      fc.array(fc.tuple(fc.nat(), fc.integer({ min: -40_000, max: 40_000 })), { maxLength: 12 }),
      { minLength: 1, maxLength: 3 },
    ),
  })
  .map(({ frames, float, channels }) =>
    channels.map((peaks) => {
      const data = float ? new Float32Array(frames) : new Int16Array(frames);
      if (frames) for (const [at, value] of peaks) data[at % frames] = value;
      return data;
    }),
  );

/** Whether a sample of `channels` in the frames [start, end) lies outside [min, max]. */
function outside(
  channels: readonly PcmChannel[],
  start: number,
  end: number,
  { min, max }: { min: number; max: number },
): boolean {
  return channels.some((channel) =>
    channel.subarray(start, end).some((sample) => sample < min || sample > max),
  );
}

describe('the waveform at the sample level', () => {
  it('draws neighbouring columns that meet, at any zoom', () => {
    fc.assert(
      fc.property(
        fc.int16Array({ minLength: 1, maxLength: 200 }),
        fc.double({ min: 0, max: 1, minExcluded: true, maxExcluded: true, noNaN: true }),
        fc.double({ min: 0.01, max: 50, noNaN: true }),
        fc.double({ min: 0.01, max: 50, noNaN: true }),
        (samples, at, leftWidth, rightWidth) => {
          // Two columns that share an edge inside the audio.
          const edge = at * samples.length;
          const left = samplePeak(samples, edge - leftWidth, edge);
          const right = samplePeak(samples, edge, edge + rightWidth);
          if (!left || !right) throw new Error('A column inside the audio has no peak');
          expect(Math.max(left.min, right.min)).toBeLessThanOrEqual(Math.min(left.max, right.max));
          const first = Math.max(0, Math.ceil(edge - leftWidth));
          expect(outside([samples], first, Math.ceil(edge), left)).toBe(false);
        },
      ),
    );
  });
});

describe('the waveform peak cache', () => {
  it('holds each finer level in each coarser one, so zooming out hides no peak', () => {
    fc.assert(
      fc.property(spikes, fc.integer({ min: 1, max: 64 }), (channels, baseBucket) => {
        const { levels } = buildPeakCache(channels, baseBucket);
        const [finest, ...coarser] = levels;
        if (!finest) throw new Error('The cache has no level');
        const length = channels[0]?.length ?? 0;
        if (!length) {
          expect([...finest.minMax]).toEqual([0, 0]);
          return;
        }
        // A bucket of the finest level holds every sample of its frames and takes its values from them.
        const hidden: number[] = [];
        const taken = new Uint8Array(finest.buckets);
        for (const channel of channels)
          for (let frame = 0; frame < length; frame++) {
            const index = Math.floor(frame / finest.framesPerBucket);
            const min = finest.minMax[index * 2] ?? 0,
              max = finest.minMax[index * 2 + 1] ?? 0,
              value = channel[frame] ?? 0;
            if (value < min || value > max) hidden.push(frame);
            if (value === min) taken[index] |= 1;
            if (value === max) taken[index] |= 2;
          }
        expect(hidden).toEqual([]);
        expect([...taken.keys()].filter((index) => taken[index] !== 3)).toEqual([]);
        // A coarser bucket holds the finer buckets of its frames and takes its values from them.
        for (const [step, level] of coarser.entries()) {
          const finer = levels[step] ?? finest;
          const span = level.framesPerBucket / finer.framesPerBucket;
          const wrong: number[] = [];
          for (let index = 0; index < level.buckets; index++) {
            const min = level.minMax[index * 2] ?? 0,
              max = level.minMax[index * 2 + 1] ?? 0;
            let holds = true,
              minTaken = false,
              maxTaken = false;
            for (
              let part = index * span;
              part < Math.min(finer.buckets, (index + 1) * span);
              part++
            ) {
              const partMin = finer.minMax[part * 2] ?? 0,
                partMax = finer.minMax[part * 2 + 1] ?? 0;
              holds &&= min <= partMin && max >= partMax;
              minTaken ||= min === partMin;
              maxTaken ||= max === partMax;
            }
            if (!holds || !minTaken || !maxTaken) wrong.push(index);
          }
          expect(wrong).toEqual([]);
        }
      }),
    );
  });

  it('shows every sample of any frame range', () => {
    fc.assert(
      fc.property(
        spikes.filter((channels) => (channels[0]?.length ?? 0) > 0),
        fc.integer({ min: 1, max: 8 }),
        fc.nat(),
        fc.nat(),
        (channels, baseBucket, from, size) => {
          const length = channels[0]?.length ?? 0;
          const start = from % length;
          const end = start + 1 + (size % (length - start));
          const range = peakRange(buildPeakCache(channels, baseBucket), length, start, end);
          expect(outside(channels, start, end, range)).toBe(false);
        },
      ),
    );
  });
});
