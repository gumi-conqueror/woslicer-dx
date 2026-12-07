import { expect, it, vi } from 'vitest';
import { createTestApp as setup, audioFile } from '../support/app';

type App = ReturnType<typeof setup>;

/** A kick track of one second and a snare track of half a second; the snare is current. */
async function twoTracks() {
  const f = setup();
  const kick = { ...audioFile('kick.wav'), absolutePath: 'C:\\Audio\\kick.wav' };
  const snare = { ...audioFile('snare.wav', 24000), absolutePath: 'C:\\Audio\\snare.wav' };
  await f.workspace.loadAudio(kick);
  f.opened = snare;
  await f.run('add-track');
  const [kickId = '', snareId = ''] = f.editor.document.tracks.map((track) => track.trackId);
  return { f, kick, snare, kickId, snareId };
}
/** The frames of the audio that a track holds, or null when it holds none. */
const framesOf = (f: App, trackId: string) =>
  f.editor.sessions.get(trackId)?.source?.length ?? null;

it('switches a track off to release its audio, and on to read its file again', async () => {
  const { f } = await twoTracks();
  await f.run('toggle-track-enabled');
  expect(f.editor.track.enabled).toBe(false);
  expect(f.editor.source).toBeNull();
  // Undo switches the track on and reads its file again; redo releases the audio again.
  await f.run('undo');
  expect(f.editor.track.enabled).toBe(true);
  await vi.waitFor(() => expect(f.editor.source?.length).toBe(24000));
  await f.run('redo');
  expect(f.editor.source).toBeNull();
  await f.run('toggle-track-enabled');
  await vi.waitFor(() => expect(f.editor.source?.length).toBe(24000));
});

it('reads the files of several tracks that are switched on together, one after another', async () => {
  const { f, kickId, snareId } = await twoTracks();
  f.workspace.switchTrack(kickId, false);
  f.workspace.switchTrack(snareId, false);
  await vi.waitFor(() => expect([framesOf(f, kickId), framesOf(f, snareId)]).toEqual([null, null]));
  // Two undo steps switch both tracks on. The second read does not stop the first one.
  await f.run('undo');
  await f.run('undo');
  await vi.waitFor(() =>
    expect([framesOf(f, kickId), framesOf(f, snareId)]).toEqual([48000, 24000]),
  );
});

it('opens a project without reading the files of the tracks that are off', async () => {
  const { f, kick, snare } = await twoTracks();
  await f.run('toggle-track-enabled');
  await f.workspace.saveProject();
  const saved = f.saved[0];
  if (!saved) throw new Error('Missing saved project');
  const [kickMedia, snareMedia] = f.editor.document.tracks.map((track) => track.media?.mediaId);
  const files = new Map([
    [kickMedia, kick],
    [snareMedia, snare],
  ]);
  const opened = setup();
  opened.opened = { ...saved, reference: 'project-grant' };
  const find = vi
    .spyOn(opened.platform, 'openProjectMedia')
    .mockImplementation((_project, mediaId) => Promise.resolve(files.get(mediaId) ?? null));
  await opened.workspace.openProject();
  const [kickId = '', snareId = ''] = opened.editor.document.tracks.map((track) => track.trackId);
  expect(find.mock.calls).toEqual([['project-grant', kickMedia]]);
  expect(framesOf(opened, kickId)).toBe(48000);
  expect(framesOf(opened, snareId)).toBeNull();
  // Switching the track on finds its file next to the project.
  opened.workspace.switchTrack(snareId, true);
  await vi.waitFor(() => expect(framesOf(opened, snareId)).toBe(24000));
  expect(find).toHaveBeenLastCalledWith('project-grant', snareMedia);
});

it('restores recovery data without reading the files of the tracks that are off', async () => {
  const { f, kick, snare, snareId } = await twoTracks();
  await f.run('toggle-track-enabled');
  await f.workspace.flushSession();
  const restored = setup();
  restored.session = f.session;
  restored.opened = [kick, snare];
  const reopen = vi.spyOn(restored.platform, 'reopenFile');
  await restored.workspace.restoreSession();
  expect(reopen.mock.calls).toEqual([[kick.reference]]);
  expect(framesOf(restored, snareId)).toBeNull();
  restored.workspace.switchTrack(snareId, true);
  await vi.waitFor(() => expect(framesOf(restored, snareId)).toBe(24000));
});

it('asks for a relink when a track is switched on and the browser cannot open its file', async () => {
  const f = setup();
  await f.workspace.loadAudio(audioFile('kick.wav'));
  await f.workspace.saveProject();
  const saved = f.saved[0];
  if (!saved) throw new Error('Missing saved project');
  const opened = setup();
  opened.opened = { ...saved, reference: null };
  await opened.workspace.openProject();
  await opened.run('toggle-track-enabled');
  await opened.run('toggle-track-enabled');
  expect(opened.editor.status.segments[0]?.key).toBe('relinkToRead');
  expect(opened.editor.isError).toBe(true);
  opened.opened = audioFile('kick.wav');
  await opened.run('relink-audio');
  expect(opened.editor.source?.length).toBe(48000);
});

it('keeps the markers of a track that is off inside its recorded audio length', async () => {
  const f = setup();
  await f.workspace.loadAudio(audioFile('kick.wav'));
  f.editor.setDocumentOptions({ bpm: 120 });
  await f.run('toggle-track-enabled');
  expect(f.editor.source).toBeNull();
  // One second at 48 kHz and 120 BPM: the audio ends at tick 96, also while it is not loaded.
  expect(f.actions.setMarker(90)).toBe(true);
  expect(f.actions.setMarker(100)).toBe(false);
  expect(f.editor.status.segments[0]?.key).toBe('cutBeyondEnd');
});
