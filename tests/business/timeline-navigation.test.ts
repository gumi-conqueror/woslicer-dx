import { expect, it, vi } from 'vitest';
import { createTestApp as setup, audioFile } from '../support/app';

it('keeps the cursor in the middle of the view when keys or a controller move it', async () => {
  const f = setup();
  f.editor.setDocumentOptions({ shift: 0 });
  // Two seconds at 120 BPM and a Shift of 0: 192 ticks of audio and a 384-tick timeline.
  await f.workspace.loadAudio(audioFile('kick.wav', 96000));
  f.editor.viewportWidth = 600;
  f.editor.pxPerTick = 6;
  // The view is 100 ticks wide, so the cursor at tick 192 puts the view at tick 142.
  // The view glides there over a few frames.
  await f.run('cursor-next-measure');
  expect(f.editor.cursorTick).toBe(192);
  expect(f.editor.scrollTick).toBeLessThan(142);
  await vi.waitFor(() => expect(f.editor.scrollTick).toBe(142));
  // At the start of the timeline the view cannot center the cursor and stays at 0.
  await f.run('cursor-previous-measure');
  await vi.waitFor(() => expect(f.editor.scrollTick).toBe(0));
  // A pointer click sets the cursor without scrolling.
  f.editor.setCursorTick(300);
  expect(f.editor.scrollTick).toBe(0);
  // Held moves stop at the end of the 384-tick timeline.
  for (let step = 0; step < 10; step++) await f.run('cursor-next-measure');
  expect(f.editor.cursorTick).toBe(384);
});

it('steps the grid one listed density at a time and stops at the ends of the list', async () => {
  const f = setup();
  f.editor.grid = 8;
  await f.run('grid-up');
  expect(f.editor.grid).toBe(12);
  await f.run('grid-down');
  await f.run('grid-down');
  expect(f.editor.grid).toBe(6);
  // The list goes from 1 to 32 cells per measure.
  f.editor.grid = 32;
  await f.run('grid-up');
  expect(f.editor.grid).toBe(32);
  f.editor.grid = 1;
  await f.run('grid-down');
  expect(f.editor.grid).toBe(1);
});

it('steps a grid density that the list does not hold to the nearest listed density', async () => {
  const f = setup();
  // Recovery data can restore any density that divides the measure, such as 3 and 48.
  f.editor.grid = 3;
  await f.run('grid-up');
  expect(f.editor.grid).toBe(4);
  f.editor.grid = 3;
  await f.run('grid-down');
  expect(f.editor.grid).toBe(2);
  // No listed density is finer than 48.
  f.editor.grid = 48;
  await f.run('grid-up');
  expect(f.editor.grid).toBe(48);
  await f.run('grid-down');
  expect(f.editor.grid).toBe(32);
});

it('sizes a loading track against the timeline that the project will have with it', async () => {
  const f = setup();
  // An empty project: a first track of 2880 ticks makes a 3072-tick timeline, not 64 measures.
  expect(f.editor.timelineLength({ trackId: f.editor.track.trackId, ticks: 2880 })).toBe(3072);
  // With 192 ticks of audio and a Shift of 0, a new 96-tick track keeps the 384-tick timeline.
  f.editor.setDocumentOptions({ shift: 0 });
  await f.workspace.loadAudio(audioFile('kick.wav', 96000));
  expect(f.editor.timelineLength({ trackId: 'loading', ticks: 96 })).toBe(384);
  expect(f.editor.timelineLength({ trackId: 'loading', ticks: 480 })).toBe(672);
});
