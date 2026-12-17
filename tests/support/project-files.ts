import type { ChosenFile } from '../../src/platform/contracts';
import { createTestApp } from './app';

/**
 * Saves the project of `f` and gives a new app that opens it with the project grant of the
 * desktop host. The host finds the file of each track next to the project: `files` are these
 * files, in track order. `createEngine` makes the audio engines of the new app.
 */
export async function appWithSavedProject(
  f: ReturnType<typeof createTestApp>,
  files: readonly ChosenFile[],
  createEngine?: Parameters<typeof createTestApp>[0],
) {
  await f.workspace.saveProject();
  const saved = f.saved[0];
  if (!saved) throw new Error('Missing saved project');
  const media = new Map(
    f.editor.document.tracks.map((track, index) => [track.media?.mediaId, files[index]]),
  );
  const opened = createTestApp(createEngine);
  opened.opened = { ...saved, reference: 'project-grant' };
  opened.platform.openProjectMedia = (_project, mediaId) =>
    Promise.resolve(media.get(mediaId) ?? null);
  return opened;
}
