import { expect, it, onTestFinished, vi } from 'vitest';
import { createTestApp as setup } from '../support/app';
import { restoredSession as parseEditorSession } from '../support/app';
import { point } from '../support/timeline';
import { createEmptyProject, encodeProject } from '../../src/project/codec';
import { createTimelineGestures } from '../../src/timeline/gestures';
import { handleKeyDown } from '../../src/input/keyboard';

/**
 * A test app with a marker at tick 0, one CSS pixel per tick and timeline gestures. The
 * recovery data holds the marker. Fake timers run the recovery writes, and the gestures and the
 * fake timers end with the test.
 */
async function paintFixture() {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const f = setup();
  f.editor.pxPerTick = 1;
  f.actions.setMarker(0);
  const gestures = createTimelineGestures(f.editor);
  onTestFinished(() => gestures.dispose());
  await f.workspace.flushSession();
  return { f, gestures };
}

it('cancels an active paint gesture when the project is replaced mid-stroke', async () => {
  const { f, gestures } = await paintFixture();
  gestures.begin(point(48));
  gestures.move(point(120));
  expect(f.editor.previewTicks).not.toBeNull();
  f.opened = {
    name: 'empty.wosdx',
    reference: null,
    bytes: encodeProject(createEmptyProject('replacement')),
  };
  await f.workspace.openProject();
  expect(f.editor.previewTicks).toBeNull();
  gestures.end(point(120));
  expect(f.editor.document.projectId).toBe('replacement');
  expect(f.editor.ticks).toEqual([]);
  expect(f.editor.canUndo).toBe(false);
});

it.each([false, true])(
  'cancels a paint draft before a real keyboard command (undo=%s)',
  async (ctrlKey) => {
    const { f, gestures } = await paintFixture();
    gestures.begin(point(48));
    gestures.move(point(120));
    f.editor.setCursorTick(200);
    const event = new KeyboardEvent('keydown', { key: 'z', ctrlKey, cancelable: true });
    handleKeyDown(event, 'edit', f.commands);
    await Promise.resolve();
    expect(event.defaultPrevented).toBe(true);
    expect(f.editor.previewTicks).toBeNull();
    gestures.end(point(120));
    expect(f.editor.ticks).toEqual(ctrlKey ? [] : [0, 200]);
    if (ctrlKey) {
      f.actions.redo();
      expect(f.editor.ticks).toEqual([0]);
    } else {
      f.actions.undo();
      expect(f.editor.ticks).toEqual([0]);
    }
  },
);

it('autosaves only committed cuts while a pointer stroke remains active', async () => {
  const { f, gestures } = await paintFixture();
  const revision = f.editor.docRevision;
  gestures.begin(point(48));
  gestures.move(point(120));
  expect(f.editor.previewTicks).toEqual([0, 48, 72, 96, 120]);
  await vi.advanceTimersByTimeAsync(650);
  expect(parseEditorSession(f.session)?.project.tracks[0].slicing.markers).toEqual([0]);
  expect(f.editor.docRevision).toBe(revision);
  gestures.cancel();
  await f.workspace.flushSession();
  expect(parseEditorSession(f.session)?.project.tracks[0].slicing.markers).toEqual([0]);
  f.actions.undo();
  expect(f.editor.ticks).toEqual([]);
  expect(f.editor.canUndo).toBe(false);
});
