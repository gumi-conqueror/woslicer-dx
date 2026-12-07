import { inject, provide, type InjectionKey } from 'vue';
import { sliceFileName, sliceRanges, type SliceRange } from '../core/slices';
import { errorMessage } from '../core/messages';
import { portableStem } from '../platform/file-names';
import type { Platform, OutputFile } from '../platform/contracts';
import type { AudioEngine } from '../audio/audio-jobs';
import type { EditorStore, TaskStatus } from '../slicing/editor-store';
import type { WorkspaceAudio } from '../workspace/workspace';
import { currentTrack } from '../project/codec';
import type { ExportJob } from './export-plan';

export function createExporter(platform: Platform, editor: EditorStore, audio: WorkspaceAudio) {
  /**
   * The export can get the audio of a track: the track holds it, or the workspace can read the
   * file of the track, as for a track that is off.
   */
  function canExport(trackId: string): boolean {
    return !!editor.sessions.get(trackId)?.source || audio.readable(trackId);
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
   * Renders the files of the slices, one track after another. The engine that holds the audio
   * of a track renders its slices, or else a new engine that reads the file of the track, as
   * for a track that is off. The export releases a new engine after the last slice of its
   * track, so it holds the audio of one track that is off at a time. A track whose file cannot
   * be read goes to `unread`. The export stops when another project replaces the project, or
   * when the application closes.
   */
  async function* render(
    slices: readonly Slices[],
    unread: Set<string>,
  ): AsyncGenerator<OutputFile> {
    const project = editor.documentGeneration;
    function assertProject(): void {
      if (audio.closed() || project !== editor.documentGeneration)
        throw new DOMException('Export cancelled', 'AbortError');
    }
    for (const trackId of new Set(slices.map((item) => item.trackId))) {
      assertProject();
      let worker = audio.engine(trackId);
      const owned = worker === null;
      if (!worker) {
        const reading = editor.taskStatus();
        reading.show('exportReadingTrack', { name: currentTrack(editor.document, trackId).name });
        try {
          worker = await audio.read(trackId);
        } finally {
          reading.end();
        }
      }
      if (!worker) {
        unread.add(trackId);
        continue;
      }
      try {
        for (const item of slices)
          if (item.trackId === trackId)
            for (const range of item.ranges) {
              assertProject();
              yield await item.fileAt(worker, range);
            }
      } finally {
        if (owned) worker.dispose();
      }
    }
  }

  /**
   * Runs one export with the shared lock, its status and its failure report. An export that
   * stops because its audio or its project went away reports nothing.
   */
  async function exclusive(task: (progress: TaskStatus) => Promise<void>): Promise<void> {
    if (editor.exportLock) return;
    const progress = editor.taskStatus();
    editor.exportLock = true;
    try {
      await task(progress);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        editor.setStatus('exportFailed', { message: errorMessage(error) }, true);
    } finally {
      progress.end();
      editor.exportLock = false;
    }
  }

  async function run(single: boolean): Promise<void> {
    await exclusive(async (progress) => {
      const slices = trackSlices(editor.track.trackId);
      if (slices.kind === 'no-source') {
        editor.setStatus('nothingToExportNoSource', true);
        return;
      }
      if (slices.kind === 'no-markers') {
        editor.setStatus('nothingToExportNoMarkers', true);
        return;
      }
      const { ticks, ranges, skipped, baseName } = slices;
      progress.show('exportingSlices', { count: single ? 1 : ticks.length });
      const unread = new Set<string>();
      if (single) {
        let index = ticks.findIndex((t) => t >= editor.cursorTick);
        if (index < 0) index = ticks.length - 1;
        const range = ranges.find((item) => item.index === index);
        if (!range) return;
        // The slice renders before the save dialog opens, so the dialog holds no audio.
        let file: OutputFile | null = null;
        for await (const rendered of render([{ ...slices, ranges: [range] }], unread))
          file = rendered;
        if (!file) editor.setStatus('nothingToExportNoSource', true);
        else if (await platform.saveFile('wav', file.name, file.bytes))
          editor.setStatus('exportedSingle', { file: file.name });
        return;
      }
      const count = await platform.exportFiles(render([slices], unread), `${baseName}.zip`);
      if (count === null) return;
      if (unread.size) editor.setStatus('nothingToExportNoSource', true);
      else
        editor.setStatus([
          { key: 'exportedSlicesTo', params: { count, directory: baseName } },
          ...(skipped ? [{ key: 'exportSkippedBeyond' as const, params: { count: skipped } }] : []),
        ]);
    });
  }

  /**
   * Exports export jobs into one archive or folder named after the project:
   * the audio of a track cut at a set of markers each. Each job uses its
   * track's base name and numbering; equal file names stop the export before writing.
   */
  async function exportTracks(plan: readonly ExportJob[]): Promise<void> {
    await exclusive(async (progress) => {
      const jobs = plan.map((job) => trackSlices(job.trackId, job));
      const ready = jobs.filter((job) => job.kind === 'ready');
      // The tracks without audio: the export cannot get their audio, or cannot read their file.
      const unread = new Set(
        jobs.filter((job) => job.kind === 'no-source').map((job) => job.trackId),
      );
      if (!ready.length) {
        editor.setStatus('nothingToExportNoMarkers', true);
        return;
      }
      const names = new Set<string>();
      for (const job of ready)
        for (const range of job.ranges) {
          const name = sliceFileName(job.baseName, range.index);
          if (names.has(name)) {
            editor.setStatus('exportNameConflict', { name }, true);
            return;
          }
          names.add(name);
        }
      progress.show('exportingSlices', { count: names.size });
      const directory = portableStem(editor.document.name, 'slices');
      const count = await platform.exportFiles(render(ready, unread), `${directory}.zip`);
      if (count === null) return;
      const skipped = ready.reduce((sum, job) => sum + job.skipped, 0);
      editor.setStatus([
        { key: 'exportedSlicesTo', params: { count, directory } },
        ...(skipped ? [{ key: 'exportSkippedBeyond' as const, params: { count: skipped } }] : []),
        ...(unread.size
          ? [{ key: 'exportTracksWithoutAudio' as const, params: { count: unread.size } }]
          : []),
      ]);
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
