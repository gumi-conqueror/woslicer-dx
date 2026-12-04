import { test } from 'vitest';
import assert from 'node:assert/strict';
import { samplePeak } from '../../src/timeline/waveform/peaks.js';
import { rms } from '../../src/timeline/waveform/rms.js';
import { samplePoints } from '../../src/timeline/waveform/sample-geometry.js';
import type { WaveView } from '../../src/timeline/waveform/sample-geometry.js';
const base: WaveView = {
  timeBase: { bpm: 60, sampleRate: 480, shift: 0 },
  scrollTick: 0,
  pxPerTick: 20,
  width: 100,
  dpr: 1,
};
test('RMS and signed detail coordinates', () => {
  assert.equal(rms(new Float32Array([-1, 1, -1, 1]), 0, 4), 1);
  const points = samplePoints(new Float32Array([1, -1, 0.5]), base, 50, 50);
  assert.deepEqual(
    points.map((p) => [p.x, p.y]),
    [
      [0, 0],
      [2, 100],
      [4, 25],
    ],
  );
  const narrow = { ...base, width: 4, scrollTick: 0.1 };
  assert.deepEqual(
    samplePoints(new Float32Array([1, -1, 0.5]), narrow, 50, 50).map((p) => p.x),
    [0, 2],
  );
});

test('a viewport between adjacent samples keeps the connecting segment', () => {
  const points = samplePoints(
    new Float32Array([0.5, -0.5]),
    { ...base, scrollTick: 0.025, width: 0.5 },
    50,
    50,
  );
  assert.equal(points.length, 2);
  assert.ok(points[0].x < 0);
  assert.ok(points[1].x > 0.5);
});
test('pixel intervals include boundary crossings without inventing samples past the source', () => {
  const samples = new Float32Array([0, 1, 0]);
  assert.deepEqual(samplePeak(samples, 0.5, 1.5), { min: 0.5, max: 1 });
  assert.deepEqual(samplePeak(samples, -1, 0.5), { min: 0, max: 0.5 });
  assert.deepEqual(samplePeak(samples, 1.5, 4), { min: 0, max: 0.5 });
  assert.equal(samplePeak(samples, 3, 4), null);
});
