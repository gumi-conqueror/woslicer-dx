import { expect, it, vi } from 'vitest';
import {
  createTestApp as setup,
  audioFile,
  deferred,
  processorEngine,
  twoTracks,
} from '../support/app';

it('refuses re-entrant detection and export while their busy flags hold', async () => {
  const f = setup();
  await f.workspace.loadAudio(audioFile());
  f.actions.setMarker(12);
  const written = deferred<number>();
  const exportFiles = vi.spyOn(f.platform, 'exportFiles').mockReturnValue(written.promise);
  const exporting = f.exporter.exportAll();
  expect(f.editor.exportLock).toBe(true);
  await f.exporter.exportAll(); // re-entry is a no-op while the first export holds
  expect(exportFiles).toHaveBeenCalledOnce();
  written.resolve(1);
  await exporting;
  expect(f.editor.exportLock).toBe(false);
});

it('exports an empty slice for a marker at the source end and skips later markers', async () => {
  const f = setup();
  // 48000 frames at 120 BPM and a Shift of 0: 500 frames per tick, so tick 96 is the source end.
  await f.workspace.loadAudio(audioFile());
  f.editor.setDocumentOptions({ shift: 0 });
  f.editor.setNoisegateEnabled(false);
  f.editor.addTicks('addMarkers', [0, 48, 96, 120]);
  await f.exporter.exportAll();
  expect(f.exported.map((file) => file.name)).toEqual([
    'tone_000.wav',
    'tone_001.wav',
    'tone_002.wav',
  ]);
  expect(f.exported[2].bytes.byteLength).toBe(44);
  expect(f.editor.exportLock).toBe(false);
  expect(f.editor.status.segments.some((segment) => segment.key === 'exportSkippedBeyond')).toBe(
    true,
  );
});

it('exports a marker before the audio start as a slice that begins with silence', async () => {
  const f = setup();
  // 500 frames per tick. An offset of -24 starts the audio at tick 24, so the slice of
  // the marker at tick 0 has 24 × 500 frames of silence before the audio.
  await f.workspace.loadAudio(audioFile());
  f.editor.setNoisegateEnabled(false);
  f.editor.setDocumentOptions({ shift: -24 });
  f.editor.addTicks('addMarkers', [0, 48]);
  expect(f.editor.ticks).toEqual([0, 48]);
  await f.exporter.exportAll();
  expect(f.exported.map((file) => file.name)).toEqual(['tone_000.wav', 'tone_001.wav']);
  // A 44-byte header, then 16-bit mono frames: 12000 silent frames, then the tone.
  const samples = new Int16Array(f.exported[0].bytes.slice(44).buffer);
  expect(samples.subarray(0, 12000).every((sample) => sample === 0)).toBe(true);
  expect(samples.subarray(12000).some((sample) => sample !== 0)).toBe(true);
});

it('stops an old export iterator before it can render from a replacement source', async () => {
  const f = setup();
  await f.workspace.loadAudio(audioFile());
  f.editor.addTicks('addMarkers', [0, 48]);
  let continuationRejected = false;
  f.platform.exportFiles = async (files) => {
    const iterator = files[Symbol.asyncIterator]();
    const first = await iterator.next();
    expect(first.done).toBe(false);
    await f.workspace.loadAudio(audioFile('replacement.wav'));
    try {
      await iterator.next();
    } catch {
      continuationRejected = true;
    }
    return 1;
  };
  await f.exporter.exportAll();
  expect(continuationRejected).toBe(true);
  expect(f.editor.source?.name).toBe('replacement');
  expect(f.editor.isError).toBe(false);
});

it('goes on with an export while another track releases its audio', async () => {
  const { f, kickId, snareId } = await twoTracks();
  f.editor.selectTrack(kickId);
  f.editor.addTicks('addMarkers', [0, 48]);
  let lockedAfterRelease: boolean | null = null;
  f.platform.exportFiles = async (files) => {
    let count = 0;
    for await (const file of files) {
      f.exported.push(file);
      if (++count > 1) continue;
      f.workspace.switchTrack(snareId, false);
      await vi.waitFor(() => expect(f.editor.sessions.get(snareId)?.source).toBeNull());
      lockedAfterRelease = f.editor.exportLock;
    }
    return count;
  };
  await f.exporter.exportAll();
  expect(f.exported.map((file) => file.name)).toEqual(['kick_000.wav', 'kick_001.wav']);
  expect(lockedAfterRelease).toBe(true);
  expect(f.editor.status.segments[0]?.key).toBe('exportedSlicesTo');
  expect(f.editor.exportLock).toBe(false);
});

it('does not render any output or keep its status when the host cancels destination selection', async () => {
  let renders = 0;
  const f = setup(() => {
    const engine = processorEngine();
    return {
      ...engine,
      async slice(params) {
        renders++;
        return engine.slice(params);
      },
    };
  });
  await f.workspace.loadAudio(audioFile());
  f.actions.setMarker(0);
  const before = f.editor.status;
  let during: unknown;
  f.platform.exportFiles = () => {
    during = f.editor.status.segments;
    return Promise.resolve(null);
  };
  await f.exporter.exportAll();
  expect(renders).toBe(0);
  expect(f.editor.exportLock).toBe(false);
  // The status bar shows the export while it runs, and the earlier status after it.
  expect(during).toEqual([{ key: 'exportingSlices', params: { count: 1 } }]);
  expect(f.editor.status).toEqual(before);
});
