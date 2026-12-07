import { effectScope, inject, provide, watch, type InjectionKey } from 'vue';
import { BAND_NAMES } from '../core/bands';
import { errorMessage } from '../core/messages';
import { gridStepTicks } from '../core/gridlines';
import type { AudioEngine } from '../audio/audio-jobs';
import type { EditorStore } from '../slicing/editor-store';
import type { WorkspaceAudio } from '../workspace/workspace';

/**
 * Band analysis and the detectors. Each works on the audio of one track, with the engine
 * that holds it. Audio that the track releases or replaces meanwhile makes the work stale:
 * its result is dropped, and its failure stays silent.
 */
export function createDetection(editor: EditorStore, audio: WorkspaceAudio) {
  /** Band analysis and both detectors report a failure the same way. */
  function reportFailure(error: unknown): void {
    editor.setStatus('detectionFailed', { message: errorMessage(error) }, true);
  }
  /** The band analyses that run now, by the engine of the audio. */
  const analyses = new Map<AudioEngine, Promise<void>>();
  /**
   * Analyzes the bands of a track's audio once: the current track by default. The track keeps
   * the result.
   */
  function ensureBands(trackId = editor.track.trackId): Promise<void> {
    const worker = audio.engine(trackId);
    if (!worker || editor.sessions.get(trackId)?.bandAnalysis) return Promise.resolve();
    const running = analyses.get(worker);
    if (running) return running;
    editor.setBandBusy(true, trackId);
    const progress = editor.taskStatus();
    progress.show('analyzingBands');
    const task = worker
      .bands()
      .then((analysis) => {
        if (audio.engine(trackId) === worker) editor.setBandAnalysis(analysis, trackId);
      })
      .catch((error: unknown) => {
        if (audio.engine(trackId) === worker) reportFailure(error);
      })
      .finally(() => {
        progress.end();
        analyses.delete(worker);
        if (audio.engine(trackId) === worker) editor.setBandBusy(false, trackId);
      });
    analyses.set(worker, task);
    return task;
  }
  async function detect(): Promise<void> {
    const trackId = editor.track.trackId,
      worker = audio.engine(trackId);
    if (!worker) {
      editor.setStatus('bandDetectNeedsSource', true);
      return;
    }
    // One detection at a time; a band analysis alone does not stop a detection.
    if (editor.bandBusy && !analyses.has(worker)) return;
    const settings = editor.bandDetection;
    const bands = BAND_NAMES.filter((name) => settings.bands[name]);
    if (!bands.length) {
      editor.setStatus('bandDetectSelectBand', true);
      return;
    }
    await ensureBands(trackId);
    // A detection adds markers only while its track stays current and holds the same audio.
    const current = () => editor.track.trackId === trackId && audio.engine(trackId) === worker;
    const base = editor.timeBase;
    if (!current() || !editor.bandAnalysis || !base) return;
    const revision = editor.docRevision;
    const range = editor.selectionRange;
    const cell = gridStepTicks(editor.grid),
      threshold = settings.thresholdDb;
    editor.setBandBusy(true, trackId);
    try {
      const ticks = await worker.detect({
        bands,
        thresholdDb: threshold,
        grid: cell,
        minGapTicks: cell * settings.minGapUnits,
        fromTick: range?.first ?? 0,
        toTick: range?.last ?? editor.timelineTicks,
        base,
        existing: new Set(editor.ticks),
        snap: settings.snap,
      });
      // An edit while detecting invalidates its captured time base and markers.
      if (!current() || editor.docRevision !== revision) return;
      const legal = ticks.filter(editor.legalTick);
      const count = editor.addTicks('bandDetect', legal);
      editor.setStatus(count ? 'bandDetectCuts' : 'bandDetectZero', {
        count,
        bands: bands.join('/'),
        threshold,
      });
    } catch (error) {
      if (audio.engine(trackId) === worker) reportFailure(error);
    } finally {
      if (audio.engine(trackId) === worker) editor.setBandBusy(false, trackId);
    }
  }
  async function edgeDetect(): Promise<void> {
    const trackId = editor.track.trackId,
      worker = audio.engine(trackId),
      base = editor.timeBase,
      revision = editor.docRevision;
    if (!worker || !base) {
      editor.setStatus('edgeDetectionNeedsSource', true);
      return;
    }
    if (editor.bandBusy) return;
    editor.setBandBusy(true, trackId);
    try {
      const ticks = await worker.edges(base);
      // A detection sets markers only while its track stays current and holds the same audio.
      const current = editor.track.trackId === trackId && audio.engine(trackId) === worker;
      if (!current || revision !== editor.docRevision) return;
      const legal = ticks.filter(editor.legalTick);
      editor.setTicks('edgeDetect', legal, []);
      editor.setStatus('edgeDetectionCandidates', { count: legal.length });
    } catch (error) {
      if (audio.engine(trackId) === worker) reportFailure(error);
    } finally {
      if (audio.engine(trackId) === worker) editor.setBandBusy(false, trackId);
    }
  }
  // The band lines need the analysis of the current track while they are visible. The request
  // lives as long as the app, so the lines also appear when no panel is open.
  const scope = effectScope(true);
  scope.run(() =>
    watch(
      () => [editor.bandsVisible, editor.source] as const,
      ([visible, source]) => {
        if (visible && source) void ensureBands();
      },
      { immediate: true },
    ),
  );
  return { ensureBands, detect, edgeDetect, dispose: () => scope.stop() };
}
export type Detection = ReturnType<typeof createDetection>;
export const detectionKey: InjectionKey<Detection> = Symbol('detection');
export function provideDetection(detection: Detection): void {
  provide(detectionKey, detection);
}
export function useDetection(): Detection {
  const detection = inject(detectionKey);
  if (!detection) throw new Error('Detection provider is missing');
  return detection;
}
