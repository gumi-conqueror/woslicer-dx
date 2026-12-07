import { expect, it, vi } from 'vitest';
import {
  createTestApp as setup,
  audioFile,
  chosen,
  deferred,
  processorEngine,
} from '../support/app';
import { suggestOnsets } from '../../src/core/audio/onsets';
import { wavFile } from '../support/audio';

it('detects real burst onsets in one undo transaction and preserves legacy edge detection', async () => {
  const f = setup();
  const pcm = new Int16Array(96000);
  for (const start of [12000, 48000, 72000])
    for (let i = start; i < start + 4800; i++) pcm[i] = Math.round(Math.sin(i / 9) * 18000);
  await f.workspace.loadAudio(
    chosen({
      name: 'bursts.wav',
      reference: null,
      bytes: wavFile([pcm], 48000),
    }),
  );
  f.editor.setBandDetection({ snap: false });
  await f.detection.detect();
  expect(f.editor.ticks.length).toBeGreaterThan(0);
  expect(f.editor.ticks.every(f.editor.legalTick)).toBe(true);
  f.actions.undo();
  expect(f.editor.ticks).toEqual([]);
  // A 16-bit WAV decodes to its own sample values on the FULL_SCALE amplitude scale.
  const expected = suggestOnsets({
    channels: [pcm],
    timebase: { bpm: 120, shift: 0, sampleRate: 48000 },
    grid: 4,
  }).filter(f.editor.legalTick);
  await f.detection.edgeDetect();
  expect(f.editor.ticks).toEqual(expected);
  f.actions.undo();
  expect(f.editor.ticks).toEqual([]);
});

it('analyzes the bands for visible band lines while the detection panel is closed', async () => {
  const f = setup();
  f.editor.bandsVisible = true;
  await f.workspace.loadAudio(audioFile());
  expect(f.editor.bandsVisible).toBe(true);
  await vi.waitFor(() => expect(f.editor.bandAnalysis).not.toBeNull());
});

it('ignores late detection results when the time base was edited', async () => {
  const detected = deferred<number[]>();
  const detect = vi.fn(() => detected.promise);
  const f = setup(() => ({ ...processorEngine(), detect }));
  await f.workspace.loadAudio(audioFile());
  await f.detection.ensureBands();
  const detecting = f.detection.detect();
  await Promise.resolve();
  await Promise.resolve();
  f.editor.setDocumentOptions({ bpm: 180 });
  expect(detect).toHaveBeenCalledOnce();
  detected.resolve([24]);
  await detecting;
  expect(f.editor.ticks).toEqual([]);
  expect(f.editor.bandBusy).toBe(false);
});

it('shows the band analysis status only while the analysis runs', async () => {
  const gate = deferred();
  const f = setup(() => {
    const engine = processorEngine();
    return {
      ...engine,
      async bands() {
        await gate.promise;
        return engine.bands();
      },
    };
  });
  await f.workspace.loadAudio(audioFile());
  const ready = f.editor.status;
  const analysis = f.detection.ensureBands();
  expect(f.editor.status.segments).toEqual([{ key: 'analyzingBands' }]);
  gate.resolve();
  await analysis;
  expect(f.editor.bandAnalysis).not.toBeNull();
  expect(f.editor.status).toEqual(ready);
});

it('keeps detection settings with the track as undoable project edits', () => {
  const f = setup();
  f.editor.setBandDetection({ thresholdDb: 12, bands: { low: false, mid: true, high: true } });
  const track = f.editor.document.tracks[0];
  expect(track?.slicing.bandDetection).toEqual({
    bands: { low: false, mid: true, high: true },
    thresholdDb: 12,
    minGapUnits: 1,
    snap: true,
  });
  expect(f.editor.isDirty).toBe(true);
  f.actions.undo();
  expect(f.editor.bandDetection.thresholdDb).toBe(6);
  expect(f.editor.bandDetection.bands.low).toBe(true);
});
