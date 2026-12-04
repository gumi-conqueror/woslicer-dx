import { currentTrack, parseProject } from '../project/codec';
import type { ProjectDocument } from '../project/schema';
import { MAX_TICKS, MEASURE_TICKS } from '../core/timebase';
import type { EditorStore } from '../slicing/editor-store';

/**
 * Recovery data version. A record of another version is not reinterpreted:
 * it stays stored until the user discards it.
 */
export const SESSION_VERSION = 4;

type Read<T> = (value: unknown, project: ProjectDocument) => T | undefined;
const flag: Read<boolean> = (value) => (typeof value === 'boolean' ? value : undefined);
const numberIn =
  (min: number, max: number, integer = false): Read<number> =>
  (value) =>
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max &&
    (!integer || Number.isInteger(value))
      ? value
      : undefined;
const tick = numberIn(0, MAX_TICKS - 1, true);

/**
 * Editor state saved with recovery data, grouped by the state's owner. Each
 * entry is an editor store field and how to read it back; a value that does
 * not read back is dropped and the field keeps its current value.
 */
const SAVED_STATE = {
  view: {
    followPlayhead: flag,
    // A grid density divides the measure into whole ticks.
    grid: (value: unknown) =>
      typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= 1 &&
      value <= MEASURE_TICKS &&
      MEASURE_TICKS % value === 0
        ? value
        : undefined,
    snap: flag,
    cursorTick: tick,
    selectedTicks: (value: unknown, project: ProjectDocument) =>
      Array.isArray(value)
        ? value
            .map((item: unknown) => tick(item, project))
            .filter(
              (item) => item !== undefined && currentTrack(project).slicing.markers.includes(item),
            )
        : undefined,
    scrollTick: numberIn(0, MAX_TICKS),
    // Fitting a long timeline can need less than 0.02 pixels per tick; keep any positive zoom.
    pxPerTick: numberIn(Number.MIN_VALUE, 1e9),
  },
  calibration: {
    tapOffsetMs: numberIn(-2000, 2000),
  },
} satisfies Record<string, Partial<Record<keyof EditorStore, Read<unknown>>>>;

type Group = keyof typeof SAVED_STATE;
const GROUPS: readonly Group[] = ['view', 'calibration'];
export type SavedState = { [G in Group]: Record<string, unknown> };
const emptyState = (): SavedState => ({ view: {}, calibration: {} });

export interface EditorSession {
  version: typeof SESSION_VERSION;
  dirty: boolean;
  project: ProjectDocument;
  currentTrackId: string | null;
  /** Host bindings of each track's last opened audio, by track id. */
  files: Readonly<Record<string, { reference: string; name: string }>>;
  state: SavedState;
}
type FileBinding = { reference: string; name: string };
function fileBinding(value: unknown): FileBinding | null {
  return object(value) &&
    typeof value.reference === 'string' &&
    value.reference.length > 0 &&
    value.reference.length < 4096 &&
    typeof value.name === 'string'
    ? { reference: value.reference, name: value.name }
    : null;
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Reads stored recovery data. `absent`: nothing is stored. `unusable`: the data
 * is damaged or of another version, and the app does not restore it.
 */
export function readEditorSession(input: unknown): EditorSession | 'absent' | 'unusable' {
  if (input === null || input === undefined) return 'absent';
  if (!object(input) || input.version !== SESSION_VERSION) return 'unusable';
  let project: ProjectDocument;
  try {
    project = parseProject(input.project);
  } catch {
    return 'unusable';
  }
  const raw = object(input.state) ? input.state : {};
  const state = emptyState();
  for (const group of GROUPS) {
    const fields: Record<string, Read<unknown>> = SAVED_STATE[group];
    const values = object(raw[group]) ? raw[group] : {};
    for (const [field, read] of Object.entries(fields)) {
      const value = read(values[field], project);
      if (value !== undefined) state[group][field] = value;
    }
  }
  const trackIds = new Set(project.tracks.map((track) => track.trackId));
  const files: Record<string, FileBinding> = {};
  if (object(input.files))
    for (const [trackId, value] of Object.entries(input.files)) {
      const binding = fileBinding(value);
      if (binding && trackIds.has(trackId)) files[trackId] = binding;
    }
  return {
    version: SESSION_VERSION,
    dirty: typeof input.dirty === 'boolean' ? input.dirty : true,
    project,
    currentTrackId:
      typeof input.currentTrackId === 'string' && trackIds.has(input.currentTrackId)
        ? input.currentTrackId
        : null,
    files,
    state,
  };
}

export function captureEditorSession(editor: EditorStore): EditorSession {
  const state = emptyState();
  for (const group of GROUPS)
    for (const field of Object.keys(SAVED_STATE[group])) {
      const value: unknown = Reflect.get(editor, field);
      state[group][field] = structuredClone(value);
    }
  return {
    version: SESSION_VERSION,
    dirty: editor.isDirty,
    project: editor.document,
    currentTrackId: editor.track.trackId,
    files: Object.fromEntries(
      [...editor.sessions].flatMap(([trackId, session]) =>
        session.lastFile ? [[trackId, session.lastFile]] : [],
      ),
    ),
    state,
  };
}

export function restoreEditorSession(editor: EditorStore, session: EditorSession): void {
  editor.replaceDocument(session.project, { saved: !session.dirty });
  if (session.currentTrackId) editor.selectTrack(session.currentTrackId);
  for (const values of Object.values(session.state)) Object.assign(editor, values);
  for (const [trackId, file] of Object.entries(session.files)) editor.setLastFile(file, trackId);
  editor.setSelectedTicks(editor.selectedTicks);
}
