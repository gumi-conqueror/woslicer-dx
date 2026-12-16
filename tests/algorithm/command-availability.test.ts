import { describe, expect, it } from 'vitest';
import {
  APP_COMMANDS,
  COMMANDS,
  commandEnabled,
  type AppCommand,
  type CommandState as MenuEditorState,
} from '../../src/commands/commands';

/** The current track; it is the first track `t0` unless another id is given. */
const track = (media: unknown, trackId = 't0', enabled = true) =>
  ({ trackId, media, enabled }) as unknown as MenuEditorState['track'];
const linked = (links: number[]) =>
  ({
    trackId: 't0',
    media: null,
    slicing: { markers: links, links },
  }) as unknown as MenuEditorState['track'];
/** A project with tracks `t0`, `t1`, … that all have the same markers. */
const tracks = (count: number, markers: number[] = []) =>
  ({
    tracks: Array.from({ length: count }, (_, index) => ({
      trackId: `t${index}`,
      slicing: { markers },
    })),
  }) as unknown as MenuEditorState['document'];
const state = (overrides: Partial<MenuEditorState> = {}): MenuEditorState => ({
  track: track(null),
  document: tracks(1),
  source: null,
  playheadSource: null,
  ticks: [],
  selectedTicks: [],
  canUndo: false,
  canRedo: false,
  undoSteps: [],
  redoSteps: [],
  sharedMarkers: false,
  useFfNumbering: false,
  snap: true,
  followPlayhead: true,
  playing: false,
  ...overrides,
});
const audio = { name: 'a' } as unknown as MenuEditorState['source'];
/** The current track has its audio, which also drives the playhead. */
const withSource = state({ track: track({}), source: audio, playheadSource: audio, ticks: [12] });
/** The current track is off; another track drives the playhead. */
const offTrack = state({ track: track({}, 't0', false), playheadSource: audio, ticks: [12] });
const busy = state({ ticks: [12], selectedTicks: [12], track: track({}) });

const table: ReadonlyArray<readonly [AppCommand, MenuEditorState, boolean]> = [
  // A command without a rule is always available.
  ['save-project', busy, true],
  ['toggle-track-enabled', offTrack, true],
  // Recording and calibration need audio.
  ['toggle-recording', state(), false],
  ['toggle-recording', withSource, true],
  ['calibrate', state(), false],
  ['calibrate', withSource, true],
  // Calibration plays the audio of the playhead, also while the current track is off.
  ['calibrate', offTrack, true],
  // Relink needs audio on the track. A track that is off does not read its file.
  ['relink-audio', offTrack, false],
  ['relink-audio', state(), false],
  ['relink-audio', busy, true],
  // Exports need a decoded source and at least one cut.
  ['export-slice', state(), false],
  ['export-slice', state({ source: { name: 'a' } as unknown as MenuEditorState['source'] }), false],
  ['export-slice', withSource, true],
  ['export-all', withSource, true],
  // Several tracks open the export window: markers on any track are enough.
  ['export-all', state({ document: tracks(2) }), false],
  ['export-all', state({ document: tracks(2, [12]) }), true],
  // History availability mirrors the editor.
  ['undo', state({ canUndo: true }), true],
  ['undo', withSource, false],
  ['redo', state({ canRedo: true }), true],
  // Selection helpers need markers.
  ['select-all', withSource, true],
  ['select-all', state(), false],
  // Copy and cut take the selection.
  ['copy-selection', withSource, false],
  ['copy-selection', busy, true],
  ['clear-markers', withSource, true],
  ['clear-markers', state(), false],
  ['cut-selection', state({ ticks: [12], selectedTicks: [12] }), true],
  ['cut-selection', state(), false],
  // Delete, quantize and the moves of the selection take the selection too.
  ['delete-selection', withSource, false],
  ['delete-selection', busy, true],
  ['quantize-selection', state(), false],
  ['quantize-selection', busy, true],
  ['move-selection-earlier-grid', withSource, false],
  ['move-selection-later-grid', busy, true],
  ['move-selection-earlier-tick', busy, true],
  ['move-selection-later-tick', withSource, false],
  // Playback, recording and marker placement need audio. While the current track is off, the
  // other tracks play, and recording places markers on the current track.
  ['play-pause', state(), false],
  ['play-pause', withSource, true],
  ['play-pause', offTrack, true],
  ['recording-tap', offTrack, true],
  ['place-marker', offTrack, true],
  // A track without a file takes no markers from recording.
  ['place-marker', state({ playheadSource: audio }), false],
  ['stop', state(), false],
  ['stop', withSource, true],
  ['preview', state(), false],
  ['preview-previous', withSource, true],
  ['seek-backward', withSource, true],
  ['recording-tap', withSource, true],
  ['seek-forward', state(), false],
  ['seek-backward-fast', state(), false],
  ['seek-forward-fast', withSource, true],
  ['place-marker', state(), false],
  ['place-marker-free', withSource, true],
  // Marker-wide edits need markers.
  ['shift-markers-earlier', state(), false],
  ['shift-markers-later', withSource, true],
  ['copy-bmse', state(), false],
  ['measure-copy', state(), false],
  ['measure-cut', withSource, true],
  // A track without audio shows no name.
  ['rename-track', state(), false],
  ['rename-track', busy, true],
  // One track cannot move, and there is no other track to select.
  ['move-track-up', state(), false],
  ['move-track-down', state(), false],
  ['previous-track', state(), false],
  ['next-track', state(), false],
  // The first of two tracks goes down only, the last one up only.
  ['next-track', state({ document: tracks(2) }), true],
  ['move-track-down', state({ document: tracks(2) }), true],
  ['previous-track', state({ document: tracks(2) }), false],
  ['previous-track', state({ document: tracks(2), track: track(null, 't1') }), true],
  ['move-track-up', state({ document: tracks(2), track: track(null, 't1') }), true],
  ['next-track', state({ document: tracks(2), track: track(null, 't1') }), false],
  // A project keeps at least one track.
  ['remove-track', state(), false],
  ['remove-track', state({ document: tracks(2) }), true],
  // Links need markers and another track; unlinking needs linked markers.
  ['link-markers-all-tracks', withSource, false],
  ['link-markers-all-tracks', state({ ticks: [12], document: tracks(2) }), true],
  ['relink-markers', state({ document: tracks(2) }), false],
  ['relink-markers', state({ ticks: [12], document: tracks(2) }), true],
  ['unlink-markers', state({ track: linked([]) }), false],
  ['unlink-markers', state({ track: linked([12]) }), true],
];

describe('command availability rules', () => {
  it('covers every command that has a rule', () => {
    const ids = new Set(table.map(([id]) => id));
    for (const id of APP_COMMANDS)
      if ('enabled' in COMMANDS[id]) expect(ids.has(id), id).toBe(true);
  });
  it.each(table)('enables %s per the shared rule', (id, editorState, expected) => {
    expect(commandEnabled(id, editorState)).toBe(expected);
  });
});
