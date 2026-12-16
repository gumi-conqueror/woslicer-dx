import { expect, it } from 'vitest';
import { audioFile, createTestApp as setup } from '../support/app';

it('keeps playback properties in document history with one transaction per change', () => {
  const { editor, actions } = setup();
  editor.setDocumentOptions({ bpm: 160, fadeoutMs: 40 });
  editor.setVolume(0.2);
  expect(editor.isDirty).toBe(true);
  expect(actions.undo()).toBe(true);
  expect(editor.doc.bpm).toBe(160);
  expect(editor.doc.fadeoutMs).toBe(40);
  expect(editor.volume).toBeCloseTo(Math.pow(10, -10 / 20), 12);
  actions.undo();
  expect(editor.doc.bpm).toBe(120);
  expect(editor.doc.fadeoutMs).toBe(0);
});

it('stops at the start by command and switches snap and follow by command', async () => {
  const f = setup();
  await f.workspace.loadAudio(audioFile());
  f.editor.viewportWidth = 600;
  f.playback.seekSample(24000);
  f.editor.setScrollTick(48);
  await f.run('stop');
  expect(f.editor.playheadSample).toBe(0);
  // The view follows the playhead, so it shows the start.
  expect(f.editor.scrollTick).toBe(0);
  await f.run('toggle-follow-playhead');
  expect(f.editor.followPlayhead).toBe(false);
  f.playback.seekSample(24000);
  f.editor.setScrollTick(48);
  await f.run('stop');
  expect(f.editor.playheadSample).toBe(0);
  expect(f.editor.scrollTick).toBe(48);
  // Without snap, a new marker stays on the cursor tick instead of the grid.
  await f.run('toggle-snap');
  expect(f.editor.snap).toBe(false);
  f.editor.setCursorTick(13);
  await f.run('place-marker');
  expect(f.editor.ticks).toEqual([13]);
  // These switches change the view only, so there is nothing to undo.
  await f.run('toggle-snap');
  expect(f.editor.snap).toBe(true);
  expect(f.editor.undoSteps).toEqual(['addMarkers']);
});
