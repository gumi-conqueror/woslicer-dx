import { afterEach, expect, it } from 'vitest';
import { nextTick } from 'vue';
import { audioFile, createTestApp } from '../support/app';

afterEach(() => localStorage.clear());

it('keeps the tap offset on this device when the project closes and the app starts again', async () => {
  const first = createTestApp();
  await first.workspace.loadAudio(audioFile('offset.wav'));
  first.calibration.offsetMs = 32;
  await first.workspace.reset();
  expect(first.calibration.offsetMs).toBe(32);
  await nextTick();
  // A new app start reads the stored offset.
  expect(createTestApp().calibration.offsetMs).toBe(32);
});
