import { test } from 'vitest';
import assert from 'node:assert/strict';
import { buildPeakCache, peakRange } from '../../src/core/peaks.js';

test('a constant signal yields RMS equal to its value at every level', () => {
  const value = 8000;
  const cache = buildPeakCache([Int16Array.from({ length: 4096 }, () => value)]);
  for (const level of cache.levels) {
    for (let b = 0; b < level.buckets; b++) {
      assert.equal(level.rms[b], value, `level ${level.framesPerBucket} bucket ${b}`);
      assert.equal(level.minMax[b * 2], value);
      assert.equal(level.minMax[b * 2 + 1], value);
    }
  }
});

test('a sine keeps its peak values over the whole file', () => {
  const peak = 32000;
  const frames = 48000;
  const data = Int16Array.from({ length: frames }, (_, i) =>
    Math.round(Math.sin((2 * Math.PI * i) / 100) * peak),
  );
  const cache = buildPeakCache([data]);
  const range = peakRange(cache, frames, 0, frames);
  assert.equal(range.max, peak);
  assert.equal(range.min, -peak);
});

test('two-channel buckets merge both channels into one min/max set', () => {
  // Channel 0 constant +8000, channel 1 constant -6000.
  const cache = buildPeakCache([
    Int16Array.from({ length: 512 }, () => 8000),
    Int16Array.from({ length: 512 }, () => -6000),
  ]);
  const range = peakRange(cache, 512, 0, 512);
  assert.equal(range.min, -6000);
  assert.equal(range.max, 8000);
});
