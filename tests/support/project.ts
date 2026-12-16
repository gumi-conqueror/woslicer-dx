import fc from 'fast-check';
import { AUDIO_EXTENSIONS } from '../../src/core/audio-formats';
import { MAX_TICKS } from '../../src/core/timebase';
import type { BmhelperDocument } from '../../src/project/bmhelper';
import { createEmptyProject } from '../../src/project/codec';
import {
  CUE_MODES,
  FIELD_RANGES,
  PROJECT_FORMAT,
  PROJECT_MAX_FRAMES,
  PROJECT_SCHEMA_VERSION,
  type MarkerKey,
  type MediaAsset,
  type ProjectFile,
  type ProjectTrack,
} from '../../src/project/schema';

/** A project with one track and a 48000-frame stereo WAV file. */
export function singleTrackProject(): ProjectFile {
  const project = createEmptyProject('project-1', 'Song');
  const track = project.tracks[0];
  if (!track) throw new Error('Expected a track');
  track.output.baseName = 'Song';
  track.media = {
    mediaId: 'media-1',
    name: 'audio.wav',
    format: 'wav',
    byteLength: 192044,
    sampleRateHz: 48000,
    channels: 2,
    framesPerChannel: 48000,
    integrity: null,
    originHint: { kind: 'desktop', pathHint: 'C:\\Audio\\audio.wav' },
  };
  return project;
}

/** The project's only track, for tests. */
export function trackOf(project: { tracks: readonly ProjectTrack[] }): ProjectTrack {
  const track = project.tracks[0];
  if (!track) throw new Error('Expected a track');
  return track;
}

export function mediaOf(project: { tracks: readonly ProjectTrack[] }): MediaAsset {
  const media = trackOf(project).media;
  if (!media) throw new Error('Expected media');
  return media;
}

/** A shallow copy of `project` whose track has `fields` replaced. Values may be invalid on purpose. */
export function withTrack(project: ProjectFile, fields: Record<string, unknown>): unknown {
  return { ...project, tracks: [{ ...trackOf(project), ...fields }] };
}

/** A number in a field range. JSON has no negative zero, so the generator gives none. */
export function numberIn(range: { readonly min: number; readonly max: number }) {
  return fc.double({ min: range.min, max: range.max, noNaN: true }).map((value) => value + 0);
}

/** Text of UTF-16 code units, which the schema counts, lone surrogates included. */
function text(minLength: number, maxLength: number) {
  const unit = fc.integer({ min: 0, max: 0xffff }).map((code) => String.fromCharCode(code));
  return fc.string({ unit, minLength, maxLength });
}

export const tickArbitrary = fc.integer({ min: 0, max: MAX_TICKS - 1 });
const markerKey = fc.constantFrom<MarkerKey>(1, 2, 3, 4, 5, 6, 7);

const desktopOrigin = fc.record({ kind: fc.constant('desktop' as const), pathHint: text(1, 40) });
const media: fc.Arbitrary<MediaAsset> = fc.record({
  mediaId: text(1, 16),
  name: text(1, 24),
  format: fc.constantFrom(...AUDIO_EXTENSIONS),
  byteLength: fc.option(fc.nat(), { nil: null }),
  sampleRateHz: fc.option(fc.constantFrom(8000, 44100, 48000, 96000), { nil: null }),
  channels: fc.option(fc.integer({ min: 1, max: 8 }), { nil: null }),
  framesPerChannel: fc.option(fc.integer({ min: 0, max: PROJECT_MAX_FRAMES }), { nil: null }),
  integrity: fc.option(
    fc.record({
      algorithm: fc.constant('sha256' as const),
      // The app writes the SHA-256 digest in lowercase hex.
      digest: fc.stringMatching(/^[0-9a-f]{64}$/),
    }),
    { nil: null },
  ),
  originHint: fc.option(desktopOrigin, { nil: null }),
});

/**
 * Slicing settings whose markers come partly from `pool`, so that tracks share ticks and
 * links can join them. The markers are in any order, as a file can hold them.
 */
function slicing(pool: readonly number[]): fc.Arbitrary<ProjectTrack['slicing']> {
  return fc
    .tuple(fc.subarray([...pool]), fc.uniqueArray(tickArbitrary, { maxLength: 4 }))
    .map(([shared, own]) => [...new Set([...shared, ...own])])
    .chain((markers) =>
      fc.record(
        {
          fadeoutMs: fc.integer(FIELD_RANGES.fadeoutMs),
          fadeoutEnabled: fc.boolean(),
          noisegateDb: numberIn(FIELD_RANGES.noisegateDb),
          noisegateEnabled: fc.boolean(),
          markers: fc.shuffledSubarray(markers, {
            minLength: markers.length,
            maxLength: markers.length,
          }),
          markerKeys: fc.subarray(markers).chain((ticks) =>
            fc
              .array(fc.uniqueArray(markerKey, { minLength: 1, maxLength: 7 }), {
                minLength: ticks.length,
                maxLength: ticks.length,
              })
              .map((keys) => ticks.map((tick, index) => ({ tick, keys: keys[index] ?? [1] }))),
          ),
          links: fc.subarray([...markers, ...pool]),
          bandDetection: fc.record({
            bands: fc.record({ low: fc.boolean(), mid: fc.boolean(), high: fc.boolean() }),
            thresholdDb: numberIn({ min: 0, max: 60 }),
            minGapUnits: numberIn({ min: 0, max: 16 }),
            snap: fc.boolean(),
          }),
        },
        {
          requiredKeys: [
            'fadeoutMs',
            'fadeoutEnabled',
            'noisegateDb',
            'noisegateEnabled',
            'markers',
            'bandDetection',
          ],
        },
      ),
    );
}

function track(trackId: string, pool: readonly number[]): fc.Arbitrary<ProjectTrack> {
  return fc.record({
    trackId: fc.constant(trackId),
    name: text(1, 24),
    gainDb: numberIn(FIELD_RANGES.gainDb),
    muted: fc.boolean(),
    solo: fc.boolean(),
    collapsed: fc.boolean(),
    enabled: fc.boolean(),
    media: fc.option(media, { nil: null }),
    slicing: slicing(pool),
    output: fc.record({
      baseName: text(0, 24),
      clipStartNumber: fc.integer(FIELD_RANGES.clipStartNumber),
      useFfNumbering: fc.boolean(),
    }),
  });
}

// Signed 32-bit integers, as the .bmh format stores them.
const int32 = fc.integer({ min: -0x80000000, max: 0x7fffffff });
const quantize = fc.integer({ min: 1, max: 0x7fffffff });
const note = fc.record({ position: int32, gate: int32, nn: int32, vel: int32 });

/** A division whose source notes map to its definitions, and whose definitions to its recording. */
function division(sources: number): fc.Arbitrary<BmhelperDocument['divisions'][number]> {
  return fc.integer({ min: sources ? 1 : 0, max: 3 }).chain((count) =>
    fc.array(note, { minLength: count ? 1 : 0, maxLength: 3 }).chain((recording) =>
      fc.record({
        name: fc.string({ unit: 'grapheme', maxLength: 12 }),
        quantize,
        recording: fc.constant(recording),
        definitions: count
          ? fc.array(
              fc.record({
                // Definition numbers 00 through ZZ.
                zz: fc.integer({ min: 0, max: 36 * 36 - 1 }),
                div: fc.integer({ min: 0, max: recording.length - 1 }),
              }),
              { minLength: count, maxLength: count },
            )
          : fc.constant([]),
        src2def: count
          ? fc.array(fc.integer({ min: 0, max: count - 1 }), {
              minLength: sources,
              maxLength: sources,
            })
          : fc.constant([]),
        zzDefinition: fc.boolean(),
      }),
    ),
  );
}

const bmhelper: fc.Arbitrary<BmhelperDocument> = fc.array(note, { maxLength: 3 }).chain((notes) =>
  fc.record({
    format: fc.constant('bmhelper' as const),
    source: fc.record({
      quantize,
      notes: fc.constant(notes),
      pitches: fc.array(fc.record({ position: int32, value: int32 }), { maxLength: 2 }),
      controls: fc.array(fc.record({ position: int32, value: int32, cc: int32 }), {
        maxLength: 2,
      }),
    }),
    divisions: fc.array(division(notes.length), { maxLength: 2 }),
  }),
);

/** Any project of the current version, with values in the ranges of the project schema. */
export const projectArbitrary: fc.Arbitrary<ProjectFile> = fc
  .tuple(
    fc.uniqueArray(text(1, 12), { minLength: 1, maxLength: 3 }),
    fc.uniqueArray(tickArbitrary, { maxLength: 6 }),
  )
  .chain(([trackIds, pool]) =>
    fc.record({
      format: fc.constant(PROJECT_FORMAT),
      schemaVersion: fc.constant(PROJECT_SCHEMA_VERSION),
      projectId: text(1, 16),
      name: text(1, 24),
      timing: fc.record({
        bpm: numberIn(FIELD_RANGES.bpm),
        shiftTicks: numberIn(FIELD_RANGES.shiftTicks),
      }),
      global: fc.record({
        masterGainDb: numberIn(FIELD_RANGES.gainDb),
        cueGainDb: numberIn(FIELD_RANGES.gainDb),
        cueMode: fc.constantFrom(...CUE_MODES),
        playbackRate: numberIn(FIELD_RANGES.playbackRate),
        views: fc.record({ rms: fc.boolean(), bands: fc.boolean() }),
        sharedMarkers: fc.boolean(),
      }),
      tracks: fc.tuple(...trackIds.map((trackId) => track(trackId, pool))),
      bmhelper: fc.option(bmhelper, { nil: null }),
    }),
  );

type JsonPath = readonly (string | number)[];

/** The paths of every value in a JSON value, the value itself included. */
function jsonPaths(value: unknown, path: JsonPath = []): JsonPath[] {
  const children: [string | number, unknown][] = Array.isArray(value)
    ? value.map((item: unknown, index) => [index, item])
    : typeof value === 'object' && value !== null
      ? Object.entries(value)
      : [];
  return [path, ...children.flatMap(([key, item]) => jsonPaths(item, [...path, key]))];
}

/** A copy of `value` with the value at `path` replaced, or removed when `replacement` is undefined. */
function replaceAt(value: unknown, path: JsonPath, replacement: unknown): unknown {
  const [key, ...rest] = path;
  if (key === undefined) return replacement;
  if (Array.isArray(value)) {
    const copy: unknown[] = [...(value as unknown[])];
    if (typeof key === 'number') copy[key] = replaceAt(copy[key], rest, replacement);
    return copy;
  }
  if (typeof value !== 'object' || value === null) return value;
  const copy: Record<string, unknown> = { ...value };
  const name = String(key);
  if (rest.length === 0 && replacement === undefined) delete copy[name];
  else copy[name] = replaceAt(copy[name], rest, replacement);
  return copy;
}

/**
 * Stored data as a damaged or edited file gives it: the JSON of a generated value with one
 * value anywhere in it replaced by any JSON value, or removed.
 */
export function damaged(arbitrary: fc.Arbitrary<unknown>): fc.Arbitrary<unknown> {
  return fc
    .tuple(arbitrary, fc.nat(), fc.option(fc.jsonValue(), { nil: undefined }))
    .map(([value, pick, replacement]) => {
      const json: unknown = JSON.parse(JSON.stringify(value));
      const paths = jsonPaths(json);
      const result = replaceAt(json, paths[pick % paths.length] ?? [], replacement);
      return result === undefined ? null : (JSON.parse(JSON.stringify(result)) as unknown);
    });
}
