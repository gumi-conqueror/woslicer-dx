import { expect, it, vi } from 'vitest';
import type { AudioEngine } from '../../src/audio/audio-jobs';
import { defaultSelection, exportJobs, markerRows } from '../../src/export/export-plan';
import {
  createTestApp as setup,
  audioFile,
  deferred,
  processorEngine,
  twoTracks,
} from '../support/app';

type App = ReturnType<typeof setup>;

/** The plan that the export window starts with: every track cut at its own markers. */
function windowPlan(f: App) {
  const { tracks } = f.editor.document;
  const rows = markerRows(tracks);
  return exportJobs(tracks, rows, defaultSelection(rows));
}
/** Switches a track off and waits until it releases its audio. */
async function switchOff(f: App, trackId: string) {
  f.workspace.switchTrack(trackId, false);
  await vi.waitFor(() => expect(f.editor.sessions.get(trackId)?.source).toBeNull());
}
const names = (files: readonly { name: string }[]) => files.map((file) => file.name);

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

it('exports a track that is off from its file, with the files of the track while it is on', async () => {
  const { f, snareId } = await twoTracks();
  f.editor.addTicks('addMarkers', [0, 24]);
  await f.exporter.exportTracks(windowPlan(f));
  const whileOn = f.exported.splice(0);
  await switchOff(f, snareId);
  await f.exporter.exportTracks(windowPlan(f));
  expect(names(f.exported)).toEqual([
    'kick_000.wav',
    'kick_001.wav',
    'snare_000.wav',
    'snare_001.wav',
  ]);
  expect(f.exported).toEqual(whileOn);
  expect(f.editor.status.segments.map((segment) => segment.key)).toEqual(['exportedSlicesTo']);
  // The track stays off and holds no audio.
  expect(f.editor.track.enabled).toBe(false);
  expect(f.editor.source).toBeNull();
});

it('holds the audio of one track that is off at a time while it exports', async () => {
  const live = new Set<AudioEngine>();
  let most = 0;
  const f = setup(() => {
    const engine = processorEngine();
    const counted: AudioEngine = {
      ...engine,
      dispose() {
        live.delete(counted);
        engine.dispose();
      },
    };
    live.add(counted);
    most = Math.max(most, live.size);
    return counted;
  });
  const { kickId, snareId } = await twoTracks(f);
  f.editor.addTicks('addMarkers', [0, 24]);
  await switchOff(f, kickId);
  await switchOff(f, snareId);
  expect(live.size).toBe(0);
  most = 0;
  // The export reads the file of the first track before the destination dialog opens.
  // Cancelling the dialog releases that audio.
  vi.spyOn(f.platform, 'exportFiles').mockResolvedValueOnce(null);
  await f.exporter.exportTracks(windowPlan(f));
  expect(f.exported).toEqual([]);
  expect(live.size).toBe(0);
  await f.exporter.exportTracks(windowPlan(f));
  expect(names(f.exported)).toEqual([
    'kick_000.wav',
    'kick_001.wav',
    'snare_000.wav',
    'snare_001.wav',
  ]);
  expect(most).toBe(1);
  expect(live.size).toBe(0);
});

it('skips a track that is off when its file is no longer its audio, and exports the others', async () => {
  const { f, kick, kickId } = await twoTracks();
  f.editor.addTicks('addMarkers', [0, 24]);
  await switchOff(f, kickId);
  // Another program changed the file of the kick.
  kick.open = () => Promise.resolve(audioFile('kick.wav', 12000));
  await f.exporter.exportTracks(windowPlan(f));
  expect(names(f.exported)).toEqual(['snare_000.wav', 'snare_001.wav']);
  expect(f.editor.status.segments.at(-1)).toEqual({
    key: 'exportTracksWithoutAudio',
    params: { count: 1 },
  });
  expect(f.editor.exportLock).toBe(false);
});

it('asks for no destination when two file names differ only in letter case', async () => {
  const { f, kickId, snareId } = await twoTracks();
  f.editor.selectTrack(kickId);
  f.editor.addTicks('addMarkers', [0, 24]);
  f.editor.setOutputOptions({ baseName: 'Kick' });
  f.editor.selectTrack(snareId);
  f.editor.addTicks('addMarkers', [0, 24]);
  f.editor.setOutputOptions({ baseName: 'kick' });
  const exportFiles = vi.spyOn(f.platform, 'exportFiles');
  await f.exporter.exportTracks(windowPlan(f));
  // On Windows and macOS, Kick_000.wav and kick_000.wav are one file.
  expect(exportFiles).not.toHaveBeenCalled();
  expect(f.editor.status.segments).toEqual([
    { key: 'exportNameConflict', params: { name: 'kick_000.wav' } },
  ]);
  expect(f.editor.isError).toBe(true);
});

it('asks for no destination when the export cannot read the file of any track', async () => {
  const { f, kick, snare, kickId, snareId } = await twoTracks();
  f.editor.addTicks('addMarkers', [0, 24]);
  await switchOff(f, kickId);
  await switchOff(f, snareId);
  await f.workspace.flushSession();
  // After a restart, the files of the tracks are gone.
  const restored = setup();
  restored.session = f.session;
  await restored.workspace.restoreSession();
  const reopen = vi.spyOn(restored.platform, 'reopenFile');
  const exportFiles = vi.spyOn(restored.platform, 'exportFiles');
  await restored.exporter.exportTracks(windowPlan(restored));
  await restored.exporter.exportAll();
  // Each export looked for the files of its tracks and asked for no destination.
  expect(reopen.mock.calls).toEqual([[kick.reference], [snare.reference], [snare.reference]]);
  expect(exportFiles).not.toHaveBeenCalled();
  expect(restored.editor.status.segments).toEqual([{ key: 'nothingToExportNoSource' }]);
  expect(restored.editor.isError).toBe(true);
});

it('asks for no destination when all markers are after the audio end', async () => {
  const f = setup();
  // 48000 frames at 120 BPM and a Shift of 0: the audio ends at tick 96.
  await f.workspace.loadAudio(audioFile());
  f.editor.setDocumentOptions({ shift: 0 });
  f.editor.addTicks('addMarkers', [120, 144]);
  const exportFiles = vi.spyOn(f.platform, 'exportFiles');
  await f.exporter.exportAll();
  expect(exportFiles).not.toHaveBeenCalled();
  expect(f.editor.status.segments).toEqual([{ key: 'exportSkippedBeyond', params: { count: 2 } }]);
  expect(f.editor.isError).toBe(true);
});

it('exports the slices of the current track while it is off, from its file', async () => {
  const f = setup();
  await f.workspace.loadAudio(audioFile());
  f.editor.addTicks('addMarkers', [0, 48]);
  await f.run('toggle-track-enabled');
  expect(f.editor.source).toBeNull();
  await f.run('export-all');
  expect(names(f.exported)).toEqual(['tone_000.wav', 'tone_001.wav']);
  // The cursor is at tick 0, so the slice of the first marker exports.
  await f.run('export-slice');
  expect(names(f.saved)).toEqual(['tone_000.wav']);
  expect(f.editor.track.enabled).toBe(false);
  expect(f.editor.source).toBeNull();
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
