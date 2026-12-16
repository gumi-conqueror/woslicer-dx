import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  clickSpacingTicks,
  firstClickTick,
  summarizeTaps,
  tapDeviationMs,
} from '../../src/core/calibration.js';

// 120 BPM at 48 kHz: a tick is 500 samples, a beat (48 ticks) 24000 samples.
const BASE = { bpm: 120, shift: -0.1, sampleRate: 48000 };
/** Samples per millisecond at the rates 1×, 0.5× and 0.25×. */
const NORMAL = 48;
const HALF = 24;
const QUARTER = 12;

test('clicks come 600 ms apart or more, and less than 1200 ms, on whole fractions or multiples of a beat', () => {
  // A beat at 120 BPM is 500 ms: a click on every second beat, 1000 ms apart.
  assert.equal(clickSpacingTicks(BASE, NORMAL), 96);
  // At half speed a beat is 1000 ms; at a quarter, 2000 ms, so a click comes on each half beat.
  assert.equal(clickSpacingTicks(BASE, HALF), 48);
  assert.equal(clickSpacingTicks(BASE, QUARTER), 24);
  // 100 BPM: a beat is exactly 600 ms.
  assert.equal(clickSpacingTicks({ ...BASE, bpm: 100 }, NORMAL), 48);
  // 200 BPM at 1.5×: a beat is 200 ms, so four beats are 800 ms.
  assert.equal(clickSpacingTicks({ ...BASE, bpm: 200 }, 72), 192);
  // 5 BPM at 0.25×: a beat is 48 s. Clicks stop at a 16th of a beat, 3 ticks or 3 s.
  assert.equal(clickSpacingTicks({ ...BASE, bpm: 5 }, QUARTER), 3);
});

test('the first click at or after a position is on a multiple of the spacing', () => {
  // Tick 96 is at sample (96 - 0.1) × 500 = 47950.
  assert.equal(firstClickTick(47950, BASE, 96), 96);
  assert.equal(firstClickTick(47951, BASE, 96), 192);
  assert.equal(firstClickTick(0, BASE, 96), 96);
});

test('a tap deviation is the time from the nearest click, as heard', () => {
  // At 1×, the click at tick 96 sounds at sample 47950; 1440 samples are 30 ms.
  assert.equal(tapDeviationMs(47950 + 1440, NORMAL, BASE), 30);
  assert.equal(tapDeviationMs(47950 - 960, NORMAL, BASE), -20);
  // Past half of the spacing, the tap belongs to the next click, at tick 192 and sample 95950.
  assert.equal(tapDeviationMs(95950 - 4800, NORMAL, BASE), -100);
  // At half speed, clicks are 48 ticks apart, and 30 ms as heard are only 720 samples.
  assert.equal(tapDeviationMs(23950 + 720, HALF, BASE), 30);
});

test('the summary has the median, the mean and the spread of the taps', () => {
  // Sorted: -10, 20, 30, 40. The mean is 20; the squared differences 900, 0, 100 and 400
  // make a variance of 350.
  const summary = summarizeTaps([30, -10, 20, 40]);
  assert.equal(summary.count, 4);
  assert.equal(summary.medianMs, 25);
  assert.equal(summary.meanMs, 20);
  assert.ok(Math.abs(summary.spreadMs - Math.sqrt(350)) < 1e-9);
  assert.equal(summarizeTaps([25, 5, 90]).medianMs, 25);
  assert.deepEqual(summarizeTaps([]), { count: 0, medianMs: 0, meanMs: 0, spreadMs: 0 });
});
