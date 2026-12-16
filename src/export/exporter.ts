import { inject, provide, type InjectionKey } from 'vue';
import { sliceFileName, sliceRanges, type SliceRange } from '../core/slices';
import { errorMessage } from '../core/messages';
import { fileNameKey, portableStem } from '../platform/file-names';
import type { Platform, OutputFile } from '../platform/contracts';
import type { AudioEngine } from '../audio/audio-jobs';
import type { EditorStore, TaskStatus } from '../slicing/editor-store';
import type { WorkspaceAudio } from '../workspace/workspace';
import { currentTrack } from '../project/codec';
import type { ExportJob } from './export-plan';

export function createExporter(platform: Platform, editor: EditorStore, audio: WorkspaceAudio) {
  /**
   * The export can get the audio of a track: the track holds it, or the track is off and the
   * workspace can read its file.
   */
  function canExport(trackId: string): boolean {
    const track = editor.document.tracks.find((item) => item.trackId === trackId);
    return (
      !!editor.sessions.get(trackId)?.source ||
      (track?.enabled === false && audio.readable(trackId))
    );
  }
  /**
   * The slices of one track's audio, or why it has none to export. By default
   * the track's own markers cut it; an export job can give other markers and a
   * suffix for the base name. For a track that is off, the length that the project
   * records for its file places the slices.
   */
  function trackSlices(trackId: string, job?: ExportJob) {
    const extent = editor.audioExtentOf(trackId);
    const track = currentTrack(editor.document, trackId);
    if (!extent || !canExport(trackId)) return { kind: 'no-source' as const, trackId };
    const ticks = job?.ticks ?? track.slicing.markers;
    if (!ticks.length) return { kind: 'no-markers' as const, trackId };
    const { fadeoutMs, noisegateDb } = editor.sliceProcessingOf(trackId);
    const name = track.output.baseName;
    const baseName = portableStem(job?.suffix ? `${name}_${job.suffix}` : name, 'slice');
    const { ranges, skipped } = sliceRanges(ticks, extent.base, extent.length);
    async function fileAt(worker: AudioEngine, range: SliceRange): Promise<OutputFile> {
      const bytes = await worker.slice({
        start: range.start,
        end: range.end,
        fadeoutMs,
        noisegateDb,
      });
      return { name: sliceFileName(baseName, range.index), bytes };
    }
    return { kind: 'ready' as const, trackId, ticks, baseName, ranges, skipped, fileAt };
  }
  type Slices = Extract<ReturnType<typeof trackSlices>, { kind: 'ready' }>;

  /**
   * The audio that one export cuts. The engine that holds the audio of a track serves the track,
   * or else a new engine that reads the file of the track, as for a track that is off. The
   * export holds one new engine at a time: it releases the engine when it opens another track,
   * and when it ends. A track whose file the export cannot read goes to `unread`. The export
   * stops when another project replaces the project, or when the application closes.
   */
  function exportAudio() {
    const project = editor.documentGeneration;
    const unread = new Set<string>();
    let read: { trackId: string; worker: AudioEngine } | null = null;
    function assertProject(): void {
      if (audio.closed() || project !== editor.documentGeneration)
        throw new DOMException('Export cancelled', 'AbortError');
    }
    function release(): void {
      read?.worker.dispose();
      read = null;
    }
    /** The engine that renders the slices of a track, or null when the export cannot read its file. */
    async function open(trackId: string): Promise<AudioEngine | null> {
      assertProject();
      if (unread.has(trackId)) return null;
      if (read?.trackId === trackId) return read.worker;
      release();
      const own = audio.engine(trackId);
      if (own) return own;
      const reading = editor.taskStatus();
      reading.show('exportReadingTrack', { name: currentTrack(editor.document, trackId).name });
      try {
        const worker = await audio.read(trackId);
        if (worker) read = { trackId, worker };
        else unread.add(trackId);
      } finally {
        reading.end();
      }
      assertProject();
      return read?.worker ?? null;
    }
    return { unread, assertProject, open, release };
  }
  type ExportAudio = ReturnType<typeof exportAudio>;

  /**
   * Runs one export with the shared lock, its status, its audio and its failure report. An
   * export that stops because its audio or its project went away reports nothing.
   */
  async function exclusive(
    task: (progress: TaskStatus, engines: ExportAudio) => Promise<void>,
  ): Promise<void> {
    if (editor.exportLock) return;
    const progress = editor.taskStatus();
    const engines = exportAudio();
    editor.exportLock = true;
    try {
      await task(progress, engines);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        editor.setStatus('exportFailed', { message: errorMessage(error) }, true);
    } finally {
      engines.release();
      progress.end();
      editor.exportLock = false;
    }
  }

  /**
   * Writes the files of the slices, one track after another, into an archive or folder that the
   * user chooses, and shows the result. The audio of the first track opens before the
   * destination dialog, so an export without a file to write asks for no destination and writes
   * nothing. The tracks in `withoutAudio` and the tracks whose file the export cannot read count
   * as tracks without audio.
   */
  async function writeFiles(
    slices: readonly Slices[],
    directory: string,
    engines: ExportAudio,
    withoutAudio: readonly string[] = [],
  ): Promise<void> {
    const skipped = slices.reduce((sum, item) => sum + item.skipped, 0);
    // Markers after the audio end give no slices. A track without slices needs no audio.
    const tracks = [
      ...new Set(slices.filter((item) => item.ranges.length).map((item) => item.trackId)),
    ];
    if (!tracks.length) {
      editor.setStatus({ key: 'exportSkippedBeyond', params: { count: skipped } }, true);
      return;
    }
    let opened = false;
    for (const trackId of tracks) {
      opened = (await engines.open(trackId)) !== null;
      if (opened) break;
    }
    if (!opened) {
      editor.setStatus('nothingToExportNoSource', true);
      return;
    }
    async function* files(): AsyncGenerator<OutputFile> {
      for (const trackId of tracks) {
        const worker = await engines.open(trackId);
        if (worker)
          for (const item of slices)
            if (item.trackId === trackId)
              for (const range of item.ranges) {
                engines.assertProject();
                yield await item.fileAt(worker, range);
              }
      }
    }
    const count = await platform.exportFiles(files(), `${directory}.zip`);
    if (count === null) return;
    const missing = new Set([...withoutAudio, ...engines.unread]).size;
    editor.setStatus([
      { key: 'exportedSlicesTo', params: { count, directory } },
      ...(skipped ? [{ key: 'exportSkippedBeyond' as const, params: { count: skipped } }] : []),
      ...(missing
        ? [{ key: 'exportTracksWithoutAudio' as const, params: { count: missing } }]
        : []),
    ]);
  }

  async function run(single: boolean): Promise<void> {
    await exclusive(async (progress, engines) => {
      const slices = trackSlices(editor.track.trackId);
      if (slices.kind === 'no-source') {
        editor.setStatus('nothingToExportNoSource', true);
        return;
      }
      if (slices.kind === 'no-markers') {
        editor.setStatus('nothingToExportNoMarkers', true);
        return;
      }
      const { ticks, ranges, baseName } = slices;
      progress.show('exportingSlices', { count: single ? 1 : ticks.length });
      if (!single) {
        await writeFiles([slices], baseName, engines);
        return;
      }
      let index = ticks.findIndex((t) => t >= editor.cursorTick);
      if (index < 0) index = ticks.length - 1;
      const range = ranges.find((item) => item.index === index);
      if (!range) return;
      const worker = await engines.open(slices.trackId);
      if (!worker) {
        editor.setStatus('nothingToExportNoSource', true);
        return;
      }
      // The slice renders before the save dialog opens, so the dialog holds no audio that the
      // export read.
      const file = await slices.fileAt(worker, range);
      engines.release();
      if (await platform.saveFile('wav', file.name, file.bytes))
        editor.setStatus('exportedSingle', { file: file.name });
    });
  }

  /**
   * Exports export jobs into one archive or folder named after the project:
   * the audio of a track cut at a set of markers each. Each job uses its
   * track's base name and numbering; file names that name one file stop the export before
   * writing.
   */
  async function exportTracks(plan: readonly ExportJob[]): Promise<void> {
    await exclusive(async (progress, engines) => {
      const jobs = plan.map((job) => trackSlices(job.trackId, job));
      const ready = jobs.filter((job) => job.kind === 'ready');
      if (!ready.length) {
        editor.setStatus('nothingToExportNoMarkers', true);
        return;
      }
      const names = new Set<string>();
      for (const job of ready)
        for (const range of job.ranges) {
          const name = sliceFileName(job.baseName, range.index);
          const key = fileNameKey(name);
          if (names.has(key)) {
            editor.setStatus('exportNameConflict', { name }, true);
            return;
          }
          names.add(key);
        }
      progress.show('exportingSlices', { count: names.size });
      const withoutAudio = jobs.filter((job) => job.kind === 'no-source').map((job) => job.trackId);
      await writeFiles(ready, portableStem(editor.document.name, 'slices'), engines, withoutAudio);
    });
  }
  return {
    canExport,
    exportAll: () => run(false),
    exportSlice: () => run(true),
    exportTracks,
  };
}
export type Exporter = ReturnType<typeof createExporter>;
export const exporterKey: InjectionKey<Exporter> = Symbol('exporter');
export function provideExporter(exporter: Exporter): void {
  provide(exporterKey, exporter);
}
export function useExporter(): Exporter {
  const exporter = inject(exporterKey);
  if (!exporter) throw new Error('Exporter provider is missing');
  return exporter;
}
