import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { renderSlice } from '../../src/core/audio/slice';
import { sliceRanges } from '../../src/core/slices';
import { tickAfterAudioEnd } from '../../src/core/timebase';
import { FIELD_RANGES } from '../../src/project/schema';
import { sourceAudio } from '../support/audio';
import { numberIn } from '../support/project';

/** A time base with a BPM that the BPM box accepts (0.01 and up) and a Shift of any sign. */
const timeBase = fc.record({
  bpm: numberIn({ min: 0.01, max: FIELD_RANGES.bpm.max }),
  shift: numberIn({ min: -2000, max: 2000 }),
  sampleRate: fc.constantFrom(8000, 44100, 48000, 96000),
});

describe('the slices of an export', () => {
  it('number each slice as its marker, follow each other and skip only markers after the audio end', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.integer({ min: 0, max: 4000 }), { maxLength: 30 }),
        timeBase,
        fc.integer({ min: 0, max: 2_000_000 }),
        (markers, base, length) => {
          const { ranges, skipped } = sliceRanges(markers, base, length);
          const ticks = [...markers].sort((a, b) => a - b);
          // Slice n starts at marker n, so the file number is the marker number.
          expect(ranges.map((range) => range.index)).toEqual(ranges.map((_, n) => n));
          expect(ranges.map((range) => range.tick)).toEqual(ticks.slice(0, ranges.length));
          // A slice ends where the next one starts; the last one reaches the audio end.
          for (const [n, range] of ranges.slice(0, -1).entries())
            expect(range.end).toBe(ranges[n + 1]?.start);
          if (ranges.length) expect(ranges.at(-1)?.end).toBeGreaterThanOrEqual(length);
          // The export skips exactly the markers that the editor refuses after the audio end.
          const audio = { base, length };
          expect(ranges.some((range) => tickAfterAudioEnd(range.tick, audio))).toBe(false);
          expect(ticks.slice(ranges.length).every((tick) => tickAfterAudioEnd(tick, audio))).toBe(
            true,
          );
          expect(skipped).toBe(ticks.length - ranges.length);
        },
      ),
    );
  });
});

describe('a slice that starts before the audio', () => {
  // Any PCM16 audio of 0 to 3000 frames in one or two channels.
  const source = fc
    .tuple(fc.integer({ min: 1, max: 2 }), fc.integer({ min: 0, max: 3000 }))
    .chain(([channels, frames]) =>
      fc.array(fc.int16Array({ minLength: frames, maxLength: frames }), {
        minLength: channels,
        maxLength: channels,
      }),
    )
    .map((channels) => sourceAudio(channels, 48000));

  it('is the slice that starts at the audio start, after silence for the frames before it', () => {
    fc.assert(
      fc.property(
        source,
        fc.integer({ min: 1, max: 3000 }),
        fc.integer({ min: 1, max: 4000 }),
        fc.integer({ min: 0, max: 50 }),
        (audio, before, end, fadeoutMs) => {
          // The gate at 0 dB cuts only trailing digital silence, the same in both slices.
          const params = { end, fadeoutMs, noisegateDb: 0 };
          const early = renderSlice(audio, { ...params, start: -before });
          const atStart = renderSlice(audio, { ...params, start: 0 });
          if (atStart.length === 0) {
            expect(early.length).toBe(0);
            return;
          }
          expect(early.length).toBe(before + atStart.length);
          for (const [c, channel] of early.channels.entries()) {
            expect(channel.subarray(0, before).every((sample) => sample === 0)).toBe(true);
            expect(channel.subarray(before)).toEqual(atStart.channels[c]);
          }
        },
      ),
    );
  });
});
