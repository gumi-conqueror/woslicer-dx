import fc from 'fast-check';
import { expect, it } from 'vitest';
import { decodeProject, encodeProject, parseProject } from '../../src/project/codec';
import type { ProjectFile } from '../../src/project/schema';
import { SESSION_VERSION } from '../../src/workspace/session';
import { createTestApp, restoredSession } from '../support/app';
import { damaged, projectArbitrary } from '../support/project';

/**
 * Recovery data as the app writes it, with the last files of some tracks and the selected
 * markers of the current track. Without a current track, the first track is current.
 */
const record = projectArbitrary.chain((project) => {
  const trackIds = project.tracks.map(({ trackId }) => trackId);
  return fc.option(fc.constantFrom(...trackIds), { nil: null }).chain((currentTrackId) => {
    const current =
      project.tracks.find(({ trackId }) => trackId === currentTrackId) ?? project.tracks[0];
    const markers = [...(current?.slicing.markers ?? [])].sort((a, b) => a - b);
    return fc.record({
      version: fc.constant(SESSION_VERSION),
      dirty: fc.boolean(),
      project: fc.constant(project),
      currentTrackId: fc.constant(currentTrackId),
      files: fc.dictionary(
        fc.constantFrom(...trackIds),
        fc.record({ reference: fc.string({ minLength: 1 }), name: fc.string() }),
      ),
      state: fc
        .subarray(markers)
        .map((selectedTicks) => ({ view: { selectedTicks }, calibration: {} })),
    });
  });
});

/** A record with one damaged value outside its project. */
const damagedFields = record.chain(({ project, ...fields }) =>
  damaged(fc.constant(fields)).map((value) => ({ ...(value as object), project })),
);

/** A record that another version of the app wrote, such as a version before 2.0. */
const otherVersion = record.chain((value) =>
  fc
    .integer({ min: 0, max: 99 })
    .filter((version) => version !== SESSION_VERSION)
    .map((version) => ({ ...value, version })),
);

/** Stored recovery data: a record, a damaged record or any other JSON value. */
const stored = fc.oneof(
  record.map((value) => ({ value, intact: true })),
  fc
    .oneof(fc.jsonValue(), damaged(record), damagedFields, otherVersion)
    .map((value) => ({ value, intact: false })),
);

it('restores stored recovery data as a valid project, or reports it and keeps it unchanged', async () => {
  await fc.assert(
    fc.asyncProperty(stored, async ({ value, intact }) => {
      const f = createTestApp();
      f.session = value;
      await f.workspace.restoreSession();
      const status = f.editor.status.segments[0]?.key;
      expect(status).not.toBe('sessionRecoverReadFailed');
      const unusable = status === 'sessionRecoverUnusable';
      // Data of another version, such as data from before 2.0, is not restored.
      if (value !== null && (value as { version?: unknown }).version !== SESSION_VERSION)
        expect(unusable).toBe(true);
      if (intact) {
        // The app restores every record that it writes.
        const { project, currentTrackId, dirty, state } = value as {
          project: ProjectFile;
          currentTrackId: string | null;
          dirty: boolean;
          state: { view: { selectedTicks: number[] } };
        };
        expect(unusable).toBe(false);
        expect(f.editor.document).toEqual(parseProject(project));
        expect(f.editor.track.trackId).toBe(currentTrackId ?? project.tracks[0]?.trackId);
        expect(f.editor.isDirty).toBe(dirty);
        // The selected markers come back on any current track, not only on the first one.
        expect(f.editor.selectedTicks).toEqual(state.view.selectedTicks);
      }
      // The restored document saves and reads back unchanged.
      expect(decodeProject(encodeProject(f.editor.document))).toEqual(f.editor.document);

      // After an edit, unusable data stays as it is, and any other data is replaced.
      expect(await f.run('toggle-marker')).toBe('done');
      await f.workspace.flushSession();
      if (unusable) expect(f.session).toBe(value);
      else expect(restoredSession(f.session)?.project).toEqual(f.editor.document);
    }),
    { numRuns: 200 },
  );
});
