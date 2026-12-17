import type { SourceAudio } from '../core/audio/pcm';
import { computed, markRaw, shallowRef, triggerRef, watch } from 'vue';
import { defineStore } from 'pinia';
import { normalizeSelection } from '../core/markers';
import type { MarkerKeys } from '../project/marker-keys';
import { applyMarkerEdit } from '../project/marker-links';
import { ProjectEditor } from '../project/editor';
import { createEmptyProject, currentTrack } from '../project/codec';
import type {
  ProjectDocument,
  ProjectFile,
  ProjectTrack,
  OutputRecipe,
  SlicingSettings,
} from '../project/schema';
import { clampGainDb, FIELD_RANGES, inRange, type CueMode } from '../project/schema';
import { gridStepTicks } from '../core/gridlines';
import {
  MAX_TICKS,
  markerTickAllowed,
  resolveBreakpointTick,
  samplesPerTick,
  sampleToTick,
  EMPTY_TIMELINE_TICKS,
  MEASURE_TICKS,
  tickAfterAudioEnd,
  type TimeBase,
} from '../core/timebase';
import {
  MAX_ZOOM_PX_PER_FRAME,
  NO_AUDIO_FRAMES_PER_TICK,
  ZOOM_PIVOT_PX_PER_TICK,
  zoomAt as zoomView,
} from '../core/zoom';
import { ampToDb, dbToAmp } from '../core/volume';
import type { PeakCache } from '../core/peaks';
import type { BandAnalysis } from '../core/bands';
import type { FormatParams, HistoryKey, StatusKey } from '../core/messages';

/**
 * A track's decoded audio in the page. Its samples are in `buffer`, normalized to -1..1:
 * playback plays the buffer, and the waveform reads it. The audio Worker keeps its own copy
 * for slices and analysis.
 */
export interface AudioSource extends Omit<SourceAudio, 'data'> {
  name: string;
  reference: string | null;
  buffer: AudioBuffer;
  /** The media file of the document that the audio was read for, as `mediaKey()` gives it. */
  mediaKey: string | null;
}
export type EditorPhase =
  | { kind: 'empty' }
  | { kind: 'loading'; name: string }
  | { kind: 'ready' }
  | { kind: 'error'; message: string };
/** The runtime state of one track's audio. It is not part of the project document. */
export interface TrackSession {
  source: AudioSource | null;
  peaks: PeakCache | null;
  phase: EditorPhase;
  /** Host binding of the last opened audio, independent of the decoded source's lifetime. */
  lastFile: { reference: string; name: string } | null;
  bandAnalysis: BandAnalysis | null;
  /** A band analysis or a detection works on the audio. */
  bandBusy: boolean;
}
const EMPTY_SESSION: Readonly<TrackSession> = Object.freeze<TrackSession>({
  source: null,
  peaks: null,
  phase: { kind: 'empty' },
  lastFile: null,
  bandAnalysis: null,
  bandBusy: false,
});
export interface StatusSegment {
  key: StatusKey;
  params?: FormatParams;
}
/** One text of the status bar: a message or the status of a task. A higher `order` is newer. */
interface StatusEntry {
  segments: StatusSegment[];
  error: boolean;
  order: number;
}
/** The status of a task that takes time, such as an export. */
export interface TaskStatus {
  /** Shows the status of the task in place of its earlier status, as the newest status. */
  show(key: StatusKey, params?: FormatParams): void;
  /** Removes the status of the task. */
  end(): void;
}
export interface DocumentOptions {
  bpm: number;
  shift: number;
  fadeoutMs: number;
  noisegateDb: number;
}

/** The view settings of a new editor and of `reset()`. */
const VIEW_DEFAULTS: Readonly<{
  grid: number;
  snap: boolean;
  pxPerTick: number;
  followPlayhead: boolean;
}> = Object.freeze({ grid: 8, snap: true, pxPerTick: 6, followPlayhead: true });
export const useEditorStore = defineStore('editor', () => {
  const project = shallowRef(markRaw(new ProjectEditor(createEmptyProject())));
  const document = computed(() => project.value.document);
  const docRevision = computed(() => project.value.revision);
  // Unlike docRevision, this changes only when the whole document is replaced,
  // including reopening the same project ID. Feature sessions use it for cleanup.
  const documentGeneration = shallowRef(0);
  const isDirty = computed(() => project.value.isDirty);
  // Read-only projections for consumers of the existing slicing time base.
  // Markers, processing and output settings belong to the track being edited.
  /** The track that the editor, panels and commands work on. */
  const currentTrackId = shallowRef<string | null>(null);
  const track = computed(() => currentTrack(document.value, currentTrackId.value));
  const sessions = shallowRef<ReadonlyMap<string, Readonly<TrackSession>>>(new Map());
  const session = computed(() => sessions.value.get(track.value.trackId) ?? EMPTY_SESSION);
  /** Updates one track's session; the current track by default. */
  function updateSession(patch: Partial<TrackSession>, trackId = track.value.trackId): void {
    const next = new Map(sessions.value);
    next.set(trackId, Object.freeze({ ...(next.get(trackId) ?? EMPTY_SESSION), ...patch }));
    sessions.value = next;
  }
  const source = computed(() => session.value.source);
  const peaks = computed(() => session.value.peaks);
  const phase = computed(() => session.value.phase);
  const lastFile = computed(() => session.value.lastFile);
  const bandAnalysis = computed(() => session.value.bandAnalysis);
  const bandBusy = computed(() => session.value.bandBusy);
  const doc = computed(() =>
    Object.freeze({
      bpm: document.value.timing.bpm,
      shift: document.value.timing.shiftTicks,
      fadeoutMs: track.value.slicing.fadeoutMs,
      noisegateDb: track.value.slicing.noisegateDb,
    }),
  );
  const previewTicks = shallowRef<readonly number[] | null>(null);
  /** The document's tick-to-sample time base for audio at `sampleRate`. */
  function timeBaseAt(sampleRate: number): Readonly<TimeBase> {
    const { bpm, shiftTicks } = document.value.timing;
    return Object.freeze({ bpm, shift: shiftTicks, sampleRate });
  }
  /** A track's tick-to-sample time base; `null` until its audio is loaded. */
  function timeBaseOf(trackId: string): Readonly<TimeBase> | null {
    const audio = sessions.value.get(trackId)?.source;
    return audio ? timeBaseAt(audio.sampleRate) : null;
  }
  /** The current track's time base. */
  const timeBase = computed(() => timeBaseOf(track.value.trackId));
  /**
   * The audio of a track on the timeline: its loaded audio, or else the length that the
   * document records for its file, as for a track that is off. `null` without audio.
   */
  function audioExtentOf(trackId: string): { base: Readonly<TimeBase>; length: number } | null {
    const audio = sessions.value.get(trackId)?.source;
    if (audio) return { base: timeBaseAt(audio.sampleRate), length: audio.length };
    const media = document.value.tracks.find((item) => item.trackId === trackId)?.media;
    return media?.sampleRateHz && media.framesPerChannel !== null
      ? { base: timeBaseAt(media.sampleRateHz), length: media.framesPerChannel }
      : null;
  }
  /**
   * The track whose audio drives the playhead: the current track while it has audio, or else
   * the first track with audio, so that playback goes on while the current track is off.
   * `playheadSample` counts the frames of its audio.
   */
  const playheadTrackId = computed(() => {
    const id = track.value.trackId;
    if (sessions.value.get(id)?.source) return id;
    return (
      document.value.tracks.find((item) => sessions.value.get(item.trackId)?.source)?.trackId ?? id
    );
  });
  const playheadSource = computed(() => sessions.value.get(playheadTrackId.value)?.source ?? null);
  const playheadTimeBase = computed(() => timeBaseOf(playheadTrackId.value));
  let cancelActiveDraft: (() => void) | null = null;
  // The status bar shows the newest of the last message and the statuses of the running tasks.
  // A message tells the result of an action and stays. A task status stays only while its task
  // runs; then the newest status before it shows again.
  let statusOrder = 0;
  const lastMessage = shallowRef<StatusEntry>({
    segments: [{ key: 'statusEmpty' }],
    error: false,
    order: 0,
  });
  /** The statuses of the running tasks, oldest first. */
  const taskStatuses = shallowRef<readonly StatusEntry[]>([]);
  const shownStatus = computed(() => {
    const task = taskStatuses.value.at(-1);
    return task && task.order > lastMessage.value.order ? task : lastMessage.value;
  });
  const status = computed(() => ({ segments: shownStatus.value.segments }));
  const isError = computed(() => shownStatus.value.error);
  const grid = shallowRef(VIEW_DEFAULTS.grid),
    snap = shallowRef(VIEW_DEFAULTS.snap),
    cursorTick = shallowRef(0);
  const selectedTicks = shallowRef<number[]>([]);
  const selectionStartTick = shallowRef<number | null>(null),
    selectionEndTick = shallowRef<number | null>(null);
  /** The selection as an ordered range of ticks; `null` when no range is selected. */
  const selectionRange = computed(() => {
    const start = selectionStartTick.value,
      end = selectionEndTick.value;
    return start === null || end === null
      ? null
      : { first: Math.min(start, end), last: Math.max(start, end) };
  });
  const pxPerTick = shallowRef(VIEW_DEFAULTS.pxPerTick),
    scrollTick = shallowRef(0);
  const playing = shallowRef(false),
    playheadSample = shallowRef(0);
  const playingStatus = taskStatus();
  // Project global/track playback state is the single truth; these writable
  // projections keep the UI and command entry points stable. One user intent is
  // one transaction, so playback properties participate in undo and dirty.
  const applyGlobal = (step: HistoryKey, edit: (draft: ProjectFile) => void): void =>
    void transact(step, edit);
  /**
   * Linear gain of each track. Mute wins over solo; when any unmuted track is
   * soloed, only unmuted solo tracks are audible.
   */
  const trackAmps = computed<ReadonlyMap<string, number>>(() => {
    const tracks = document.value.tracks;
    const soloing = tracks.some((item) => item.solo && !item.muted);
    const preview = trackGainPreview.value;
    return new Map(
      tracks.map((item) => {
        const gain = preview?.trackId === item.trackId ? preview.db : item.gainDb;
        return [
          item.trackId,
          item.muted || (soloing && !item.solo) ? 0 : dbToAmp(clampGainDb(gain)),
        ];
      }),
    );
  });
  /** A track gain while its slider is dragged; monitoring follows it without an undo entry. */
  const trackGainPreview = shallowRef<{ trackId: string; db: number } | null>(null);
  function setTrackGainPreview(value: { trackId: string; db: number } | null): void {
    trackGainPreview.value = value && Number.isFinite(value.db) ? value : null;
  }
  /** Mute, solo and gain of a track, as one undoable edit. */
  function setTrackMix(
    trackId: string,
    value: Partial<Pick<ProjectTrack, 'muted' | 'solo' | 'gainDb'>>,
  ): void {
    // The controls change one field at a time; that field names the undo step.
    const step =
      value.muted !== undefined
        ? 'muteTrack'
        : value.solo !== undefined
          ? 'soloTrack'
          : 'trackGain';
    editTrack(
      step,
      (draft) => {
        if (value.muted !== undefined) draft.muted = value.muted;
        if (value.solo !== undefined) draft.solo = value.solo;
        if (value.gainDb !== undefined && Number.isFinite(value.gainDb))
          draft.gainDb = clampGainDb(value.gainDb);
      },
      trackId,
    );
  }
  /**
   * Switches a track on or off in one undoable edit. The workspace then releases the audio
   * of a track that is off, and reads the file of a track that is on.
   */
  function setTrackEnabled(trackId: string, enabled: boolean): void {
    editTrack(
      enabled ? 'trackOn' : 'trackOff',
      (draft) => {
        draft.enabled = enabled;
      },
      trackId,
    );
  }
  /** Collapses or expands a track row, as one undoable edit like the other track toggles. */
  function setTrackCollapsed(trackId: string, collapsed: boolean): void {
    editTrack(
      'collapseTrack',
      (draft) => {
        draft.collapsed = collapsed;
      },
      trackId,
    );
  }
  /**
   * The fader of a global level. The fader value is an amplitude in 0..1, and the document
   * keeps the level in dB. While the fader moves, its preview changes monitoring at once,
   * without an undo entry. The preview has the level that a commit of the same value sets.
   */
  function globalFader(field: 'masterGainDb' | 'cueGainDb', step: HistoryKey) {
    const levelDb = (value: number) => clampGainDb(ampToDb(Math.max(0, Math.min(1, value))));
    const previewDb = shallowRef<number | null>(null);
    function setPreview(value: number | null): void {
      if (value === null || Number.isFinite(value))
        previewDb.value = value === null ? null : levelDb(value);
    }
    /** The committed level as an amplitude. */
    const level = computed({
      get: () => dbToAmp(document.value.global[field]),
      set: (value: number) => {
        if (!Number.isFinite(value)) return;
        applyGlobal(step, (draft) => {
          draft.global[field] = levelDb(value);
        });
      },
    });
    /** The gain that monitoring uses: the preview while the fader moves, else the level. */
    const amp = computed(() => dbToAmp(previewDb.value ?? document.value.global[field]));
    return { previewDb, setPreview, level, amp };
  }
  /** The master bus; track gains apply before it. */
  const master = globalFader('masterGainDb', 'volume');
  const cue = globalFader('cueGainDb', 'cueVolume');
  const playbackRate = computed({
    get: () => document.value.global.playbackRate,
    set: (value) => {
      if (!inRange(value, FIELD_RANGES.playbackRate)) return;
      applyGlobal('speed', (draft) => {
        draft.global.playbackRate = value;
      });
    },
  });
  const cueMode = computed<CueMode>({
    get: () => document.value.global.cueMode,
    set: (value) =>
      applyGlobal('cueSound', (draft) => {
        draft.global.cueMode = value;
      }),
  });
  const followPlayhead = shallowRef(VIEW_DEFAULTS.followPlayhead);
  const rmsVisible = computed({
    get: () => document.value.global.views.rms,
    set: (value) =>
      applyGlobal('showRms', (draft) => {
        draft.global.views.rms = value;
      }),
  });
  const bandsVisible = computed({
    get: () => document.value.global.views.bands,
    set: (value) =>
      applyGlobal('showBands', (draft) => {
        draft.global.views.bands = value;
      }),
  });
  const fadeoutEnabled = computed(() => track.value.slicing.fadeoutEnabled);
  const noisegateEnabled = computed(() => track.value.slicing.noisegateEnabled);
  /**
   * Slice rendering settings of a track. A fade-out that is off renders as 0 ms, and a noise
   * gate that is off as 0 dB.
   */
  function sliceProcessingOf(trackId: string) {
    const { slicing } = currentTrack(document.value, trackId);
    return Object.freeze({
      fadeoutMs: slicing.fadeoutEnabled ? slicing.fadeoutMs : 0,
      noisegateDb: slicing.noisegateEnabled ? slicing.noisegateDb : 0,
    });
  }
  /** Slice rendering settings of the current track, for preview and export. */
  const sliceProcessing = computed(() => sliceProcessingOf(track.value.trackId));
  const baseName = computed(() => track.value.output.baseName);
  const clipStartNumber = computed(() => track.value.output.clipStartNumber);
  const useFfNumbering = computed(() => track.value.output.useFfNumbering);
  /** An export runs. Only the exporter sets and clears it. */
  const exportLock = shallowRef(false);
  // Detection settings belong to the track and are saved with the project.
  const bandDetection = computed(() => track.value.slicing.bandDetection);
  const ticks = computed(() => track.value.slicing.markers);
  const markerKeys = computed(() => track.value.slicing.markerKeys ?? []);
  /** Ticks of the current track's linked markers. */
  const linkedTicks = computed<ReadonlySet<number>>(() => new Set(track.value.slicing.links ?? []));
  /** Marker edits follow links to other tracks, and new markers go to every track. */
  const sharedMarkers = computed({
    get: () => document.value.global.sharedMarkers,
    set: (value: boolean) =>
      applyGlobal('sharedMarkers', (draft) => {
        draft.global.sharedMarkers = value;
      }),
  });
  const canUndo = computed(() => project.value.canUndo);
  const canRedo = computed(() => project.value.canRedo);
  /** The names of the edits that undo reverts, the most recent first. */
  const undoSteps = computed(() => project.value.undoSteps);
  /** The names of the edits that redo applies again, the next one first. */
  const redoSteps = computed(() => project.value.redoSteps);
  function publish(): void {
    triggerRef(project);
    selectedTicks.value = selectedTicks.value.filter((t) => ticks.value.includes(t));
  }
  function cancelDraft(): void {
    master.previewDb.value = null;
    cue.previewDb.value = null;
    trackGainPreview.value = null;
    cancelActiveDraft?.();
    previewTicks.value = null;
  }
  function registerDraftCancellation(cancel: () => void): () => void {
    cancelDraft();
    cancelActiveDraft = cancel;
    return () => {
      if (cancelActiveDraft === cancel) {
        cancelDraft();
        cancelActiveDraft = null;
      }
    };
  }
  function setPreviewTicks(value: readonly number[] | null): void {
    previewTicks.value = value === null ? null : Object.freeze([...value]);
  }
  /** One undoable edit of the document; `step` names it in the undo history. */
  function transact<T>(step: HistoryKey, edit: (draft: ProjectFile) => T) {
    cancelDraft();
    const result = project.value.transact(step, edit);
    if (result.changed) publish();
    return result;
  }
  /** One undoable edit of a track; the current track by default. */
  function editTrack<T>(
    step: HistoryKey,
    edit: (draft: ProjectTrack) => T,
    trackId = track.value.trackId,
  ) {
    return transact(step, (draft) => edit(currentTrack(draft, trackId)));
  }
  /** The track whose name field is open for editing. */
  const renamingTrackId = shallowRef<string | null>(null);
  /** Renames a track in one undoable edit; a blank name is ignored. */
  function renameTrack(trackId: string, name: string): void {
    const value = name.trim();
    if (value) editTrack('renameTrack', (draft) => void (draft.name = value), trackId);
  }
  /** Moves a track to `index` of the track list in one undoable edit. */
  function placeTrack(trackId: string, index: number): void {
    transact('moveTrack', (draft) => {
      const from = draft.tracks.findIndex((item) => item.trackId === trackId);
      if (from < 0 || index < 0 || index >= draft.tracks.length) return;
      const [moved] = draft.tracks.splice(from, 1);
      draft.tracks.splice(index, 0, moved);
    });
  }
  /** Makes another track current. Selection and drafts belong to the previous track. */
  function selectTrack(trackId: string): void {
    if (trackId === track.value.trackId) return;
    if (!document.value.tracks.some((item) => item.trackId === trackId)) return;
    cancelDraft();
    currentTrackId.value = trackId;
    selectedTicks.value = [];
    setSelection(null, null);
  }
  function replaceDocument(value: ProjectDocument, options: { saved?: boolean } = {}): void {
    cancelDraft();
    project.value.replace(value, options);
    if (!value.tracks.some((item) => item.trackId === currentTrackId.value))
      currentTrackId.value = value.tracks[0]?.trackId ?? null;
    // Sessions of tracks that the new document does not have are released.
    const kept = new Set(value.tracks.map((item) => item.trackId));
    sessions.value = new Map([...sessions.value].filter(([id]) => kept.has(id)));
    selectedTicks.value = [];
    setSelection(null, null);
    publish();
    documentGeneration.value++;
  }
  function markSaved(revision: number): boolean {
    const saved = project.value.markSaved(revision);
    if (saved) triggerRef(project);
    return saved;
  }
  /** Reverts the last `steps` edits. */
  function undo(steps = 1): boolean {
    cancelDraft();
    const changed = project.value.undo(steps);
    if (changed) publish();
    return changed;
  }
  /** Applies the next `steps` reverted edits again. */
  function redo(steps = 1): boolean {
    cancelDraft();
    const changed = project.value.redo(steps);
    if (changed) publish();
    return changed;
  }
  function setLastFile(
    value: { reference: string; name: string } | null,
    trackId = track.value.trackId,
  ): void {
    updateSession({ lastFile: value }, trackId);
  }
  /**
   * Replaces the current track's markers in one undoable edit. `keys` are the key attributes,
   * with the entries of previous markers at their ticks before the edit. `target` tells where
   * the edit moved each previous marker, so its key attributes and the linked markers on
   * other tracks follow it.
   */
  function setTicks(
    step: HistoryKey,
    value: readonly number[],
    keys: MarkerKeys = markerKeys.value,
    target: (tick: number) => number = (tick) => tick,
  ): boolean {
    return transact(step, (draft) =>
      applyMarkerEdit(
        draft.tracks,
        currentTrack(draft, currentTrackId.value).trackId,
        { markers: value, keys, target },
        draft.global.sharedMarkers,
        markerAllowed,
      ),
    ).changed;
  }
  function addTicks(step: HistoryKey, value: readonly number[]): number {
    const additions = normalizeSelection(value).filter((t) => !ticks.value.includes(t));
    setTicks(step, [...ticks.value, ...additions]);
    return additions.length;
  }
  function setOutputOptions(value: Partial<OutputRecipe>): void {
    // The controls change one field at a time; that field names the undo step.
    const step =
      value.baseName !== undefined
        ? 'baseName'
        : value.clipStartNumber !== undefined
          ? 'startNumber'
          : 'ffNumbering';
    editTrack(step, (draft) => {
      Object.assign(draft.output, value);
    });
  }
  function setBandDetection(value: Partial<SlicingSettings['bandDetection']>): void {
    editTrack('bandSettings', (draft) => {
      Object.assign(draft.slicing.bandDetection, value);
    });
  }
  function setFadeoutEnabled(value: boolean): void {
    editTrack('fade', (draft) => {
      draft.slicing.fadeoutEnabled = value;
    });
  }
  function setNoisegateEnabled(value: boolean): void {
    editTrack('noiseGate', (draft) => {
      draft.slicing.noisegateEnabled = value;
    });
  }
  function setStatus(
    message: StatusKey | StatusSegment | StatusSegment[],
    paramsOrError?: FormatParams | boolean,
    error = false,
  ): void {
    const params = typeof paramsOrError === 'object' ? paramsOrError : undefined;
    lastMessage.value = {
      segments: Array.isArray(message)
        ? message
        : typeof message === 'string'
          ? [{ key: message, params }]
          : [message],
      error: typeof paramsOrError === 'boolean' ? paramsOrError : error,
      order: ++statusOrder,
    };
  }
  /**
   * The status of a task that takes time. The task shows it while it runs, and ends it when it
   * is done, fails or is cancelled.
   */
  function taskStatus(): TaskStatus {
    let entry: StatusEntry | null = null;
    const others = () => taskStatuses.value.filter((item) => item !== entry);
    return {
      show(key, params) {
        const rest = others();
        entry = { segments: [{ key, params }], error: false, order: ++statusOrder };
        taskStatuses.value = [...rest, entry];
      },
      end() {
        if (!entry) return;
        taskStatuses.value = others();
        entry = null;
      },
    };
  }
  function tickBeyondEnd(tick: number): boolean {
    const extent = audioExtentOf(track.value.trackId);
    return extent !== null && tickAfterAudioEnd(tick, extent);
  }
  /** Whether a track can hold a marker at a tick: within the timeline and, with audio, its audio. */
  function markerAllowed(trackId: string, tick: number): boolean {
    return markerTickAllowed(tick, audioExtentOf(trackId));
  }
  function legalTick(tick: number): boolean {
    return markerAllowed(track.value.trackId, tick);
  }
  /** The cursor stays on the timeline, so held keys and sticks stop at its end. */
  function setCursorTick(tick: number): void {
    if (Number.isFinite(tick))
      cursorTick.value = Math.max(0, Math.min(timelineTicks.value, Math.round(tick)));
  }
  /**
   * Moves the cursor from a key, a controller or a seek, and keeps it in the
   * middle of the view. Pointer clicks use `setCursorTick` and do not scroll.
   */
  function moveCursorTo(tick: number): void {
    setCursorTick(tick);
    if (viewportWidth.value > 0)
      glideScrollTo(cursorTick.value - viewportWidth.value / pxPerTick.value / 2);
  }
  function setSelectedTicks(value: readonly number[]): void {
    selectedTicks.value = normalizeSelection(value).filter((t) => ticks.value.includes(t));
  }
  function setSelection(start: number | null, end: number | null): void {
    selectionStartTick.value = start;
    selectionEndTick.value = end;
  }
  /** Scrolls within the timeline: the view never starts after its last viewport width. */
  function setScrollTick(value: number): void {
    stopGlide();
    if (Number.isFinite(value)) scrollTick.value = scrollLimit(value);
  }
  /** When the playhead is outside the view, scrolls so the playhead shows near the left edge. */
  function showPlayhead(): void {
    const base = playheadTimeBase.value;
    if (!base || viewportWidth.value <= 0) return;
    const tick = sampleToTick(playheadSample.value, base);
    const span = viewportWidth.value / pxPerTick.value;
    if (tick < scrollTick.value || tick > scrollTick.value + span * 0.95)
      setScrollTick(tick - span * 0.1);
  }
  function scrollLimit(value: number): number {
    const span = viewportWidth.value > 0 ? viewportWidth.value / pxPerTick.value : 0;
    return Math.max(0, Math.min(value, timelineTicks.value - span));
  }
  /** A glide approaches its target by 63 % in this time, so it slows down as it arrives. */
  const GLIDE_MS = 70;
  let glideFrame = 0,
    glideTarget = 0;
  function stopGlide(): void {
    if (glideFrame) cancelAnimationFrame(glideFrame);
    glideFrame = 0;
  }
  /**
   * Scrolls smoothly toward a scroll position. A later target redirects the
   * glide; any direct scroll stops it. Without animation frames, or when the
   * user prefers reduced motion, the view jumps.
   */
  function glideScrollTo(value: number): void {
    if (!Number.isFinite(value)) return;
    glideTarget = scrollLimit(value);
    const reduced =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (typeof requestAnimationFrame !== 'function' || reduced) {
      setScrollTick(glideTarget);
      return;
    }
    if (glideFrame) return;
    let last = performance.now();
    const step = (now: number): void => {
      const share = 1 - Math.exp(-Math.max(0, now - last) / GLIDE_MS);
      last = now;
      const next = scrollTick.value + (glideTarget - scrollTick.value) * share;
      // Within half a pixel, the glide lands on its target.
      const done = Math.abs(glideTarget - next) * pxPerTick.value < 0.5;
      scrollTick.value = done ? glideTarget : next;
      glideFrame = done ? 0 : requestAnimationFrame(step);
    };
    glideFrame = requestAnimationFrame(step);
  }
  /** Glides the view by a distance in ticks. Repeated steps add up while a glide runs. */
  function glideScrollBy(ticks: number): void {
    glideScrollTo((glideFrame ? glideTarget : scrollTick.value) + ticks);
  }
  /** Shows the whole timeline. */
  function zoomToFit(): void {
    pxPerTick.value = fitScale.value;
    scrollTick.value = 0;
  }
  function snapTick(tick: number): number {
    return resolveBreakpointTick(tick, snap.value, gridStepTicks(grid.value), false);
  }
  /**
   * The timeline length in ticks: to the end of the longest track's audio, also of a track
   * that is off, or the last marker of any track, plus one measure. Without audio it is at
   * least `EMPTY_TIMELINE_TICKS` long. Scrolling, zooming out and the cursor
   * stop there. `loading` gives the audio length of a track that is still
   * loading, for the length the timeline will have.
   */
  function timelineLength(loading?: { trackId: string; ticks: number }): number {
    let end = 0,
      audible = false;
    for (const item of document.value.tracks) {
      const extent = audioExtentOf(item.trackId);
      if (loading?.trackId === item.trackId) {
        audible = true;
        end = Math.max(end, Math.ceil(loading.ticks));
      } else if (extent) {
        audible = true;
        end = Math.max(end, Math.ceil(sampleToTick(extent.length, extent.base)));
      }
      end = Math.max(end, item.slicing.markers.at(-1) ?? 0);
    }
    // A new track is not in the document while it loads.
    if (loading && !document.value.tracks.some((item) => item.trackId === loading.trackId)) {
      audible = true;
      end = Math.max(end, Math.ceil(loading.ticks));
    }
    const length = Math.min(MAX_TICKS, end + MEASURE_TICKS);
    return audible ? length : Math.max(EMPTY_TIMELINE_TICKS, length);
  }
  const timelineTicks = computed(() => timelineLength());
  // When the timeline gets shorter, the cursor stops at its new end.
  watch(timelineTicks, () => setCursorTick(cursorTick.value), { flush: 'sync' });
  /** The visible width of the timeline in CSS pixels; the timeline view reports it. */
  const viewportWidth = shallowRef(0);
  /**
   * The zoom that shows the whole timeline in the viewport, in CSS pixels per tick. Before
   * the timeline view reports its width, fitting uses 0.02.
   */
  const fitScale = computed(() =>
    viewportWidth.value > 0 ? viewportWidth.value / timelineTicks.value : 0.02,
  );
  function zoomAt(anchor: number, factor: number): void {
    const frames = timeBase.value ? samplesPerTick(timeBase.value) : NO_AUDIO_FRAMES_PER_TICK;
    const next = zoomView({ scale: pxPerTick.value, scroll: scrollTick.value }, anchor, factor, {
      min: Math.min(fitScale.value, ZOOM_PIVOT_PX_PER_TICK),
      max: Math.max(ZOOM_PIVOT_PX_PER_TICK, MAX_ZOOM_PX_PER_FRAME * frames),
    });
    pxPerTick.value = next.scale;
    setScrollTick(next.scroll);
  }
  function setPlaybackRate(value: number): void {
    playbackRate.value = value;
  }
  function setVolume(value: number): void {
    master.level.value = value;
  }
  function setCueVolume(value: number): void {
    cue.level.value = value;
  }
  /** Playback shows its status while it runs. */
  function setPlaying(value: boolean): void {
    if (value && !playing.value) playingStatus.show('playing');
    if (!value) playingStatus.end();
    playing.value = value;
  }
  function setPlayheadSample(value: number): void {
    if (Number.isFinite(value))
      playheadSample.value = Math.max(0, Math.min(playheadSource.value?.length ?? 0, value));
  }
  /**
   * Gives a track new audio, or none. Playback follows: new audio of the playhead track
   * stops it and starts the playhead at the beginning.
   */
  function setSource(
    value: AudioSource | null,
    cache: PeakCache | null = null,
    trackId = track.value.trackId,
  ): void {
    cancelDraft();
    const lead = playheadTrackId.value === trackId;
    updateSession(
      {
        source: value ? markRaw(value) : null,
        peaks: cache ? markRaw(cache) : null,
        bandAnalysis: null,
        bandBusy: false,
      },
      trackId,
    );
    if (lead && playheadTrackId.value === trackId) {
      setPlaying(false);
      playheadSample.value = 0;
    }
  }
  /**
   * Releases the decoded audio of a track, as for a track that is off. The track keeps the
   * binding of its file, so it can read the file again.
   */
  function releaseAudio(trackId: string): void {
    updateSession(
      { source: null, peaks: null, bandAnalysis: null, bandBusy: false, phase: { kind: 'empty' } },
      trackId,
    );
  }
  function setPhase(value: EditorPhase, trackId = track.value.trackId): void {
    updateSession({ phase: value }, trackId);
  }
  /** Stores the band analysis of a track's audio: the current track by default. */
  function setBandAnalysis(value: BandAnalysis | null, trackId = track.value.trackId): void {
    updateSession({ bandAnalysis: value ? markRaw(value) : null }, trackId);
  }
  function setBandBusy(value: boolean, trackId: string): void {
    updateSession({ bandBusy: value }, trackId);
  }
  function setDocumentOptions(values: Partial<DocumentOptions>): void {
    // The controls change one field at a time; that field names the undo step.
    const step =
      values.bpm !== undefined
        ? 'bpm'
        : values.shift !== undefined
          ? 'shift'
          : values.fadeoutMs !== undefined
            ? 'fade'
            : 'noiseGate';
    transact(step, (draft) => {
      // Out-of-range values are ignored; the inputs already clamp what users type.
      const { bpm, shift, fadeoutMs, noisegateDb } = values;
      if (bpm !== undefined && inRange(bpm, FIELD_RANGES.bpm)) draft.timing.bpm = bpm;
      if (shift !== undefined && inRange(shift, FIELD_RANGES.shiftTicks))
        draft.timing.shiftTicks = shift;
      if (
        fadeoutMs !== undefined &&
        Number.isInteger(fadeoutMs) &&
        inRange(fadeoutMs, FIELD_RANGES.fadeoutMs)
      )
        currentTrack(draft, currentTrackId.value).slicing.fadeoutMs = fadeoutMs;
      if (noisegateDb !== undefined && inRange(noisegateDb, FIELD_RANGES.noisegateDb))
        currentTrack(draft, currentTrackId.value).slicing.noisegateDb = noisegateDb;
    });
  }
  function reset(): void {
    sessions.value = new Map();
    replaceDocument(createEmptyProject());
    setSource(null);
    setStatus('statusEmpty');
    grid.value = VIEW_DEFAULTS.grid;
    snap.value = VIEW_DEFAULTS.snap;
    cursorTick.value = 0;
    setSelection(null, null);
    pxPerTick.value = VIEW_DEFAULTS.pxPerTick;
    stopGlide();
    scrollTick.value = 0;
    followPlayhead.value = VIEW_DEFAULTS.followPlayhead;
  }
  return {
    document,
    doc,
    track,
    currentTrackId,
    sessions,
    timeBase,
    timeBaseAt,
    timeBaseOf,
    audioExtentOf,
    playheadTrackId,
    playheadSource,
    playheadTimeBase,
    timelineTicks,
    timelineLength,
    viewportWidth,
    zoomToFit,
    docRevision,
    documentGeneration,
    isDirty,
    lastFile,
    markSaved,
    previewTicks,
    source,
    peaks,
    phase,
    status,
    isError,
    grid,
    snap,
    cursorTick,
    selectedTicks,
    selectionStartTick,
    selectionEndTick,
    selectionRange,
    pxPerTick,
    scrollTick,
    playing,
    playheadSample,
    masterAmp: master.amp,
    trackAmps,
    setTrackMix,
    setTrackCollapsed,
    setTrackEnabled,
    setTrackGainPreview,
    cueAmp: cue.amp,
    setVolumePreview: master.setPreview,
    setCueVolumePreview: cue.setPreview,
    volume: master.level,
    cueVolume: cue.level,
    playbackRate,
    followPlayhead,
    cueMode,
    fadeoutEnabled,
    noisegateEnabled,
    sliceProcessing,
    sliceProcessingOf,
    baseName,
    clipStartNumber,
    useFfNumbering,
    exportLock,
    bandsVisible,
    rmsVisible,
    bandAnalysis,
    bandDetection,
    bandBusy,
    ticks,
    markerKeys,
    linkedTicks,
    sharedMarkers,
    markerAllowed,
    canUndo,
    canRedo,
    undoSteps,
    redoSteps,
    transact,
    editTrack,
    selectTrack,
    renameTrack,
    placeTrack,
    renamingTrackId,
    replaceDocument,
    undo,
    redo,
    setLastFile,
    setTicks,
    addTicks,
    setOutputOptions,
    setFadeoutEnabled,
    setNoisegateEnabled,
    setBandDetection,
    cancelDraft,
    registerDraftCancellation,
    setPreviewTicks,
    setStatus,
    taskStatus,
    tickBeyondEnd,
    legalTick,
    setCursorTick,
    moveCursorTo,
    setSelectedTicks,
    setSelection,
    setScrollTick,
    showPlayhead,
    glideScrollBy,
    snapTick,
    zoomAt,
    setPlaybackRate,
    setVolume,
    setCueVolume,
    setPlaying,
    setPlayheadSample,
    setSource,
    releaseAudio,
    setPhase,
    setBandAnalysis,
    setBandBusy,
    setDocumentOptions,
    reset,
  };
});
export type EditorStore = ReturnType<typeof useEditorStore>;
