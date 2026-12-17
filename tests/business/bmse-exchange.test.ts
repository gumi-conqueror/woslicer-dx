import { expect, it } from 'vitest';
import { createTestApp as setup, audioFile } from '../support/app';
import { sliceSamples } from '../support/export';

it('imports BMSE cuts as one undo operation and preserves the clip numbering text', async () => {
  const f = setup();
  f.actions.setMarker(0);
  f.actions.setMarker(24);
  f.editor.setOutputOptions({ clipStartNumber: 16, useFfNumbering: true });
  await f.interop.bmseOut();
  expect(await f.platform.readClipboard()).toContain('1010000000036');
  f.actions.clearMarkers();
  await f.interop.bmseIn();
  expect(f.editor.ticks).toEqual([0, 24]);
  f.actions.undo();
  expect(f.editor.ticks).toEqual([]);
});

it('keeps BMHelper cuts before the audio start and exports their slices with leading silence', async () => {
  const f = setup();
  // 500 frames per tick. A new project has the Shift of woslicerIII, -0.1 tick, so the
  // BMHelper cut at tick 0 lies 50 frames before the audio start.
  await f.workspace.loadAudio(audioFile());
  f.editor.setNoisegateEnabled(false);
  expect(f.editor.doc.shift).toBe(-0.1);
  await f.platform.writeClipboard(
    'BMSE ClipBoard Object Data Format\r\n011000000001\r\n011000000481\r\n',
  );
  await f.interop.bmseIn();
  expect(f.editor.ticks).toEqual([0, 48]);
  await f.exporter.exportAll();
  expect(f.exported.map((file) => file.name)).toEqual(['tone_000.wav', 'tone_001.wav']);
  const samples = sliceSamples(f.exported[0]);
  expect(samples.subarray(0, 50).every((sample) => sample === 0)).toBe(true);
});
