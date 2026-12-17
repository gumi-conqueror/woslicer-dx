import { GRID_DENSITIES, gridStepTicks } from '../core/gridlines';
import { tapDeviationMs } from '../core/calibration';
import {
  MEASURE_TICKS,
  measureNumber,
  resolveBreakpointTick,
  sampleToTickNearest,
} from '../core/timebase';
import { formatRate, stepPlaybackRate } from '../core/rate';
import { ZOOM_STEP } from '../core/zoom';
import type { EditorActions } from '../slicing/editor-actions';
import type { EditorStore } from '../slicing/editor-store';
import { FIELD_RANGES, type MarkerKey } from '../project/schema';
import type { Workspace } from '../workspace/workspace';
import type { Exporter } from '../export/exporter';
import type { LegacyInterop } from '../interop/legacy';
import type { Playback } from '../playback';
import type { CalibrationStore } from '../calibration/store';
import { visibleDialog } from '../ui/focus';
import type { HistoryKey } from '../core/messages';
import type { ToolbarId } from './toolbars';
import type { Platform } from '../platform/contracts';

/** The argument of `recording-tap`: the input time and the pressed recording keys 1–7. */
export interface RecordingInput {
  time?: number;
  keys: readonly MarkerKey[];
}
/** How far the recording seek commands move the playhead. */
export const RECORDING_SEEK_SECONDS = 0.5;
/** A fast seek or scroll, for a long stick push, moves four ordinary steps at once. */
const FAST_STEPS = 4;
export const FAST_SEEK_SECONDS = FAST_STEPS * RECORDING_SEEK_SECONDS;
/** A view scroll step moves the view by this share of its width. */
const SCROLL_SHARE = 1 / 8;

/** The editor state that command availability reads. */
export type CommandState = Pick<
  EditorStore,
  | 'document'
  | 'track'
  | 'source'
  | 'playheadSource'
  | 'ticks'
  | 'selectedTicks'
  | 'canUndo'
  | 'canRedo'
  | 'undoSteps'
  | 'redoSteps'
  | 'sharedMarkers'
  | 'useFfNumbering'
  | 'snap'
  | 'followPlayhead'
  | 'playing'
>;
/** Help groups, in the order the help dialog shows them. */
export const COMMAND_GROUPS = ['project', 'edit', 'playback', 'navigation', 'output'] as const;
export type CommandGroup = (typeof COMMAND_GROUPS)[number];

/** The windows that a command opens without a condition. The app shell keeps their switches. */
export type DialogId = 'about' | 'help' | 'troubleshoot' | 'yuancon' | 'settings';

/** Application actions that commands open; the app shell supplies them. */
export interface CommandHosts {
  close(): void | Promise<void>;
  openDialog(id: DialogId): void;
  openDataFolder?(): void | Promise<void>;
  /** Explains where the web version keeps its data. */
  showDataLocation?(): void | Promise<void>;
  toggleRecording?(): void;
  openWheel?(): void;
  /** Opens the export window, where tracks and marker sets are chosen. */
  exportSlices?(): void;
  /** Opens the settings at the toolbar tab. */
  customizeToolbars?(): void;
  openProject(): void | Promise<void>;
  newProjectFromWos(): void | Promise<void>;
  /** An app-owned dialog or lock is open. Visible dialogs always block commands. */
  modalOpen?(): boolean;
  /** Shows a command failure. Every input source reports through it. */
  report(error: unknown): void;
}
/** The toolbar layout actions that commands run. The toolbar layout store has them. */
interface ToolbarActions {
  readonly layout: { readonly locked: boolean };
  visible(id: ToolbarId): boolean;
  setVisible(id: ToolbarId, visible: boolean): void;
  setLocked(locked: boolean): void;
  reset(): void;
}
/** The state besides the editor that the on state of a command reads. */
export interface CommandUi {
  /** The recording switch of the input state. Recording also needs audio. */
  recording: boolean;
  /** Tap calibration is on. */
  calibrating: boolean;
  toolbarVisible(id: ToolbarId): boolean;
  toolbarsLocked: boolean;
}
interface CommandContext {
  editor: EditorStore;
  actions: EditorActions;
  workspace: Workspace;
  exporter: Exporter;
  interop: LegacyInterop;
  playback: Playback;
  calibration: CalibrationStore;
  hosts: CommandHosts;
  toolbars: ToolbarActions;
}
interface CommandDefinition<Args> {
  /** Message key of the menu, help and wheel label. */
  label: string;
  group: CommandGroup;
  /** Availability for menus and the wheel. Execution keeps each feature's own guard and message. */
  enabled?(state: CommandState): boolean;
  /** A command that switches something on or off: whether it is on. Menus show a check mark. */
  checked?(state: CommandState, ui: CommandUi): boolean;
  /** The only platform that has the command; menus and the wheel settings leave it out elsewhere. */
  platform?: CommandPlatform;
  /**
   * For a command that acts on a step of the undo history: the step, and the message that adds
   * its name to the label, such as "Undo {step}". Menus show this label while there is a step.
   */
  history?: { label: string; step(state: CommandState): HistoryKey | undefined };
  // Feature actions may return a value, such as whether anything changed; commands ignore it.
  run(context: CommandContext, args: Args): unknown;
}

/** Where the app runs: in a browser or as the desktop app. */
export type CommandPlatform = 'web' | 'desktop';
/** The command platform of a host: the Tauri host is the desktop app. */
export function commandPlatform(host: Platform['kind']): CommandPlatform {
  return host === 'tauri' ? 'desktop' : 'web';
}
/** The key and control bindings that apply: editing, or recording taps. */
export type InputLayer = 'edit' | 'recording';
/**
 * Recording and marker placement need a file on the current track and audio that plays. The
 * current track can be off: then the other tracks play, and the markers go on the current track.
 */
export function canRecord(state: Pick<CommandState, 'track' | 'playheadSource'>): boolean {
  return state.track.media !== null && state.playheadSource !== null;
}
/** Keys and controls use the recording layer only while recording is on and possible. */
export function inputLayer(
  recording: boolean,
  state: Pick<CommandState, 'track' | 'playheadSource'>,
): InputLayer {
  return recording && canRecord(state) ? 'recording' : 'edit';
}
const hasSource = (state: CommandState) => state.source !== null;
/** Playback needs audio on some track; the current track can be off. */
const hasPlayheadAudio = (state: CommandState) => state.playheadSource !== null;
const hasMarkers = (state: CommandState) => state.ticks.length > 0;
const hasSelection = (state: CommandState) => state.selectedTicks.length > 0;
/** The track header shows the name and the file of a track only when it has audio. */
const hasAudioFile = (state: CommandState) => state.track.media !== null;
const isFirstTrack = (state: CommandState) =>
  state.document.tracks[0]?.trackId === state.track.trackId;
const isLastTrack = (state: CommandState) =>
  state.document.tracks.at(-1)?.trackId === state.track.trackId;
/**
 * The current track can export its slices: it holds audio, or it is off and the export reads its
 * file. The export reports a file that it cannot read.
 */
const canExportTrack = (state: CommandState) =>
  hasSource(state) || (!state.track.enabled && hasAudioFile(state));
/** Linking needs markers on the current track and another track. */
const canLink = (state: CommandState) => hasMarkers(state) && state.document.tracks.length > 1;
/** One track exports its own slices. Several tracks open the export window, which lists every track. */
const canExportAll = (state: CommandState) =>
  state.document.tracks.length > 1
    ? state.document.tracks.some((track) => track.slicing.markers.length > 0)
    : canExportTrack(state) && hasMarkers(state);
/** A command that shows or hides a toolbar. */
function toolbarSwitch(id: ToolbarId, label: string): CommandDefinition<undefined> {
  return {
    label,
    group: 'navigation',
    checked: (_state, ui) => ui.toolbarVisible(id),
    run: ({ toolbars }) => toolbars.setVisible(id, !toolbars.visible(id)),
  };
}

/**
 * Every application command. Menus, shortcuts, controllers, YuanCon and the
 * command wheel run commands only through `createCommands().run`. Bindings and
 * wheel layouts store these ids; rename one only together with a migration.
 */
export const COMMANDS = {
  'open-project': {
    label: 'menu.openProject',
    group: 'project',
    run: ({ hosts }) => hosts.openProject(),
  },
  'save-project': {
    label: 'menu.saveProject',
    group: 'project',
    run: ({ workspace }) => workspace.saveProject(),
  },
  'relink-audio': {
    label: 'menu.relinkAudio',
    group: 'project',
    // A track that is off does not read its file.
    enabled: (state) => hasAudioFile(state) && state.track.enabled,
    run: ({ workspace }) => workspace.relinkAudio(),
  },
  'open-audio': {
    label: 'menu.openAudio',
    group: 'project',
    run: ({ workspace }) => workspace.openAudio(),
  },
  'add-track': {
    label: 'menu.addTrack',
    group: 'project',
    run: ({ workspace }) => workspace.addTrack(),
  },
  'remove-track': {
    label: 'menu.removeTrack',
    group: 'project',
    enabled: (state) => state.document.tracks.length > 1,
    run: ({ workspace }) => workspace.removeTrack(),
  },
  'rename-track': {
    label: 'menu.renameTrack',
    group: 'project',
    enabled: hasAudioFile,
    run: ({ editor }) => {
      if (editor.track.media) editor.renamingTrackId = editor.track.trackId;
    },
  },
  'toggle-track-mute': {
    label: 'chrome.muteTrack',
    group: 'playback',
    checked: (state) => state.track.muted,
    run: ({ editor }) => editor.setTrackMix(editor.track.trackId, { muted: !editor.track.muted }),
  },
  'toggle-track-solo': {
    label: 'chrome.soloTrack',
    group: 'playback',
    checked: (state) => state.track.solo,
    run: ({ editor }) => editor.setTrackMix(editor.track.trackId, { solo: !editor.track.solo }),
  },
  'toggle-track-enabled': {
    label: 'chrome.trackEnabled',
    group: 'project',
    checked: (state) => state.track.enabled,
    run: ({ editor, workspace }) =>
      workspace.switchTrack(editor.track.trackId, !editor.track.enabled),
  },
  'toggle-track-collapse': {
    label: 'chrome.collapseTrack',
    group: 'navigation',
    checked: (state) => state.track.collapsed,
    run: ({ editor }) => editor.setTrackCollapsed(editor.track.trackId, !editor.track.collapsed),
  },
  'previous-track': {
    label: 'help.previousTrack',
    group: 'navigation',
    enabled: (state) => !isFirstTrack(state),
    run: ({ workspace }) => workspace.stepTrack(-1),
  },
  'next-track': {
    label: 'help.nextTrack',
    group: 'navigation',
    enabled: (state) => !isLastTrack(state),
    run: ({ workspace }) => workspace.stepTrack(1),
  },
  'move-track-up': {
    label: 'help.moveTrackUp',
    group: 'project',
    enabled: (state) => !isFirstTrack(state),
    run: ({ workspace }) => workspace.moveTrack(-1),
  },
  'move-track-down': {
    label: 'help.moveTrackDown',
    group: 'project',
    enabled: (state) => !isLastTrack(state),
    run: ({ workspace }) => workspace.moveTrack(1),
  },
  'new-project-wos': {
    label: 'menu.newProjectWos',
    group: 'project',
    run: ({ hosts }) => hosts.newProjectFromWos(),
  },
  'import-wos': {
    label: 'menu.importWos',
    group: 'project',
    run: ({ interop }) => interop.importWosSettings(),
  },
  'export-wos': {
    label: 'menu.exportWos',
    group: 'project',
    run: ({ interop }) => interop.saveWos(),
  },
  'close-project': {
    label: 'menu.closeProject',
    group: 'project',
    run: ({ hosts }) => hosts.close(),
  },
  help: { label: 'menu.guide', group: 'project', run: ({ hosts }) => hosts.openDialog('help') },
  troubleshoot: {
    label: 'menu.troubleshoot',
    group: 'project',
    run: ({ hosts }) => hosts.openDialog('troubleshoot'),
  },
  'open-data-folder': {
    label: 'menu.openDataFolder',
    group: 'project',
    platform: 'desktop',
    run: ({ hosts }) => hosts.openDataFolder?.(),
  },
  'data-location': {
    label: 'menu.dataLocation',
    group: 'project',
    platform: 'web',
    run: ({ hosts }) => hosts.showDataLocation?.(),
  },
  about: {
    label: 'menu.about',
    group: 'project',
    run: ({ hosts }) => hosts.openDialog('about'),
  },
  // Calibration plays the audio: it starts playback, and playback pauses when it ends.
  calibrate: {
    label: 'menu.calibrate',
    group: 'playback',
    enabled: hasPlayheadAudio,
    checked: (_state, ui) => ui.calibrating,
    run: ({ editor, calibration }) => {
      if (calibration.active) calibration.stop();
      else if (editor.playheadSource) calibration.start();
      else editor.setStatus('calibrationNeedsSource', true);
    },
  },
  'connect-yuancon': {
    label: 'recording.controller',
    group: 'playback',
    run: ({ hosts }) => hosts.openDialog('yuancon'),
  },
  // The id predates the appearance settings; stored bindings and wheels use it.
  'input-settings': {
    label: 'menu.settings',
    group: 'navigation',
    run: ({ hosts }) => hosts.openDialog('settings'),
  },
  'open-wheel': {
    label: 'input.wheel',
    group: 'navigation',
    run: ({ hosts }) => hosts.openWheel?.(),
  },
  // Undo and redo take one step, or the number of steps chosen in a list of the history.
  undo: {
    label: 'menu.undo',
    group: 'edit',
    enabled: (state) => state.canUndo,
    history: { label: 'menu.undoStep', step: (state) => state.undoSteps[0] },
    run: ({ editor, actions }, steps?: number) =>
      editor.setStatus(actions.undo(steps) ? 'undo' : 'nothingToUndo'),
  },
  redo: {
    label: 'menu.redo',
    group: 'edit',
    enabled: (state) => state.canRedo,
    history: { label: 'menu.redoStep', step: (state) => state.redoSteps[0] },
    run: ({ editor, actions }, steps?: number) =>
      editor.setStatus(actions.redo(steps) ? 'redo' : 'nothingToRedo'),
  },
  'copy-selection': {
    label: 'menu.copySelection',
    group: 'edit',
    enabled: hasSelection,
    run: ({ actions }) => actions.copySelection(),
  },
  'cut-selection': {
    label: 'menu.cutSelection',
    group: 'edit',
    enabled: hasSelection,
    run: ({ actions }) => actions.cutSelection(),
  },
  'paste-selection': {
    label: 'menu.pasteSelection',
    group: 'edit',
    run: ({ actions }) => actions.pasteSelection(),
  },
  'delete-selection': {
    label: 'menu.deleteSelection',
    group: 'edit',
    enabled: hasSelection,
    run: ({ actions }) => actions.removeSelected(),
  },
  'measure-copy': {
    label: 'help.measureCopy',
    group: 'edit',
    enabled: hasMarkers,
    run: ({ actions }) => actions.measureCopy(),
  },
  'measure-cut': {
    label: 'help.measureCut',
    group: 'edit',
    enabled: hasMarkers,
    run: ({ actions }) => actions.measureCut(),
  },
  'measure-paste': {
    label: 'help.measurePaste',
    group: 'edit',
    run: ({ actions }) => actions.measurePaste(),
  },
  'select-all': {
    label: 'menu.selectAll',
    group: 'edit',
    enabled: hasMarkers,
    run: ({ actions }) => actions.selectAll(),
  },
  'clear-selection': {
    label: 'help.clearSelection',
    group: 'edit',
    run: ({ actions }) => actions.clearSelection(),
  },
  'link-markers-all-tracks': {
    label: 'menu.linkMarkersAll',
    group: 'edit',
    enabled: canLink,
    run: ({ actions }) => actions.linkMarkersToAllTracks(),
  },
  'unlink-markers': {
    label: 'menu.unlinkMarkers',
    group: 'edit',
    enabled: (state) => (state.track.slicing.links?.length ?? 0) > 0,
    run: ({ actions }) => actions.unlinkMarkers(),
  },
  'relink-markers': {
    label: 'menu.relinkMarkers',
    group: 'edit',
    enabled: canLink,
    run: ({ actions }) => actions.relinkMarkers(),
  },
  'toggle-shared-markers': {
    label: 'menu.sharedMarkers',
    group: 'edit',
    checked: (state) => state.sharedMarkers,
    run: ({ actions }) => actions.toggleSharedMarkers(),
  },
  'clear-markers': {
    label: 'menu.clearMarkers',
    group: 'edit',
    enabled: hasMarkers,
    run: ({ editor, actions }) => {
      actions.clearMarkers();
      editor.setStatus('allMarkersCleared');
    },
  },
  'toggle-marker': {
    label: 'help.toggleMarker',
    group: 'edit',
    run: ({ actions }) => actions.toggleMarker(),
  },
  'place-marker': {
    label: 'help.placeBreakpoint',
    group: 'edit',
    enabled: canRecord,
    // A key, controller or toolbar press gives its time: during playback, the marker goes
    // where the playhead was at the press. Without playback, the marker goes to the cursor.
    run: (context, time?: number) => placeMarker(context, false, 'cursor', { time, keys: [] }),
  },
  'place-marker-free': {
    label: 'help.placeBreakpointFree',
    group: 'edit',
    enabled: canRecord,
    run: (context, time?: number) => placeMarker(context, true, 'cursor', { time, keys: [] }),
  },
  'shift-markers-earlier': {
    label: 'help.shiftAllMinus',
    group: 'edit',
    enabled: hasMarkers,
    run: ({ actions }) => actions.shiftAll(-1),
  },
  'shift-markers-later': {
    label: 'help.shiftAllPlus',
    group: 'edit',
    enabled: hasMarkers,
    run: ({ actions }) => actions.shiftAll(1),
  },
  'quantize-selection': {
    label: 'menu.quantizeSelection',
    group: 'edit',
    enabled: hasSelection,
    run: ({ actions }) => actions.quantizeSelection(),
  },
  // The selection moves as the cursor does: by one grid step or by one tick.
  'move-selection-earlier-grid': {
    label: 'help.moveSelectionEarlierGrid',
    group: 'edit',
    enabled: hasSelection,
    run: ({ editor, actions }) => actions.moveSelection(-gridStepTicks(editor.grid)),
  },
  'move-selection-later-grid': {
    label: 'help.moveSelectionLaterGrid',
    group: 'edit',
    enabled: hasSelection,
    run: ({ editor, actions }) => actions.moveSelection(gridStepTicks(editor.grid)),
  },
  'move-selection-earlier-tick': {
    label: 'help.moveSelectionEarlierTick',
    group: 'edit',
    enabled: hasSelection,
    run: ({ actions }) => actions.moveSelection(-1),
  },
  'move-selection-later-tick': {
    label: 'help.moveSelectionLaterTick',
    group: 'edit',
    enabled: hasSelection,
    run: ({ actions }) => actions.moveSelection(1),
  },
  'play-pause': {
    label: 'help.playPause',
    group: 'playback',
    enabled: hasPlayheadAudio,
    checked: (state) => state.playing,
    run: ({ playback }) => playback.togglePlayPause(),
  },
  // Stop returns the playhead to where play started it, and a second stop to the start. While
  // the view follows the playhead, it shows the playhead.
  stop: {
    label: 'chrome.stop',
    group: 'playback',
    enabled: hasPlayheadAudio,
    run: ({ editor, playback }) => {
      playback.rewind();
      if (editor.followPlayhead) editor.showPlayhead();
    },
  },
  'toggle-follow-playhead': {
    label: 'chrome.titleFollow',
    group: 'playback',
    checked: (state) => state.followPlayhead,
    run: ({ editor }) => {
      editor.followPlayhead = !editor.followPlayhead;
    },
  },
  preview: {
    label: 'help.preview',
    group: 'playback',
    enabled: hasSource,
    run: ({ playback }) => playback.previewSlice(),
  },
  'preview-previous': {
    label: 'help.previewPrevious',
    group: 'playback',
    enabled: hasSource,
    run: ({ playback }) => playback.previewSlice(true),
  },
  'rate-down': { label: 'help.rateDown', group: 'playback', run: (c) => stepRate(c, -1) },
  'rate-up': { label: 'help.rateUp', group: 'playback', run: (c) => stepRate(c, 1) },
  'toggle-recording': {
    label: 'recording.mode',
    group: 'playback',
    enabled: canRecord,
    checked: (state, ui) => inputLayer(ui.recording, state) === 'recording',
    run: ({ editor, hosts }) => {
      if (canRecord(editor)) hosts.toggleRecording?.();
    },
  },
  'recording-tap': {
    label: 'recording.tap',
    group: 'playback',
    enabled: canRecord,
    run: (context, input?: RecordingInput) => placeMarker(context, false, 'playhead', input),
  },
  'seek-backward': {
    label: 'recording.backward',
    group: 'playback',
    enabled: canRecord,
    run: (context) => seekBy(context, -RECORDING_SEEK_SECONDS),
  },
  'seek-forward': {
    label: 'recording.forward',
    group: 'playback',
    enabled: canRecord,
    run: (context) => seekBy(context, RECORDING_SEEK_SECONDS),
  },
  'seek-backward-fast': {
    label: 'recording.backwardFast',
    group: 'playback',
    enabled: canRecord,
    run: (context) => seekBy(context, -FAST_SEEK_SECONDS),
  },
  'seek-forward-fast': {
    label: 'recording.forwardFast',
    group: 'playback',
    enabled: canRecord,
    run: (context) => seekBy(context, FAST_SEEK_SECONDS),
  },
  'zoom-in': {
    label: 'menu.zoomIn',
    group: 'navigation',
    run: ({ editor }) => editor.zoomAt(zoomAnchor(editor), ZOOM_STEP),
  },
  'zoom-out': {
    label: 'menu.zoomOut',
    group: 'navigation',
    run: ({ editor }) => editor.zoomAt(zoomAnchor(editor), 1 / ZOOM_STEP),
  },
  'zoom-fit': {
    label: 'menu.zoomFit',
    group: 'navigation',
    run: ({ editor }) => editor.zoomToFit(),
  },
  // The scroll commands move the view and leave the cursor. A cursor move centers the view again.
  'scroll-left': {
    label: 'help.scrollLeft',
    group: 'navigation',
    run: ({ editor }) => scrollView(editor, -1),
  },
  'scroll-right': {
    label: 'help.scrollRight',
    group: 'navigation',
    run: ({ editor }) => scrollView(editor, 1),
  },
  'scroll-left-fast': {
    label: 'help.scrollLeftFast',
    group: 'navigation',
    run: ({ editor }) => scrollView(editor, -FAST_STEPS),
  },
  'scroll-right-fast': {
    label: 'help.scrollRightFast',
    group: 'navigation',
    run: ({ editor }) => scrollView(editor, FAST_STEPS),
  },
  'toggle-toolbar-edit': toolbarSwitch('edit', 'menu.toolbarEdit'),
  'toggle-toolbar-timing': toolbarSwitch('timing', 'menu.toolbarTiming'),
  'toggle-toolbar-playback': toolbarSwitch('playback', 'menu.toolbarPlayback'),
  'toggle-toolbar-output': toolbarSwitch('output', 'menu.toolbarOutput'),
  // Locked toolbars have no grips, so a drag cannot move them by accident.
  'lock-toolbars': {
    label: 'menu.lockToolbars',
    group: 'navigation',
    checked: (_state, ui) => ui.toolbarsLocked,
    run: ({ toolbars }) => toolbars.setLocked(!toolbars.layout.locked),
  },
  'customize-toolbars': {
    label: 'menu.customizeToolbars',
    group: 'navigation',
    run: ({ hosts }) => hosts.customizeToolbars?.(),
  },
  'reset-toolbars': {
    label: 'menu.resetToolbars',
    group: 'navigation',
    run: ({ toolbars }) => toolbars.reset(),
  },
  'grid-down': { label: 'help.gridDown', group: 'navigation', run: (c) => stepGrid(c, -1) },
  'grid-up': { label: 'help.gridUp', group: 'navigation', run: (c) => stepGrid(c, 1) },
  'toggle-snap': {
    label: 'chrome.titleSnap',
    group: 'edit',
    checked: (state) => state.snap,
    run: ({ editor }) => {
      editor.snap = !editor.snap;
    },
  },
  'cursor-left-grid': {
    label: 'help.cursorLeftGrid',
    group: 'navigation',
    run: ({ editor }) => editor.moveCursorTo(editor.cursorTick - gridStepTicks(editor.grid)),
  },
  'cursor-right-grid': {
    label: 'help.cursorRightGrid',
    group: 'navigation',
    run: ({ editor }) => editor.moveCursorTo(editor.cursorTick + gridStepTicks(editor.grid)),
  },
  'cursor-left-tick': {
    label: 'help.cursorLeftTick',
    group: 'navigation',
    run: ({ editor }) => editor.moveCursorTo(editor.cursorTick - 1),
  },
  'cursor-right-tick': {
    label: 'help.cursorRightTick',
    group: 'navigation',
    run: ({ editor }) => editor.moveCursorTo(editor.cursorTick + 1),
  },
  'cursor-previous-measure': {
    label: 'help.cursorUpMeasure',
    group: 'navigation',
    run: ({ editor }) => editor.moveCursorTo(editor.cursorTick - MEASURE_TICKS),
  },
  'cursor-next-measure': {
    label: 'help.cursorDownMeasure',
    group: 'navigation',
    run: ({ editor }) => editor.moveCursorTo(editor.cursorTick + MEASURE_TICKS),
  },
  'export-slice': {
    label: 'menu.exportSlice',
    group: 'output',
    enabled: (state) => canExportTrack(state) && hasMarkers(state),
    run: ({ exporter }) => exporter.exportSlice(),
  },
  'export-all': {
    label: 'menu.exportAll',
    group: 'output',
    enabled: canExportAll,
    // With several tracks, the export window chooses which track is cut at which markers.
    run: ({ editor, exporter, hosts }) =>
      editor.document.tracks.length > 1 && hosts.exportSlices
        ? hosts.exportSlices()
        : exporter.exportAll(),
  },
  'copy-bmse': {
    label: 'help.bmseOut',
    group: 'output',
    enabled: hasMarkers,
    run: ({ interop }) => interop.bmseOut(),
  },
  'paste-bmse': {
    label: 'help.bmseIn',
    group: 'output',
    run: ({ interop }) => interop.bmseIn(),
  },
  'clip-number-down': {
    label: 'help.clipNumberDown',
    group: 'output',
    run: (c) => changeClipNumber(c, -1),
  },
  'clip-number-up': {
    label: 'help.clipNumberUp',
    group: 'output',
    run: (c) => changeClipNumber(c, 1),
  },
  'toggle-ff': {
    label: 'help.toggleFf',
    group: 'output',
    checked: (state) => state.useFfNumbering,
    run: ({ editor }) => {
      editor.setOutputOptions({ useFfNumbering: !editor.useFfNumbering });
      editor.setStatus(editor.useFfNumbering ? 'ffNumberingOn' : 'ffNumberingOff');
    },
  },
} satisfies Record<string, CommandDefinition<never>>;

export type AppCommand = keyof typeof COMMANDS;
/**
 * The argument a command declares: the input of `recording-tap`, the steps of undo and redo,
 * or the time of a press for the commands in `PRESS_TIME_COMMANDS`.
 */
export type CommandArgs<C extends AppCommand> = Parameters<(typeof COMMANDS)[C]['run']>[1];
/**
 * Commands that take the time of the key, controller or button press as their argument. During
 * playback, they act where the playhead was at the press: a later event, such as the click
 * when a finger lifts, would act late.
 */
export const PRESS_TIME_COMMANDS: ReadonlySet<AppCommand> = new Set<AppCommand>([
  'place-marker',
  'place-marker-free',
]);
/**
 * Whether the command can run without the input of a key or control press, as toolbar buttons
 * and wheel slots run it. A recording tap needs the pressed recording keys.
 */
export function runsWithoutInput(id: AppCommand): boolean {
  return id !== 'recording-tap';
}
/** `blocked`: a dialog was open. `failed`: the command threw and was reported. */
export type CommandResult = 'done' | 'blocked' | 'failed';

const definitions: Readonly<
  Record<AppCommand, CommandDefinition<RecordingInput | number | undefined>>
> = COMMANDS;
export function isAppCommand(value: unknown): value is AppCommand {
  return typeof value === 'string' && Object.hasOwn(COMMANDS, value);
}
export const APP_COMMANDS: readonly AppCommand[] = Object.keys(COMMANDS).filter(isAppCommand);
export function commandLabel(id: AppCommand): string {
  return definitions[id].label;
}
/** Translates a message key with named values, as the `t` of vue-i18n does. */
type Translate = (key: string, values: Record<string, string>) => string;
/**
 * The label text of a command for menus. A command that acts on a step of the undo history
 * names the step, such as "Undo Move markers".
 */
export function commandText(id: AppCommand, state: CommandState, t: Translate): string {
  const { label, history } = definitions[id];
  const step = history?.step(state);
  return history && step ? t(history.label, { step: t(`history.${step}`, {}) }) : t(label, {});
}
export function commandGroup(id: AppCommand): CommandGroup {
  return definitions[id].group;
}
export function commandEnabled(id: AppCommand, state: CommandState): boolean {
  return definitions[id].enabled?.(state) ?? true;
}
/** Whether the platform has the command. */
export function commandOnPlatform(id: AppCommand, platform: CommandPlatform): boolean {
  const only = definitions[id].platform;
  return only === undefined || only === platform;
}
/** Whether a switching command is on; `null` for a command that does not switch. */
export function commandChecked(id: AppCommand, state: CommandState, ui: CommandUi): boolean | null {
  return definitions[id].checked?.(state, ui) ?? null;
}

export function createCommands(context: CommandContext) {
  const { hosts } = context;
  /** The one execution entry. A dialog blocks every source; failures are reported here. */
  async function run<C extends AppCommand>(id: C, args?: CommandArgs<C>): Promise<CommandResult> {
    if (visibleDialog() || hosts.modalOpen?.()) return 'blocked';
    try {
      await definitions[id].run(context, args);
      return 'done';
    } catch (error: unknown) {
      hosts.report(error);
      return 'failed';
    }
  }
  return { run };
}

/** Zoom keeps the cursor in place while the view shows it, else the middle of the view. */
function zoomAnchor(editor: EditorStore): number {
  const span = editor.viewportWidth / editor.pxPerTick;
  const cursor = editor.cursorTick;
  return cursor >= editor.scrollTick && cursor <= editor.scrollTick + span
    ? cursor
    : editor.scrollTick + span / 2;
}
/** Glides the view by steps of a share of its width. */
function scrollView(editor: EditorStore, steps: number): void {
  editor.glideScrollBy((steps * SCROLL_SHARE * editor.viewportWidth) / editor.pxPerTick);
}

/** Moves the playhead by whole seconds within the playhead audio; the cursor follows it. */
function seekBy({ editor, playback }: CommandContext, seconds: number): void {
  const source = editor.playheadSource,
    base = editor.playheadTimeBase;
  if (!source || !base) return;
  const sample = Math.max(
    0,
    Math.min(source.length, playback.currentSample() + seconds * source.sampleRate),
  );
  playback.seekSample(sample);
  editor.moveCursorTo(sampleToTickNearest(sample, base));
}
function placeMarker(
  { editor, actions, playback, calibration }: CommandContext,
  bypassSnap: boolean,
  position: 'cursor' | 'playhead',
  input: RecordingInput = { keys: [] },
): void {
  // The playhead counts the frames of the playhead track, which plays while the current
  // track is off.
  const source = editor.playheadSource,
    base = editor.playheadTimeBase;
  // Input without a time, such as a menu command, acts at the playhead of now.
  const captured = playback.positionAt(input.time ?? performance.now());
  // During calibration, a tap measures its time from the nearest click and adds no marker.
  // While playback is stopped, no click plays.
  if (calibration.active) {
    if (base && captured && captured.samplesPerMs > 0)
      calibration.record(tapDeviationMs(captured.sample, captured.samplesPerMs, base));
    return;
  }
  if (!editor.track.media || !source || !base) {
    editor.setStatus('loadBeforeBreakPoint', true);
    return;
  }
  if (!captured) return;
  // A tap comes the tap offset later than the sound that it marks. During playback, that
  // time covers fewer samples at a lower rate.
  const sample = Math.max(0, captured.sample - calibration.offsetMs * captured.samplesPerMs);
  const rawTick =
    editor.playing || position === 'playhead'
      ? sampleToTickNearest(sample, base)
      : editor.cursorTick;
  const tick = resolveBreakpointTick(rawTick, editor.snap, gridStepTicks(editor.grid), bypassSnap);
  if (!editor.legalTick(tick)) {
    editor.setStatus('cutBeyondEnd', true);
    return;
  }
  editor.setCursorTick(tick);
  if (!editor.playing && position === 'cursor') playback.seekTick(tick);
  if (actions.setMarker(tick, true, input.keys)) editor.setStatus('breakPointAtTick', { tick });
  else
    editor.setStatus('breakPointAlreadyAtTick', {
      measure: measureNumber(tick),
      tick,
    });
}
function stepRate({ editor, playback }: CommandContext, direction: -1 | 1): void {
  const step = stepPlaybackRate(editor.playbackRate, direction);
  playback.setRate(step.rate);
  editor.setStatus(
    step.clamped ? (direction < 0 ? 'alreadySlowest' : 'alreadyFastest') : 'playbackRate',
    { rate: formatRate(step.rate) },
  );
}
/**
 * Steps the grid to the nearest listed density with finer (1) or coarser (-1) cells. This also
 * applies to a density from recovery data that the list does not hold. At the end of the list,
 * the density stays.
 */
function stepGrid({ editor }: CommandContext, direction: -1 | 1): void {
  const next =
    direction > 0
      ? GRID_DENSITIES.find((density) => density > editor.grid)
      : GRID_DENSITIES.filter((density) => density < editor.grid).at(-1);
  if (next !== undefined) editor.grid = next;
  editor.setStatus('gridPerMeasure', { grid: editor.grid });
}
function changeClipNumber({ editor }: CommandContext, direction: -1 | 1): void {
  editor.setOutputOptions({
    clipStartNumber: Math.max(
      FIELD_RANGES.clipStartNumber.min,
      Math.min(FIELD_RANGES.clipStartNumber.max, editor.clipStartNumber + direction),
    ),
  });
  editor.setStatus('clipStartNumber', { number: editor.clipStartNumber });
}
