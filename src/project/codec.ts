import type { z } from 'zod';
import { markerTicks } from '@gumi-conqueror/wos-file';
import { errorMessage } from '../core/messages';
import { defaultBaseName } from '../core/slices';
import { DEFAULT_CUE_DB, DEFAULT_PLAYBACK_DB } from '../core/volume';
import { WOS_TICKS } from '../core/timebase';
import { normalizeLinks } from './marker-links';
import {
  byteLimitText,
  PROJECT_FILE_MAX_BYTES,
  PROJECT_FORMAT,
  PROJECT_SCHEMA_VERSION,
  projectHeaderSchema,
  projectSchema,
  type ProjectDocument,
  type ProjectFile,
  type ProjectTrack,
} from './schema';

export class ProjectFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProjectFormatError';
  }
}

function parseStructure<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const path = issue?.path.reduce<string>(
    (label, key) => (typeof key === 'number' ? label + '[' + key + ']' : label + '.' + String(key)),
    'Project',
  );
  throw new ProjectFormatError(
    (path ?? 'Project') + ': ' + (issue?.message ?? 'invalid structure'),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The track with this id; the first track when the id is absent or unknown. */
export function currentTrack<T extends ProjectDocument | ProjectFile>(
  project: T,
  trackId: string | null = null,
): T['tracks'][number] {
  const track = project.tracks.find((item) => item.trackId === trackId) ?? project.tracks[0];
  if (!track) throw new ProjectFormatError('Project has no track');
  return track;
}

/**
 * Upgrades a version 1 file, the format of the 1.x releases. Version 1 kept markers and output
 * settings at the project level and described audio as clips. Only the two layouts that those
 * releases could edit upgrade: no audio, or one track with one clip that covers its whole media
 * file. Unknown fields are dropped.
 */
function upgradeV1(input: Record<string, unknown>): Record<string, unknown> {
  const tracks = Array.isArray(input.tracks) ? input.tracks : [];
  const media = Array.isArray(input.media) ? input.media : [];
  const track: unknown = tracks[0];
  if (tracks.length !== 1 || !isRecord(track))
    throw new ProjectFormatError('This version 1 project has several tracks and cannot be opened');
  const clips = Array.isArray(track.clips) ? track.clips : [];
  const clip: unknown = clips[0];
  let asset: unknown = null;
  if (clips.length === 1 && isRecord(clip)) {
    asset = media.find((item: unknown) => isRecord(item) && item.mediaId === clip.mediaId) ?? null;
    const whole =
      isRecord(asset) &&
      clip.timelineStartSeconds === 0 &&
      clip.sourceOffsetFrames === 0 &&
      clip.frameCount === asset.framesPerChannel;
    if (!whole)
      throw new ProjectFormatError(
        'This version 1 project uses trimmed or offset audio and cannot be opened',
      );
  } else if (clips.length !== 0 || media.length !== 0)
    throw new ProjectFormatError('This version 1 project has several clips and cannot be opened');
  const { clips: _clips, ...trackFields } = track;
  // Version 1 had none of these switches: its one track was always on and showed its overview,
  // and its slices always faded out. A single track gives linked markers nothing to link, so the
  // project takes the marker mode of new projects.
  return {
    format: input.format,
    schemaVersion: PROJECT_SCHEMA_VERSION,
    projectId: input.projectId,
    name: input.name,
    timing: input.timing,
    global: isRecord(input.global) ? { ...input.global, sharedMarkers: true } : input.global,
    tracks: [
      {
        ...trackFields,
        collapsed: false,
        enabled: true,
        media: asset,
        slicing: isRecord(input.slicing)
          ? { ...input.slicing, fadeoutEnabled: true }
          : input.slicing,
        output: input.output,
      },
    ],
    bmhelper: input.bmhelper,
  };
}

function normalizeTrack(track: ProjectTrack): void {
  const { slicing } = track;
  if (new Set(slicing.markers).size !== slicing.markers.length)
    throw new ProjectFormatError('slicing.markers contains duplicate ticks');
  slicing.markers.sort((a, b) => a - b);
  const markerTicks = new Set(slicing.markers);
  const attributedTicks = new Set<number>();
  for (const entry of slicing.markerKeys ?? []) {
    if (!markerTicks.has(entry.tick) || attributedTicks.has(entry.tick))
      throw new ProjectFormatError('slicing.markerKeys requires one entry per existing marker');
    if (new Set(entry.keys).size !== entry.keys.length)
      throw new ProjectFormatError('slicing.markerKeys contains duplicate keys');
    attributedTicks.add(entry.tick);
    entry.keys.sort((a, b) => a - b);
  }
  slicing.markerKeys?.sort((a, b) => a.tick - b.tick);
  if (!slicing.markerKeys?.length) delete slicing.markerKeys;
}

/**
 * Validates and normalizes a project of version 1 or of the current version. The versions between
 * them were the formats of 2.0.0 test builds, which do not open. Fields that the current version
 * does not have are dropped.
 */
export function parseProject(input: unknown): ProjectFile {
  const file = parseStructure(projectHeaderSchema, input);
  if (file.schemaVersion !== 1 && file.schemaVersion !== PROJECT_SCHEMA_VERSION)
    throw new ProjectFormatError(`Unsupported project version: ${file.schemaVersion}`);
  const project = parseStructure(projectSchema, file.schemaVersion === 1 ? upgradeV1(file) : file);
  const ids = new Set<string>();
  for (const track of project.tracks) {
    if (ids.has(track.trackId))
      throw new ProjectFormatError('duplicate track id: ' + track.trackId);
    ids.add(track.trackId);
    normalizeTrack(track);
  }
  normalizeLinks(project.tracks);
  return project;
}

function assertProjectSize(bytes: Uint8Array): void {
  if (bytes.byteLength > PROJECT_FILE_MAX_BYTES)
    throw new ProjectFormatError(
      `project exceeds the ${byteLimitText(PROJECT_FILE_MAX_BYTES)} limit`,
    );
}
/** Encodes the normalized fields of the current version. */
export function encodeProject(value: ProjectDocument): Uint8Array {
  const bytes = new TextEncoder().encode(JSON.stringify(parseProject(value)));
  assertProjectSize(bytes);
  return bytes;
}
export function decodeProject(bytes: Uint8Array): ProjectFile {
  assertProjectSize(bytes);
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch (error) {
    throw new ProjectFormatError(`project JSON is invalid: ${errorMessage(error)}`);
  }
  return parseProject(value);
}

/** The Shift of a new project in ticks; woslicerIII starts with the same value. */
export const DEFAULT_SHIFT_TICKS = -0.1;
/** A project with one track and no audio yet. */
export function createEmptyProject(
  projectId: string = crypto.randomUUID(),
  name = 'Untitled',
): ProjectFile {
  return {
    format: PROJECT_FORMAT,
    schemaVersion: PROJECT_SCHEMA_VERSION,
    projectId,
    name,
    // As in woslicerIII, a new project cuts 0.1 tick before each marker and keeps the start
    // of each attack.
    timing: { bpm: 120, shiftTicks: DEFAULT_SHIFT_TICKS },
    global: {
      masterGainDb: DEFAULT_PLAYBACK_DB,
      cueGainDb: DEFAULT_CUE_DB,
      cueMode: 'off',
      playbackRate: 1,
      views: { rms: false, bands: false },
      sharedMarkers: true,
    },
    tracks: [createEmptyTrack(`${projectId}:track:1`, name)],
    bmhelper: null,
  };
}

/** A track without audio, with default markers, processing and output settings. */
export function createEmptyTrack(trackId: string, name: string): ProjectTrack {
  return {
    trackId,
    name,
    gainDb: 0,
    muted: false,
    solo: false,
    collapsed: false,
    enabled: true,
    media: null,
    slicing: {
      fadeoutMs: 0,
      fadeoutEnabled: true,
      noisegateDb: -48,
      noisegateEnabled: true,
      markers: [],
      bandDetection: {
        bands: { low: true, mid: true, high: true },
        thresholdDb: 6,
        minGapUnits: 1,
        snap: true,
      },
    },
    output: { baseName: defaultBaseName(''), clipStartNumber: 1, useFfNumbering: false },
  };
}

/** A new project with the timing, processing settings and markers of a .wos file. */
export function projectFromWos(
  data: { bpm: number; shift: number; fadeoutMs: number; noisegateDb: number; markers: Uint8Array },
  name: string,
  projectId: string = crypto.randomUUID(),
): ProjectFile {
  if (data.markers.length !== WOS_TICKS)
    throw new ProjectFormatError('WOS marker map has an invalid length');
  const project = createEmptyProject(projectId, name);
  const fields = projectSchema.shape.tracks.element.shape.slicing.shape;
  project.timing = {
    bpm: parseStructure(projectSchema.shape.timing.shape.bpm, data.bpm),
    shiftTicks: parseStructure(projectSchema.shape.timing.shape.shiftTicks, data.shift),
  };
  const { slicing } = currentTrack(project);
  slicing.fadeoutMs = parseStructure(fields.fadeoutMs, data.fadeoutMs);
  slicing.noisegateDb = parseStructure(fields.noisegateDb, data.noisegateDb);
  slicing.markers = markerTicks(data.markers);
  return project;
}

/** The number of a track's markers that a .wos file cannot hold. */
export function markersBeyondWos(project: ProjectDocument, trackId: string | null = null): number {
  return currentTrack(project, trackId).slicing.markers.filter((tick) => tick >= WOS_TICKS).length;
}

/**
 * The .wos fields of one track. Markers past the .wos length are dropped. A .wos file has no
 * switches: it keeps the fade length and the gate level also while they are off, as woslicerIII
 * keeps its gate level while its gate is off.
 */
export function projectToWos(project: ProjectDocument, trackId: string | null = null) {
  const { slicing } = currentTrack(project, trackId);
  const markers = new Uint8Array(WOS_TICKS);
  for (const tick of slicing.markers) if (tick < WOS_TICKS) markers[tick] = 1;
  return {
    bpm: project.timing.bpm,
    shift: project.timing.shiftTicks,
    fadeoutMs: slicing.fadeoutMs,
    noisegateDb: slicing.noisegateDb,
    markers,
  };
}
