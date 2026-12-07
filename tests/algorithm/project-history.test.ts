import { describe, expect, it } from 'vitest';
import { ProjectEditor } from '../../src/project/editor';
import { singleTrackProject } from '../support/project';

function editor(): ProjectEditor {
  return new ProjectEditor(singleTrackProject());
}

describe('atomic project transactions', () => {
  it('prevents writes through committed snapshots and detaches drafts retained by a caller', () => {
    const project = editor();
    const before = project.document;
    expect(Reflect.set(before.timing, 'bpm', 240)).toBe(false);
    expect(Reflect.set(before.tracks[0].slicing.markers, '0', 12)).toBe(false);
    const { value: retained } = project.transact('bpm', (draft) => {
      draft.timing.bpm = 150;
      return draft;
    });
    retained.timing.bpm = 200;
    retained.tracks[0].slicing.markers.push(30);
    expect(project.document.timing.bpm).toBe(150);
    expect(project.document.tracks[0].slicing.markers).toEqual([]);
    project.undo();
    expect(project.document).toEqual(before);
    project.redo();
    expect(project.document.timing.bpm).toBe(150);
    expect(Reflect.set(project.document.tracks[0].output, 'baseName', 'bypassed')).toBe(false);
  });
  it('commits one atomic operation for slicing parameters and markers and undoes them together', () => {
    const project = editor();
    const result = project.transact('bpm', (document) => {
      document.timing.bpm = 140;
      document.tracks[0].slicing.markers = [12, 24];
    });
    expect(result.changed).toBe(true);
    expect(project.document.timing.bpm).toBe(140);
    expect(project.document.tracks[0].slicing.markers).toEqual([12, 24]);
    expect(project.undo()).toBe(true);
    expect(project.document.timing.bpm).toBe(120);
    expect(project.document.tracks[0].slicing.markers).toEqual([]);
    expect(project.canRedo).toBe(true);
    expect(project.redo()).toBe(true);
    expect(project.document.timing.bpm).toBe(140);
    expect(project.document.tracks[0].slicing.markers).toEqual([12, 24]);
  });

  it('does not create history or discard redo on a no-op transaction', () => {
    const project = editor();
    project.transact('addMarkers', (document) => {
      document.tracks[0].slicing.markers = [12];
    });
    project.undo();
    const result = project.transact('renameTrack', (document) => {
      // Intentional same-value write: the transaction must recognize it as a no-op.
      document.name = String(document.name);
    });
    expect(result.changed).toBe(false);
    expect(project.canRedo).toBe(true);
    expect(project.document.tracks[0].slicing.markers).toEqual([]);
  });

  it('names each step and undoes or redoes several steps at once', () => {
    const project = editor();
    project.transact('bpm', (document) => {
      document.timing.bpm = 130;
    });
    project.transact('addMarkers', (document) => {
      document.tracks[0].slicing.markers = [12];
    });
    project.transact('moveMarkers', (document) => {
      document.tracks[0].slicing.markers = [24];
    });
    expect(project.undoSteps).toEqual(['moveMarkers', 'addMarkers', 'bpm']);
    expect(project.undo(2)).toBe(true);
    expect(project.document.tracks[0].slicing.markers).toEqual([]);
    expect(project.document.timing.bpm).toBe(130);
    expect(project.undoSteps).toEqual(['bpm']);
    expect(project.redoSteps).toEqual(['addMarkers', 'moveMarkers']);
    // More steps than the history has: redo takes all of them.
    expect(project.redo(5)).toBe(true);
    expect(project.document.tracks[0].slicing.markers).toEqual([24]);
    expect(project.redoSteps).toEqual([]);
    expect(project.undoSteps).toEqual(['moveMarkers', 'addMarkers', 'bpm']);
    expect(project.redo()).toBe(false);
    expect(project.undo(0)).toBe(false);
  });

  it('tracks saved revisions and leaves newer edits dirty after an older save completes', () => {
    const project = editor();
    expect(project.isDirty).toBe(false);
    project.transact('renameTrack', (document) => {
      document.name = 'First';
    });
    const savingRevision = project.revision;
    project.transact('renameTrack', (document) => {
      document.name = 'Second';
    });
    expect(project.markSaved(savingRevision)).toBe(false);
    expect(project.isDirty).toBe(true);
    expect(project.markSaved(project.revision)).toBe(true);
    expect(project.isDirty).toBe(false);
  });

  it('rejects invalid drafts without changing the last committed document', () => {
    const project = editor();
    expect(() =>
      project.transact('trackGain', (document) => {
        document.tracks[0].gainDb = Number.NaN;
      }),
    ).toThrow();
    expect(project.document.tracks[0]?.gainDb).toBe(0);
    expect(project.canUndo).toBe(false);
  });
});
