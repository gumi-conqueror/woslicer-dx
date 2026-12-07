import { effectScope, inject, provide, readonly, shallowRef, watch, type InjectionKey } from 'vue';
import { errorMessage, type StatusKey } from '../core/messages';
import { audioFileFormat } from '../core/audio-formats';
import {
  createEmptyTrack,
  currentTrack,
  decodeProject,
  encodeProject,
  parseProject,
  projectFromWos,
} from '../project/codec';
import {
  FIELD_RANGES,
  inRange,
  isProjectFileName,
  PROJECT_MAX_TRACKS,
  type ProjectDocument,
} from '../project/schema';
import {
  digestBytes,
  identifyAudio,
  mediaKey,
  projectFileName,
  projectWithAudio,
  matchesProjectAudio,
  relinkMedia,
  setTrackAudio,
} from './project-media';
import { readWos } from '@gumi-conqueror/wos-file';
import { linkMarkersTo } from '../project/marker-links';
import { markerTickAllowed } from '../core/timebase';
import type { ChosenFile, FileDigest, Platform, OpenedFile } from '../platform/contracts';
import type { EditorStore } from '../slicing/editor-store';
import { createAudioEngine, playbackBuffer } from '../audio/audio-client';
import type { AudioEngine, AudioInput } from '../audio/audio-jobs';
import type { DecodeProgress } from '../audio/decode';
import { createSessionPersistence } from './persistence';
import { readEditorSession, restoreEditorSession } from './session';

export interface RelinkDifference {
  current: string;
  selected: string;
}
export interface WorkspaceOptions {
  platform: Platform;
  editor: EditorStore;
  createEngine?: () => AudioEngine;
  confirmDiscardRecovery?: () => Promise<boolean>;
  confirmRelinkDifference?: (difference: RelinkDifference) => Promise<boolean>;
}
export interface LoadingActivity {
  stage: 'restoring' | 'opening' | 'reading' | 'decoding';
  name?: string;
  mediaId?: string;
  /** The track that receives the audio; absent before a target is known. */
  trackId?: string;
  /** The audio becomes a new track; the track list shows a placeholder row for it. */
  newTrack?: boolean;
  /** While decoding: the declared audio length and the frames decoded so far. */
  audio?: DecodeProgress;
}
/**
 * The decoded audio of the tracks, for the features that process it. Each audio has its own
 * engine. When a track releases or replaces its audio, the workspace disposes the engine, and
 * the engine rejects its pending and later requests with an AbortError. Work on a track's audio
 * is current while `engine(trackId)` gives the same engine.
 */
export interface WorkspaceAudio {
  /** The engine that holds a track's decoded audio; null while the track has none. */
  engine(trackId: string): AudioEngine | null;
  currentEngine(): AudioEngine | null;
  /** The workspace can read the file of a track without a dialog, also while the track is off. */
  readable(trackId: string): boolean;
  /**
   * Decodes the file of a track into a new engine, for work on a track that holds no audio,
   * such as an export of a track that is off. The track and the history do not change, and the
   * caller disposes the engine. Gives null when the workspace cannot open the file without a
   * dialog, or when the file is missing, does not decode or is not the audio that the project
   * records.
   */
  read(trackId: string): Promise<AudioEngine | null>;
  /** The workspace is disposed: the application is closing, and late results are dropped. */
  closed(): boolean;
}
export function createWorkspace(options: WorkspaceOptions) {
  const { platform, editor, createEngine = createAudioEngine } = options;
  let disposed = false;
  /** Stored recovery data that this version cannot restore. It stays until the user discards it. */
  let recoveryKept = false;
  /** Decoded audio lives in one engine per track. */
  const engines = new Map<string, AudioEngine>();
  const currentEngine = () => engines.get(editor.track.trackId) ?? null;
  let pendingEngine: AudioEngine | null = null;
  let opening = 0;
  const loading = shallowRef<LoadingActivity | null>(null);
  let resetPending: Promise<void> | null = null;
  /**
   * How to read the file of a media asset again without a file dialog: a file that this
   * page opened, or a file that the host found. `missing` is the status when it is gone.
   */
  interface MediaOpener {
    open(): Promise<ChosenFile | null>;
    missing: StatusKey;
  }
  /** Openers by media key. A track that is switched on, or that undo brings back, reads its file with one. */
  const openers = new Map<string, MediaOpener>();
  /** The media key that each track could not read. Switching the track off and on tries again. */
  const failedReads = new Map<string, string>();
  /** The read that `reconcile` runs now; the tracks read one after another. */
  let reading: Promise<void> | null = null;
  /** The open and load steps that run now. `reconcile` starts no load while one runs. */
  let activeSteps = 0;
  const scope = effectScope(true);
  const persistence = createSessionPersistence(platform, editor, (error) => {
    editor.setStatus('sessionSaveFailed', { message: errorMessage(error) }, true);
  });
  const mediaOf = (trackId: string) =>
    editor.document.tracks.find((item) => item.trackId === trackId)?.media ?? null;
  const audio: WorkspaceAudio = {
    engine: (trackId) => engines.get(trackId) ?? null,
    currentEngine,
    readable(trackId) {
      const media = mediaOf(trackId);
      return media !== null && openers.has(mediaKey(media));
    },
    async read(trackId) {
      const media = mediaOf(trackId);
      const opener = media && openers.get(mediaKey(media));
      if (!media || !opener) return null;
      const worker = createEngine();
      let matches = false;
      try {
        const file = await opener.open();
        if (file) {
          const { identity, result } = await decodeFile(file, worker);
          matches = !disposed && matchesProjectAudio(media, identity, result);
        }
      } catch {
        // A file that is missing or does not decode gives no audio. Switching the track on
        // reports why.
      } finally {
        if (!matches) worker.dispose();
      }
      return matches ? worker : null;
    },
    closed: () => disposed,
  };
  const loadFailed = (error: unknown) =>
    editor.setStatus('loadFailed', { message: errorMessage(error) }, true);
  /** Starts an open or load step: it ends the earlier one and shows `activity`. */
  function beginOpening(activity: LoadingActivity | null = null): number {
    opening++;
    loading.value = activity;
    pendingEngine?.dispose();
    pendingEngine = null;
    if (editor.phase.kind === 'loading')
      editor.setPhase({ kind: editor.source ? 'ready' : 'empty' });
    return opening;
  }
  /**
   * Runs one open or load step. `work` gets `stale`, which tells that a later
   * step started, the document was replaced or the application is closing. A
   * stale step must not change anything, and its failure is not reported.
   */
  async function step(
    activity: LoadingActivity | null,
    work: (stale: () => boolean) => Promise<void>,
    failed: (error: unknown) => void,
  ): Promise<void> {
    if (resetPending) await resetPending;
    if (disposed) return;
    const request = beginOpening(activity),
      documentGeneration = editor.documentGeneration;
    const stale = () =>
      disposed || request !== opening || documentGeneration !== editor.documentGeneration;
    activeSteps++;
    try {
      await work(stale);
    } catch (error) {
      if (!stale()) failed(error);
    } finally {
      activeSteps--;
      if (request === opening) loading.value = null;
      // Files that wait to be read again can start now.
      reconcile();
    }
  }
  /** The media key whose audio a track holds while it is on; null when it is off or has no file. */
  function wantedKey(trackId: string): string | null {
    const track = editor.document.tracks.find((item) => item.trackId === trackId);
    return track?.enabled && track.media ? mediaKey(track.media) : null;
  }
  /**
   * Decodes a file in `worker` and hashes it at the same time, so the audio length shows
   * early. The desktop host hashes and decodes a granted file itself, so the page does not
   * read it. Otherwise the page reads the bytes and hashes them, and the worker decodes its
   * own copy.
   */
  async function decodeFile(
    file: ChosenFile,
    worker: AudioEngine,
    progress?: (audio: DecodeProgress) => void,
  ) {
    const { decodeAudio, hashFile } = platform;
    const reference = file.reference;
    let digest: Promise<FileDigest>, input: AudioInput;
    if (decodeAudio && hashFile && reference !== null) {
      digest = hashFile(reference);
      input = { kind: 'native', start: (receive) => decodeAudio(reference, receive) };
    } else {
      const { bytes } = await file.open();
      digest = digestBytes(bytes);
      input = { kind: 'bytes', bytes };
    }
    const [contents, result] = await Promise.all([digest, worker.decode(input, progress)]);
    return { identity: identifyAudio(file.name, contents), result };
  }
  /**
   * Releases the decoded audio of one track: its engine and the page's copy. Work on that
   * audio, such as an export or a band analysis, stops.
   */
  function release(trackId: string): void {
    engines.get(trackId)?.dispose();
    engines.delete(trackId);
    editor.releaseAudio(trackId);
  }
  /**
   * Makes the decoded audio follow the document: a track that is on holds the audio of its
   * file, and other tracks hold none. Switching a track off, removing it or undoing its new
   * audio releases audio at once. A track that is switched on, or that undo brings back,
   * reads its file again when the workspace can open it without a dialog. The tracks read
   * one after another, and not while another open or load step runs.
   */
  function reconcile(): void {
    if (disposed) return;
    for (const [trackId, key] of failedReads)
      if (wantedKey(trackId) !== key) failedReads.delete(trackId);
    for (const [trackId, session] of editor.sessions) {
      const key = session.source?.mediaKey;
      if (key && wantedKey(trackId) !== key) release(trackId);
    }
    if (reading !== null || activeSteps > 0) return;
    for (const track of editor.document.tracks) {
      const key = wantedKey(track.trackId);
      const opener = key === null ? undefined : openers.get(key);
      if (!key || !opener || failedReads.get(track.trackId) === key) continue;
      if (editor.sessions.get(track.trackId)?.source) continue;
      reading = readAgain(track.trackId, key, opener);
      return;
    }
  }
  /**
   * Reads the file of a track again, as for a track that is switched on. A track that is
   * switched off while it decodes gets its audio and releases it at once.
   */
  async function readAgain(trackId: string, key: string, opener: MediaOpener): Promise<void> {
    const media = currentTrack(editor.document, trackId).media;
    const name = media?.name ?? '';
    const missing = () => {
      failedReads.set(trackId, key);
      editor.setStatus(opener.missing, { name }, true);
    };
    try {
      const found: { file: ChosenFile | null } = { file: null };
      await step(
        { stage: 'reading', name, mediaId: media?.mediaId, trackId },
        async (stale) => {
          const file = await opener.open();
          if (stale()) return;
          if (file) found.file = file;
          else missing();
        },
        missing,
      );
      if (
        found.file &&
        wantedKey(trackId) === key &&
        !(await loadAudio(found.file, true, { trackId }))
      )
        failedReads.set(trackId, key);
    } finally {
      reading = null;
    }
    reconcile();
  }
  /** Waits until no track waits for its file, or until a step stops the reads. */
  async function readsDone(): Promise<void> {
    while (reading) await reading;
  }
  /**
   * Ends pending work and releases decoded audio: of one track, or of every
   * track when the whole workspace changes.
   */
  function invalidate(trackId?: string): void {
    beginOpening();
    for (const [id, item] of engines)
      if (trackId === undefined || id === trackId) {
        item.dispose();
        engines.delete(id);
      }
    editor.setPlaying(false);
  }
  /** New content replaces kept recovery data only after the user agrees to discard it. */
  async function discardKeptRecovery(): Promise<boolean> {
    if (!recoveryKept) return true;
    if (!(await options.confirmDiscardRecovery?.()) || disposed) return false;
    recoveryKept = false;
    persistence.resume();
    return true;
  }

  /**
   * Decodes audio for a track: the current track by default, a given track, or
   * a new track appended in one undoable edit once the audio is ready. Gives false when
   * the load failed and reported its error.
   */
  async function loadAudio(
    file: ChosenFile,
    preserveBaseName = false,
    target: { trackId: string } | { newTrack: true } = { trackId: editor.track.trackId },
  ): Promise<boolean> {
    const newTrack = 'newTrack' in target;
    const trackId = newTrack
      ? `${editor.document.projectId}:track:${crypto.randomUUID()}`
      : target.trackId;
    const previousPhase = editor.sessions.get(trackId)?.source
      ? { kind: 'ready' as const }
      : { kind: 'empty' as const };
    const activity: LoadingActivity = {
      trackId,
      newTrack,
      stage: 'decoding',
      name: file.name,
      mediaId:
        preserveBaseName && !newTrack
          ? currentTrack(editor.document, trackId).media?.mediaId
          : undefined,
    };
    const worker = createEngine();
    const progress = editor.taskStatus();
    let reported = false;
    await step(
      activity,
      async (stale) => {
        persistence.resume();
        editor.setPhase({ kind: 'loading', name: file.name }, trackId);
        progress.show('parsingSourceFile');
        pendingEngine = worker;
        const { identity, result } = await decodeFile(file, worker, (audio) => {
          if (!stale()) loading.value = { ...activity, audio };
        });
        // Parameter and marker edits remain valid during decoding; the audio
        // joins the latest state of the document.
        if (stale()) return;
        // Before any change: audio that the browser cannot play does not load.
        const buffer = playbackBuffer(result);
        const expected =
          preserveBaseName && !newTrack ? currentTrack(editor.document, trackId).media : null;
        if (expected) {
          const different = !matchesProjectAudio(expected, identity, result);
          if (different) {
            const confirm = options.confirmRelinkDifference;
            if (!confirm || !(await confirm({ current: expected.name, selected: file.name })))
              throw new Error('Selected audio does not match the project media');
            if (stale()) return;
          }
          const pathChanged =
            file.absolutePath !== undefined &&
            (expected.originHint?.kind !== 'desktop' ||
              expected.originHint.pathHint !== file.absolutePath);
          if (different || pathChanged)
            editor.editTrack(
              'relinkAudio',
              (track) => relinkMedia(track, file, identity, result, different),
              trackId,
            );
        }
        // With one track, new audio starts a new project from it. With several
        // tracks, it is an undoable edit of its track that keeps the project.
        const single = !newTrack && editor.document.tracks.length === 1;
        const next =
          expected || !single
            ? null
            : projectWithAudio(editor.document, file, identity, result, preserveBaseName, trackId);
        // The first audio of a project without audio or markers presets the BPM.
        // Existing markers keep the BPM, because another BPM would move them in time.
        const fresh =
          next !== null &&
          !preserveBaseName &&
          editor.document.tracks.every((item) => !item.media && !item.slicing.markers.length);
        const bpm = fresh ? await worker.tempo() : null;
        if (stale()) return;
        if (next && bpm !== null && inRange(bpm, FIELD_RANGES.bpm)) next.timing.bpm = bpm;
        // Validate the replacement before releasing the current decoder or source.
        if (next) parseProject(next);
        pendingEngine = null;
        invalidate(trackId);
        engines.set(trackId, worker);
        if (next) {
          editor.replaceDocument(next, { saved: preserveBaseName });
        } else if (newTrack) {
          const track = createEmptyTrack(trackId, file.name);
          setTrackAudio(track, file, identity, result);
          const base = editor.timeBaseAt(result.source.sampleRate);
          const fits = (_: string, tick: number) =>
            markerTickAllowed(tick, { base, length: result.source.length });
          const from = editor.track.trackId;
          editor.transact('addTrack', (draft) => {
            draft.tracks.push(track);
            // With shared markers, a new track starts with linked copies of the current track's markers.
            if (draft.global.sharedMarkers)
              linkMarkersTo(
                draft.tracks,
                from,
                currentTrack(draft, from).slicing.markers,
                [trackId],
                fits,
              );
          });
          editor.selectTrack(trackId);
        } else if (!expected)
          editor.editTrack(
            'openAudio',
            (track) => setTrackAudio(track, file, identity, result),
            trackId,
          );
        const asset = currentTrack(editor.document, trackId).media;
        const key = asset ? mediaKey(asset) : null;
        // The track reads this file again when it is switched on, or when undo brings it back.
        if (key)
          openers.set(key, { open: () => Promise.resolve(file), missing: 'lastFileMissing' });
        const name = file.name.replace(/\.[^.]+$/, '');
        editor.setSource(
          { ...result.source, name, reference: file.reference, buffer, mediaKey: key },
          result.peaks,
          trackId,
        );
        // The binding survives failed reopens; only a real replacement writes or clears it.
        editor.setLastFile(file.reference ? { reference: file.reference, name } : null, trackId);
        editor.setPhase({ kind: 'ready' }, trackId);
        const ready = {
          key: 'readySource' as const,
          params: { name, rate: result.source.sampleRate, channels: result.source.channels },
        };
        editor.setStatus(
          next && bpm !== null ? [ready, { key: 'tempoDetected', params: { bpm } }] : [ready],
        );
      },
      (error) => {
        reported = true;
        editor.setPhase(previousPhase, trackId);
        loadFailed(error);
      },
    );
    progress.end();
    // A decoder that did not become the track's engine is released.
    if (pendingEngine === worker) pendingEngine = null;
    if (engines.get(trackId) !== worker) worker.dispose();
    return !reported;
  }
  /**
   * Switches a track on or off in one undoable edit. A track that is off releases its audio;
   * a track that is switched on reads its file again, or asks for a relink when this page
   * cannot open the file without a dialog.
   */
  function switchTrack(trackId: string, enabled: boolean): void {
    editor.setTrackEnabled(trackId, enabled);
    const media = editor.document.tracks.find((item) => item.trackId === trackId)?.media;
    if (enabled && media && !openers.has(mediaKey(media)))
      editor.setStatus('relinkToRead', { name: media.name }, true);
  }
  /**
   * Adds tracks with audio that the user chooses; several files add several
   * tracks. An empty current track takes the first file.
   */
  async function addTrack(): Promise<void> {
    if (!(await discardKeptRecovery())) return;
    if (editor.document.tracks.length >= PROJECT_MAX_TRACKS) {
      editor.setStatus('trackLimit', { count: PROJECT_MAX_TRACKS }, true);
      return;
    }
    let files: ChosenFile[] = [];
    await step(
      { stage: 'opening' },
      async (stale) => {
        const chosen = await platform.chooseAudio(true);
        if (!stale()) files = chosen;
      },
      loadFailed,
    );
    await openChosenFiles(files);
  }
  /** Removes the current track in one undoable edit; the last track stays. */
  function removeTrack(): void {
    const tracks = editor.document.tracks;
    if (tracks.length <= 1) {
      editor.setStatus('lastTrackKept', true);
      return;
    }
    const index = tracks.findIndex((item) => item.trackId === editor.track.trackId);
    const removed = editor.track;
    const neighbor = tracks[index + 1] ?? tracks[index - 1];
    if (!neighbor) return;
    editor.selectTrack(neighbor.trackId);
    // The workspace releases the audio of the removed track; undo reads its file again.
    editor.transact('removeTrack', (draft) => {
      draft.tracks = draft.tracks.filter((item) => item.trackId !== removed.trackId);
    });
    editor.setStatus('trackRemoved', { name: removed.name });
  }
  /** Moves the current track up or down the list in one undoable edit. */
  function moveTrack(direction: -1 | 1): void {
    const id = editor.track.trackId;
    editor.placeTrack(
      id,
      editor.document.tracks.findIndex((item) => item.trackId === id) + direction,
    );
  }
  /** Selects the previous or next track. */
  function stepTrack(direction: -1 | 1): void {
    const tracks = editor.document.tracks;
    const index = tracks.findIndex((item) => item.trackId === editor.track.trackId);
    const next = tracks[index + direction];
    if (next) editor.selectTrack(next.trackId);
  }
  /** Lets the user pick one audio file for the current track; `relink` keeps the track's name and settings. */
  async function pickAudio(relink: boolean): Promise<void> {
    await step(
      { stage: 'opening', name: relink ? editor.track.media?.name : undefined },
      async (stale) => {
        const [file] = await platform.chooseAudio(false);
        if (file && !stale()) await loadAudio(file, relink);
      },
      loadFailed,
    );
  }
  async function openAudio(): Promise<void> {
    if (await discardKeptRecovery()) await pickAudio(false);
  }
  async function relinkAudio(): Promise<void> {
    if (editor.track.media) await pickAudio(true);
  }
  /**
   * Replaces the whole workspace with another project: stale requests end, the
   * audio, history and editing state are cleared, and recovery data resumes.
   */
  function replaceWorkspace(project: ProjectDocument): void {
    invalidate();
    openers.clear();
    failedReads.clear();
    persistence.resume();
    editor.setLastFile(null);
    editor.replaceDocument(project);
    editor.setSource(null);
    editor.setPhase({ kind: 'empty' });
  }
  function acceptProject(file: OpenedFile): void {
    replaceWorkspace(decodeProject(file.bytes));
    const media = editor.track.media;
    editor.setStatus(media ? 'projectMediaMissing' : 'projectOpened', {
      name: media?.name ?? file.name,
    });
    const projectReference = file.reference;
    if (!projectReference) return;
    // The desktop app finds the audio of each track next to the project. The tracks that
    // are on read it when this step ends; a track that is off reads it when it is switched on.
    for (const { media: asset } of editor.document.tracks)
      if (asset?.originHint?.kind === 'desktop')
        openers.set(mediaKey(asset), {
          open: () => platform.openProjectMedia(projectReference, asset.mediaId),
          missing: 'projectMediaMissing',
        });
  }
  async function openProject(): Promise<void> {
    if (!(await discardKeptRecovery())) return;
    await step(
      { stage: 'opening' },
      async (stale) => {
        const file = await platform.openFile('wosdx');
        if (file && !stale()) acceptProject(file);
      },
      loadFailed,
    );
    await readsDone();
  }
  async function saveProject(): Promise<void> {
    const revision = editor.docRevision,
      documentGeneration = editor.documentGeneration;
    // A save of a project that another project replaced meanwhile stays silent.
    const current = () => !disposed && documentGeneration === editor.documentGeneration;
    try {
      const name = projectFileName(editor.document.name);
      const bytes = encodeProject(editor.document);
      if ((await platform.saveFile('wosdx', name, bytes)) && current()) {
        const latest = editor.markSaved(revision);
        editor.setStatus(latest ? 'projectSaved' : 'projectSnapshotSaved', { name });
      }
    } catch (error) {
      if (current()) editor.setStatus('projectSaveFailed', { message: errorMessage(error) }, true);
    }
  }
  /**
   * Opens dropped or picked files. A project replaces the current project, and the other
   * files are ignored. Audio files become tracks: the first one fills the
   * current track when it has no audio, and every further file adds a track.
   * Loading reads an audio file only when the host cannot decode it.
   */
  async function openChosenFiles(files: readonly ChosenFile[]): Promise<void> {
    if (!files.length || !(await discardKeptRecovery())) return;
    const project = files.find((file) => isProjectFileName(file.name));
    if (project) {
      await step(
        { stage: 'reading', name: project.name },
        async (stale) => {
          const opened = await project.open();
          if (!stale()) acceptProject(opened);
        },
        (error) => editor.setStatus('dropFailed', { message: errorMessage(error) }, true),
      );
      await readsDone();
      return;
    }
    // Filling an empty track starts a new project; another replacement stops the loop.
    let documentGeneration = editor.documentGeneration;
    for (const [index, file] of files.filter((item) => audioFileFormat(item.name)).entries()) {
      if (disposed || documentGeneration !== editor.documentGeneration) return;
      const fill = index === 0 && !editor.track.media && !editor.source;
      if (!fill && editor.document.tracks.length >= PROJECT_MAX_TRACKS) {
        editor.setStatus('trackLimit', { count: PROJECT_MAX_TRACKS }, true);
        return;
      }
      await loadAudio(file, false, fill ? { trackId: editor.track.trackId } : { newTrack: true });
      if (fill) documentGeneration = editor.documentGeneration;
    }
  }
  /** Replaces the whole workspace with a fresh project that only carries the WOS timing. */
  async function newProjectFromWos(): Promise<void> {
    if (!(await discardKeptRecovery())) return;
    await step(
      null,
      async (stale) => {
        const file = await platform.openFile('wos');
        if (!file || stale()) return;
        const data = readWos(file.bytes);
        replaceWorkspace(projectFromWos(data, file.name));
        editor.setStatus('loadedWos', { file: file.name, bpm: data.bpm, shift: data.shift });
      },
      (error) => editor.setStatus('wosLoadFailed', { message: errorMessage(error) }, true),
    );
  }
  /**
   * Restores the stored recovery data and reopens the audio of its tracks.
   * Data that does not restore stays stored, and recovery writes stay paused,
   * until the user discards it.
   */
  async function restoreSession(): Promise<void> {
    persistence.pause();
    await step(
      { stage: 'restoring' },
      async (stale) => {
        const session = readEditorSession(await platform.readSession());
        if (stale() || session === 'absent') return;
        if (session === 'unusable') {
          recoveryKept = true;
          editor.setStatus('sessionRecoverUnusable', true);
          return;
        }
        restoreEditorSession(editor, session);
        // The tracks that are on read their files when this step ends; a track that is off
        // reads its file when it is switched on.
        for (const [trackId, file] of Object.entries(session.files)) {
          const asset = editor.document.tracks.find((item) => item.trackId === trackId)?.media;
          if (asset)
            openers.set(mediaKey(asset), {
              open: () => platform.reopenFile(file.reference),
              missing: 'lastFileMissing',
            });
        }
      },
      (error) => {
        recoveryKept = true;
        editor.setStatus('sessionRecoverReadFailed', { message: errorMessage(error) }, true);
      },
    );
    await readsDone();
    // A reset that ran meanwhile resumes recovery writes itself, after it cleared the data.
    if (!disposed && !resetPending && !recoveryKept) persistence.resume();
  }
  function reset(): Promise<void> {
    if (resetPending) return resetPending;
    recoveryKept = false;
    persistence.pause();
    invalidate();
    openers.clear();
    failedReads.clear();
    editor.reset();
    resetPending = persistence
      .clear()
      .catch((error) => {
        editor.setStatus('sessionClearFailed', { message: errorMessage(error) }, true);
      })
      .finally(() => {
        resetPending = null;
        if (!disposed) persistence.resume();
      });
    // Only subsequent edits become dirty: closing alone must leave no archive.
    return resetPending;
  }
  async function dispose(): Promise<void> {
    if (disposed) return;
    disposed = true;
    scope.stop();
    invalidate();
    await persistence.dispose();
  }
  // Each change of the document, also by undo and redo, can release or read audio.
  scope.run(() => watch(() => editor.docRevision, reconcile));
  return {
    loading: readonly(loading),
    platform,
    audio,
    openAudio,
    addTrack,
    removeTrack,
    switchTrack,
    stepTrack,
    moveTrack,
    openProject,
    saveProject,
    relinkAudio,
    openChosenFiles,
    loadAudio,
    newProjectFromWos,
    reset,
    restoreSession,
    dispose,
    flushSession: persistence.flush,
  };
}
export type Workspace = ReturnType<typeof createWorkspace>;
export const workspaceKey: InjectionKey<Workspace> = Symbol('workspace');
export function provideWorkspace(workspace: Workspace): void {
  provide(workspaceKey, workspace);
}
export function useWorkspace(): Workspace {
  const workspace = inject(workspaceKey);
  if (!workspace) throw new Error('Workspace provider is missing');
  return workspace;
}
