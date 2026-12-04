import { createPinia, disposePinia } from 'pinia';
import type { DecodeProgress } from '../../src/audio/decode';
import { createAudioProcessor, type AudioEngine } from '../../src/audio/audio-jobs';
import { useEditorStore, type EditorStore } from '../../src/slicing/editor-store';
import { createEditorActions, editorActionsKey } from '../../src/slicing/editor-actions';
import {
  createWorkspace,
  workspaceKey,
  type WorkspaceOptions,
} from '../../src/workspace/workspace';
import { wavFile } from './audio';
import type { Platform, OpenedFile, OutputFile } from '../../src/platform/contracts';
import { onTestFinished } from 'vitest';
import { readEditorSession } from '../../src/workspace/session';
import { createCommands } from '../../src/commands/commands';
import { createExporter, exporterKey } from '../../src/export/exporter';
import { createDetection, detectionKey } from '../../src/detection/detection';
import { createLegacyInterop, legacyInteropKey } from '../../src/interop/legacy';
import { errorMessage } from '../../src/core/messages';
import { playbackKey, type Playback } from '../../src/playback';
import { tickToSampleExport } from '../../src/core/timebase';
import { setupI18n } from '../../src/i18n/setup';

/**
 * Business test driver: the real store, workspace, commands and DSP, with
 * doubles only at the platform, audio output and Worker transport boundaries.
 * The driver owns its lifetime within the current test.
 */
export function createTestApp(
  createEngine = processorEngine,
  /** Tests that listen pass the real playback; the others get one that does nothing. */
  createPlayback: (editor: EditorStore) => Playback = silentPlayback,
) {
  const app = fixture(createEngine, createPlayback);
  onTestFinished(() => app.dispose());
  const playback = app.playback;
  const commands = createCommands({
    editor: app.editor,
    actions: app.actions,
    workspace: app.workspace,
    exporter: app.exporter,
    interop: app.interop,
    playback,
    hosts: {
      close() {},
      openDialog() {},
      calibrate() {},
      openProject: () => app.workspace.openProject(),
      newProjectFromWos: () => app.workspace.newProjectFromWos(),
      report: (error) =>
        app.editor.setStatus('commandFailed', { message: errorMessage(error) }, true),
    },
  });
  return Object.assign(app, {
    commands,
    /** Runs a command as the menu, a shortcut, a controller or the wheel would. */
    run: commands.run,
  });
}

/**
 * Playback for tests that do not listen. It never plays; a seek moves the stopped
 * playhead, as the real playback does while it is stopped.
 */
export function silentPlayback(editor: EditorStore): Playback {
  const seekSample = (sample: number) => editor.setPlayheadSample(Math.floor(sample));
  return {
    play() {},
    pause() {},
    stop() {},
    togglePlayPause() {},
    seekSample,
    seekTick(tick) {
      if (editor.timeBase) seekSample(tickToSampleExport(tick, editor.timeBase));
    },
    currentSample: () => 0,
    positionAt: () => ({ sample: 0, playing: false }),
    setRate() {},
    previewSlice() {},
    getAudioContext() {
      throw new Error('Audio output is not used in this test');
    },
    dispose() {},
  };
}

/** Tests use the real DSP dispatcher, replacing only the unavailable browser Worker transport. */
export function processorEngine(): AudioEngine {
  // Interim decode messages go to the progress callback of the open decode.
  let progress: ((value: DecodeProgress) => void) | undefined;
  const process = createAudioProcessor((message) => progress?.(message.progress));
  let id = 0;
  let disposed = false;
  function active(): void {
    if (disposed) throw new DOMException('Cancelled', 'AbortError');
  }
  return {
    async decode(name, bytes, report) {
      active();
      progress = report;
      const reply = await process({ kind: 'decode', id: ++id, name, bytes });
      progress = undefined;
      if (reply.kind !== 'decoded')
        throw new Error(reply.kind === 'error' ? reply.message : 'Unexpected reply');
      return reply;
    },
    async bands() {
      active();
      const reply = await process({ kind: 'bands', id: ++id });
      if (reply.kind !== 'bands') throw new Error('Unexpected reply');
      return reply.analysis;
    },
    async detect(params) {
      active();
      const reply = await process({ kind: 'detect', id: ++id, params });
      if (reply.kind !== 'detected') throw new Error('Unexpected reply');
      return reply.result;
    },
    async slice(params) {
      active();
      const reply = await process({ kind: 'slice', id: ++id, params });
      if (reply.kind !== 'slice') throw new Error('Unexpected reply');
      return reply.bytes;
    },
    async tempo() {
      active();
      const reply = await process({ kind: 'tempo', id: ++id });
      if (reply.kind !== 'tempo') throw new Error('Unexpected reply');
      return reply.bpm;
    },
    async edges(base) {
      active();
      const reply = await process({ kind: 'edges', id: ++id, base });
      if (reply.kind !== 'edges') throw new Error('Unexpected reply');
      return reply.ticks;
    },
    dispose() {
      disposed = true;
    },
  };
}

/** A promise that the test settles, to hold an asynchronous step open. */
export function deferred<T = void>() {
  let resolve: (value: T) => void = () => {};
  let reject: (reason: unknown) => void = () => {};
  const promise = new Promise<T>((complete, fail) => {
    resolve = complete;
    reject = fail;
  });
  return { promise, resolve, reject };
}

/** An engine whose decode waits for `gate`, so that a test can act while audio is decoding. */
export function gatedEngine(gate: Promise<void>): () => AudioEngine {
  return () => {
    const engine = processorEngine();
    return {
      ...engine,
      async decode(name, bytes) {
        await gate;
        return engine.decode(name, bytes);
      },
    };
  };
}
export function audioFile(name = 'tone.wav', frames = 48000): OpenedFile {
  const pcm = Int16Array.from({ length: frames }, (_, i) => Math.round(Math.sin(i / 12) * 16000));
  return { name, reference: `/audio/${name}`, bytes: wavFile([pcm], 48000) };
}
/**
 * The platform double of every test: files, clipboard and recovery data live in
 * memory. A test that adds a member to `Platform` changes this one place.
 */
export function memoryPlatform() {
  const memory = {
    saved: [] as OutputFile[],
    exported: [] as OutputFile[],
    session: null as unknown,
    /** What the next picker returns: one file, or several for a multiple choice. */
    opened: null as OpenedFile | readonly OpenedFile[] | null,
    clipboard: '',
  };
  const pickedFiles = (): readonly OpenedFile[] =>
    memory.opened === null ? [] : 'name' in memory.opened ? [memory.opened] : memory.opened;
  const platform: Platform = {
    kind: 'browser',
    openProjectMedia() {
      return Promise.resolve(null);
    },
    openFile() {
      return Promise.resolve(pickedFiles()[0] ?? null);
    },
    openFiles() {
      return Promise.resolve(
        pickedFiles().map((file) => ({ name: file.name, open: () => Promise.resolve(file) })),
      );
    },
    reopenFile(reference) {
      const file = pickedFiles().find((item) => item.reference === reference);
      if (file) return Promise.resolve(file);
      return Promise.reject(new Error('Missing source'));
    },
    watchDrops() {
      return () => {};
    },
    saveFile(_kind, name, bytes) {
      memory.saved.push({ name, bytes });
      return Promise.resolve(true);
    },
    async exportFiles(files) {
      let count = 0;
      for await (const file of files) {
        memory.exported.push(file);
        count++;
      }
      return count;
    },
    readClipboard() {
      return Promise.resolve(memory.clipboard);
    },
    writeClipboard(value) {
      memory.clipboard = value;
      return Promise.resolve();
    },
    readSession() {
      return Promise.resolve(memory.session);
    },
    writeSession(value) {
      memory.session = value;
      return Promise.resolve();
    },
    clearSession() {
      memory.session = null;
      return Promise.resolve();
    },
    async setTheme() {},
  };
  return { platform, memory };
}
export function fixture(
  createEngine = processorEngine,
  createPlayback: (editor: EditorStore) => Playback = silentPlayback,
) {
  const pinia = createPinia(),
    editor = useEditorStore(pinia);
  const { platform, memory } = memoryPlatform();
  const confirmOptions: {
    confirmDiscardRecovery?: WorkspaceOptions['confirmDiscardRecovery'];
    confirmRelinkDifference?: WorkspaceOptions['confirmRelinkDifference'];
  } = {};
  const workspace = createWorkspace({
    editor,
    platform,
    createEngine,
    confirmDiscardRecovery: async () => (await confirmOptions.confirmDiscardRecovery?.()) ?? false,
    confirmRelinkDifference: async (difference) =>
      (await confirmOptions.confirmRelinkDifference?.(difference)) ?? false,
  });
  const actions = createEditorActions(editor);
  const exporter = createExporter(platform, editor, workspace.audio);
  const detection = createDetection(editor, workspace.audio);
  const interop = createLegacyInterop(platform, editor, workspace.audio);
  const playback = createPlayback(editor);
  return {
    pinia,
    editor,
    actions,
    workspace,
    exporter,
    detection,
    interop,
    /** What `App.vue` provides to its components: pass it as `global.provide` to mount one. */
    provide: {
      [workspaceKey]: workspace,
      [editorActionsKey]: actions,
      [exporterKey]: exporter,
      [detectionKey]: detection,
      [legacyInteropKey]: interop,
      [playbackKey]: playback,
    },
    playback,
    platform,
    saved: memory.saved,
    exported: memory.exported,
    confirmOptions,
    get session() {
      return memory.session;
    },
    set session(value: unknown) {
      memory.session = value;
    },
    set opened(value: OpenedFile | readonly OpenedFile[] | null) {
      memory.opened = value;
    },
    async dispose() {
      await workspace.dispose();
      disposePinia(pinia);
    },
  };
}

/**
 * The plugins to mount a component outside `App.vue`: a store and the English UI
 * text. The current test releases them when it ends.
 */
export function mountPlugins() {
  const pinia = createPinia();
  const localization = setupI18n(pinia, { storage: null, locales: ['en'] });
  onTestFinished(() => {
    localization.stop();
    disposePinia(pinia);
  });
  return { pinia, plugins: [pinia, localization.i18n] };
}

/** The recovery record as the workspace reads it back, or null when it does not read back. */
export function restoredSession(raw: unknown) {
  const session = readEditorSession(raw);
  return typeof session === 'string' ? null : session;
}
