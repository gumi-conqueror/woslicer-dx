import fc from 'fast-check';
import { expect, it } from 'vitest';
import type { AppCommand } from '../../src/commands/commands';
import { GRID_DENSITIES } from '../../src/core/gridlines';
import { MAX_TICKS } from '../../src/core/timebase';
import { decodeProject } from '../../src/project/codec';
import { groupMoveDelta, moveMarkers } from '../../src/slicing/editor-actions';
import type { EditorSession } from '../../src/workspace/session';
import { audioFile, createTestApp } from '../support/app';
import { numberIn } from '../support/project';

/** Commands that add, remove, select or move markers. */
const MARKER_COMMANDS: readonly AppCommand[] = [
  'undo',
  'redo',
  'toggle-marker',
  'place-marker',
  'place-marker-free',
  'recording-tap',
  'clear-markers',
  'select-all',
  'clear-selection',
  'copy-selection',
  'cut-selection',
  'paste-selection',
  'measure-copy',
  'measure-cut',
  'measure-paste',
  'shift-markers-earlier',
  'shift-markers-later',
  'delete-selection',
  'quantize-selection',
  'move-selection-earlier-grid',
  'move-selection-later-grid',
  'move-selection-earlier-tick',
  'move-selection-later-tick',
  'copy-bmse',
  'paste-bmse',
];
/** Commands that change tracks, links and output settings, or save the project. */
const TRACK_COMMANDS: readonly AppCommand[] = [
  'add-track',
  'remove-track',
  'previous-track',
  'next-track',
  'move-track-up',
  'move-track-down',
  'toggle-track-mute',
  'toggle-track-solo',
  'toggle-track-collapse',
  'toggle-track-enabled',
  'link-markers-all-tracks',
  'unlink-markers',
  'relink-markers',
  'toggle-shared-markers',
  'clip-number-down',
  'clip-number-up',
  'toggle-ff',
  'rate-down',
  'rate-up',
  'save-project',
];
/** Commands that move the cursor and the view, or change the grid and snapping. */
const VIEW_COMMANDS: readonly AppCommand[] = [
  'cursor-left-tick',
  'cursor-right-tick',
  'cursor-left-grid',
  'cursor-right-grid',
  'cursor-previous-measure',
  'cursor-next-measure',
  'seek-backward',
  'seek-forward',
  'seek-backward-fast',
  'seek-forward-fast',
  'scroll-left',
  'scroll-right',
  'scroll-left-fast',
  'scroll-right-fast',
  'toggle-follow-playhead',
  'toggle-snap',
  'grid-down',
  'grid-up',
  'zoom-in',
  'zoom-out',
  'zoom-fit',
];

/**
 * One user action: a command, or an input of the timeline and the panels. A position
 * `at` is a fraction of the timeline length.
 */
type Action =
  | { kind: 'command'; id: AppCommand; times: number }
  | { kind: 'click'; at: number; mark: boolean }
  | { kind: 'box-select'; from: number; to: number }
  | { kind: 'drag'; pick: number; delta: number }
  | { kind: 'wheel'; at: number; factor: number }
  | { kind: 'scroll'; at: number }
  | { kind: 'shift'; ticks: number }
  | { kind: 'undo-redo' };

const command = (ids: readonly AppCommand[], times: fc.Arbitrary<number> = fc.constant(1)) =>
  fc.record({ kind: fc.constant('command' as const), id: fc.constantFrom(...ids), times });
// Positions spread over the whole timeline; a double generator gives mostly 0 and 1.
const fraction = fc.nat({ max: 10_000 }).map((step) => step / 10_000);
const action: fc.Arbitrary<Action> = fc.oneof(
  { weight: 6, arbitrary: command(MARKER_COMMANDS) },
  { weight: 3, arbitrary: command(TRACK_COMMANDS) },
  { weight: 1, arbitrary: command(['add-track']) },
  // A held key repeats its command, up to the ends of the timeline and of the grid ladder.
  { weight: 3, arbitrary: command(VIEW_COMMANDS, fc.integer({ min: 1, max: 12 })) },
  {
    weight: 6,
    arbitrary: fc.record({ kind: fc.constant('click'), at: fraction, mark: fc.boolean() }),
  },
  {
    weight: 3,
    arbitrary: fc.record({ kind: fc.constant('box-select'), from: fraction, to: fraction }),
  },
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant('drag'),
      pick: fc.nat(),
      delta: fc.integer({ min: -MAX_TICKS, max: MAX_TICKS }),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant('wheel'),
      at: fraction,
      factor: fc.double({ min: 0.05, max: 20, noNaN: true }),
    }),
  },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('scroll'), at: fraction }) },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant('shift'),
      ticks: numberIn({ min: -400, max: 400 }),
    }),
  },
  { weight: 2, arbitrary: fc.constant({ kind: 'undo-redo' as const }) },
);

type TestApp = ReturnType<typeof createTestApp>;

/** Runs an action as the menus, the keys and the pointer gestures of the timeline do. */
async function perform(f: TestApp, action: Action): Promise<void> {
  const { editor } = f;
  const tickAt = (at: number) => Math.round(at * editor.timelineTicks);
  switch (action.kind) {
    case 'command': {
      for (let time = 0; time < action.times; time++) expect(await f.run(action.id)).toBe('done');
      // A saved project reads back as the document.
      const saved = f.saved.at(-1);
      if (action.id === 'save-project' && saved)
        expect(decodeProject(saved.bytes)).toEqual(editor.document);
      return;
    }
    case 'click':
      // A click moves the cursor, and the marker key can then toggle a marker there.
      editor.setCursorTick(editor.snapTick(tickAt(action.at)));
      if (action.mark) expect(await f.run('toggle-marker')).toBe('done');
      return;
    case 'box-select': {
      const first = tickAt(Math.min(action.from, action.to)),
        last = tickAt(Math.max(action.from, action.to));
      editor.setSelection(first, last);
      editor.setSelectedTicks(editor.ticks.filter((tick) => tick >= first && tick <= last));
      return;
    }
    case 'drag': {
      // Dragging a marker moves the selection when the marker is selected, or the marker alone.
      const hit = editor.ticks[action.pick % editor.ticks.length];
      if (hit === undefined) return;
      const ticks = editor.selectedTicks.includes(hit) ? [...editor.selectedTicks] : [hit];
      editor.setSelectedTicks(ticks);
      editor.setSelection(null, null);
      moveMarkers(editor, ticks, groupMoveDelta(editor, ticks, action.delta));
      return;
    }
    case 'wheel':
      editor.zoomAt(tickAt(action.at), action.factor);
      return;
    case 'scroll':
      editor.setScrollTick(tickAt(action.at));
      return;
    case 'shift':
      editor.setDocumentOptions({ shift: action.ticks });
      return;
    case 'undo-redo': {
      const document = editor.document;
      if (editor.canUndo) {
        await f.run('undo');
        await f.run('redo');
        expect(editor.document).toEqual(document);
      }
      if (editor.canRedo) {
        await f.run('redo');
        await f.run('undo');
        expect(editor.document).toEqual(document);
      }
      return;
    }
  }
}

/** The editor state that every action keeps. */
function expectConsistent({ editor }: TestApp): void {
  for (const { slicing } of editor.document.tracks) {
    // Markers are whole ticks of the marker map, in order, each once.
    const { markers } = slicing;
    expect(
      markers.every(
        (tick, index) =>
          Number.isInteger(tick) &&
          tick >= 0 &&
          tick < MAX_TICKS &&
          (index === 0 || tick > (markers[index - 1] ?? tick)),
      ),
    ).toBe(true);
  }
  // The selection holds markers of the current track only.
  expect(editor.selectedTicks.filter((tick) => !editor.ticks.includes(tick))).toEqual([]);
  // The cursor stays on the timeline.
  expect(Number.isInteger(editor.cursorTick)).toBe(true);
  expect(editor.cursorTick).toBeGreaterThanOrEqual(0);
  expect(editor.cursorTick).toBeLessThanOrEqual(editor.timelineTicks);
  // The Grid box lists the grid, and the zoom is a positive scale.
  expect(GRID_DENSITIES).toContain(editor.grid);
  expect(editor.pxPerTick).toBeGreaterThan(0);
  expect(editor.pxPerTick).toBeLessThan(Infinity);
}

it('keeps markers, selection, cursor, grid and zoom valid through any actions, and recovers them', async () => {
  const scenario = fc.record({
    // Without audio, markers and the timeline can reach far.
    audioFrames: fc.option(fc.integer({ min: 1, max: 96_000 }), { nil: null, freq: 2 }),
    stemFrames: fc.integer({ min: 1, max: 96_000 }),
    viewportWidth: fc.integer({ min: 0, max: 2000 }),
    sharedMarkers: fc.boolean(),
    // The user first places markers, then acts.
    marks: fc.array(fraction, { maxLength: 16, size: 'max' }),
    actions: fc.array(action, { minLength: 1, maxLength: 40, size: 'max' }),
  });
  await fc.assert(
    fc.asyncProperty(
      scenario,
      async ({ audioFrames, stemFrames, viewportWidth, sharedMarkers, marks, actions }) => {
        const f = createTestApp();
        if (audioFrames !== null) await f.workspace.loadAudio(audioFile('song.wav', audioFrames));
        // Add track opens this file, and the timeline view reports its width.
        f.opened = audioFile('stem.wav', stemFrames);
        f.editor.viewportWidth = viewportWidth;
        let start = f.editor.document;
        // New markers go to every track until the user turns that off.
        if (!sharedMarkers) expect(await f.run('toggle-shared-markers')).toBe('done');
        expectConsistent(f);
        const marking = marks.map((at): Action => ({ kind: 'click', at, mark: true }));
        for (const next of [...marking, ...actions]) {
          await perform(f, next);
          expectConsistent(f);
          if (!f.editor.canUndo) start = f.editor.document;
        }

        // Recovery data restores the document, the current track and every editor value it holds.
        await f.workspace.flushSession();
        const written = f.session as EditorSession | null;
        if (written !== null) {
          const restored = createTestApp();
          restored.session = JSON.parse(JSON.stringify(written)) as unknown;
          await restored.workspace.restoreSession();
          expect(restored.editor.document).toEqual(written.project);
          expect(restored.editor.track.trackId).toBe(written.currentTrackId);
          expect(restored.editor.isDirty).toBe(written.dirty);
          for (const values of Object.values(written.state))
            for (const [field, value] of Object.entries(values))
              expect([field, Reflect.get(restored.editor, field)]).toEqual([field, value]);
          expectConsistent(restored);
        }

        // Undoing every edit gives the document before them; redoing them gives the last one
        // again. All steps at once, as the list of the undo history takes them, go to the same
        // documents as one step at a time.
        const last = f.editor.document;
        let undone = 0;
        for (; f.editor.canUndo; undone++) await f.run('undo');
        expect(f.editor.document).toEqual(start);
        await f.run('redo', undone);
        expect(f.editor.document).toEqual(last);
        await f.run('undo', undone);
        expect(f.editor.document).toEqual(start);
        for (let step = 0; step < undone; step++) await f.run('redo');
        expect(f.editor.document).toEqual(last);
      },
    ),
    { numRuns: 100 },
  );
});
