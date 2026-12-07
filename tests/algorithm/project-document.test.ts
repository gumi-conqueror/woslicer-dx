import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { writeWos } from '@gumi-conqueror/wos-file';
import {
  decodeProject,
  encodeProject,
  parseProject,
  ProjectFormatError,
  projectToWos,
} from '../../src/project/codec';
import {
  PROJECT_FILE_MAX_BYTES,
  PROJECT_SCHEMA_VERSION,
  projectSchema,
} from '../../src/project/schema';
import { mediaOf, singleTrackProject as project, trackOf, withTrack } from '../support/project';
import { bmhelperToDocument } from '../../src/project/bmhelper';
import { readBmh } from '@gumi-conqueror/bmh-file';
import { readFileSync } from 'node:fs';
import { AUDIO_EXTENSIONS } from '../../src/core/audio-formats';

describe('.wosdx project document', () => {
  it.each(AUDIO_EXTENSIONS)('round-trips %s media without changing legacy WOS output', (format) => {
    const value = project();
    const legacy = writeWos(projectToWos(value));
    mediaOf(value).format = format;
    mediaOf(value).name = `audio.${format}`;
    const decoded = decodeProject(encodeProject(value));
    expect(mediaOf(decoded).format).toBe(format);
    expect(writeWos(projectToWos(decoded))).toEqual(legacy);
  });
  it('round-trips optional marker chords and keeps legacy WOS bytes unchanged', () => {
    const value = project();
    value.tracks[0].slicing.markers = [96, 24];
    const legacy = writeWos(projectToWos(value));
    value.tracks[0].slicing.markerKeys = [{ tick: 96, keys: [7, 1, 3] }];
    const decoded = decodeProject(encodeProject(value));
    expect(decoded.tracks[0].slicing.markers).toEqual([24, 96]);
    expect(decoded.tracks[0].slicing.markerKeys).toEqual([{ tick: 96, keys: [1, 3, 7] }]);
    expect(writeWos(projectToWos(decoded))).toEqual(legacy);
    expect(trackOf(parseProject(project())).slicing.markers).toEqual([]);
  });
  it.each([
    [{ tick: 24, keys: [0] }],
    [{ tick: 24, keys: [8] }],
    [{ tick: 24, keys: ['1'] }],
    [{ tick: 24, keys: [] }],
    [{ tick: 24, keys: [1, 1] }],
    [{ tick: 25, keys: [1] }],
    [
      { tick: 24, keys: [1] },
      { tick: 24, keys: [2] },
    ],
  ])('rejects invalid or detached marker keys: %j', (...markerKeys) => {
    const value = project();
    expect(() =>
      parseProject(
        withTrack(value, { slicing: { ...trackOf(value).slicing, markers: [24], markerKeys } }),
      ),
    ).toThrow(ProjectFormatError);
  });
  it.each([
    null,
    [],
    {},
    { format: 'other', schemaVersion: 99 },
    { format: 'wosdx', schemaVersion: '99' },
    { format: 'wosdx', schemaVersion: 1.5 },
    { format: 'wosdx', schemaVersion: 0 },
    { format: 'wosdx', schemaVersion: 1_000_001 },
  ])('rejects an invalid version envelope: %j', (input) => {
    expect(() => parseProject(input)).toThrow(ProjectFormatError);
  });

  it.each(['120', null, undefined, NaN, Infinity, -1, 0, 10001])(
    'rejects invalid BPM without coercion: %s',
    (bpm) => {
      const value = project();
      expect(() => parseProject({ ...value, timing: { ...value.timing, bpm } })).toThrow(
        /timing.bpm/,
      );
    },
  );

  it('retains UTF-16 string bounds and accepts an empty output basename', () => {
    const value = project();
    expect(
      trackOf(
        parseProject({
          ...(withTrack(value, { output: { ...trackOf(value).output, baseName: '' } }) as object),
          name: '😀'.repeat(256),
        }),
      ).output.baseName,
    ).toBe('');
    expect(() => parseProject({ ...value, name: '😀'.repeat(257) })).toThrow(/name/);
  });

  it('distinguishes nullable metadata from absent required fields', () => {
    const value = project();
    const media = mediaOf(value);
    expect(
      mediaOf(parseProject(withTrack(value, { media: { ...media, channels: null } }))).channels,
    ).toBeNull();
    expect(() =>
      parseProject(withTrack(value, { media: { ...media, channels: undefined } })),
    ).toThrow();
    expect(() => parseProject(withTrack(value, { media: { ...media, channels: 1.5 } }))).toThrow();
    expect(() =>
      parseProject({ ...value, global: { ...value.global, sharedMarkers: 'false' } }),
    ).toThrow();
  });

  it('rejects duplicate markers and invalid embedded BMHelper data', () => {
    const value = project();
    expect(() =>
      parseProject(withTrack(value, { slicing: { ...trackOf(value).slicing, markers: [24, 24] } })),
    ).toThrow(/duplicate ticks/);
    expect(() =>
      parseProject({ ...value, bmhelper: { format: 'bmh', bytesBase64: 'not base64' } }),
    ).toThrow(/bmhelper/);
    expect(
      parseProject({
        ...value,
        bmhelper: {
          format: 'bmhelper',
          source: { quantize: 480, notes: [], pitches: [], controls: [] },
          divisions: [],
        },
      }).bmhelper?.divisions,
    ).toEqual([]);
  });

  it('changes its schema only together with the schema version', () => {
    // SHA-256 of the JSON Schema that the current version accepts.
    const recorded = {
      version: 6,
      sha256: 'a1dc94e356ccb64a5a7fb1e67da8748bcd3b21f313e03ff1f4732435184ec904',
    };
    const schema = z.toJSONSchema(projectSchema, { unrepresentable: 'any', io: 'input' });
    const current = {
      version: PROJECT_SCHEMA_VERSION,
      sha256: createHash('sha256').update(JSON.stringify(schema)).digest('hex'),
    };
    expect(
      current,
      current.version === recorded.version
        ? 'The .wosdx schema changed, but PROJECT_SCHEMA_VERSION did not. Raise the version and write in both changelogs what older data loses, or undo the format change. If only a zod update changed the JSON Schema, record the new fingerprint with the same version.'
        : 'Record the new schema version and its fingerprint here.',
    ).toEqual(recorded);
  });

  it('rejects future versions, oversized input and invalid JSON', () => {
    const value = project();
    expect(() => parseProject({ ...value, schemaVersion: 99 })).toThrow(
      /Unsupported project version: 99/,
    );
    expect(() => decodeProject(new Uint8Array(PROJECT_FILE_MAX_BYTES + 1))).toThrow(
      /64 MiB limit/i,
    );
    expect(() => decodeProject(new TextEncoder().encode('{bad json'))).toThrow(/json/i);
  });

  it('validates BMHelper references and Unicode at the project boundary', () => {
    const bmhelper = bmhelperToDocument(
      readBmh(new Uint8Array(readFileSync('tests/fixtures/bmh/original.bmh'))),
    );
    const value = { ...project(), bmhelper };
    bmhelper.divisions[0].name = '简体中文・한국어・🎵';
    expect(parseProject(value).bmhelper?.divisions[0]?.name).toBe('简体中文・한국어・🎵');
    bmhelper.divisions[0].src2def[0] = 999;
    expect(() => parseProject(value)).toThrow(/source-to-definition/);
    bmhelper.divisions[0].src2def[0] = 0;
    bmhelper.divisions[0].definitions[0].div = 999;
    expect(() => parseProject(value)).toThrow(/missing recording note/);
    bmhelper.divisions[0].definitions[0].div = 0;
    bmhelper.divisions[0].name = '\ud800';
    expect(() => parseProject(value)).toThrow(/Unicode/);
  });

  it('rejects a track with an invalid gain', () => {
    const value = project();
    expect(() => parseProject(withTrack(value, { gainDb: Number.NaN }))).toThrow();
  });

  it('reads and writes projects with several tracks', () => {
    const value = project();
    const second = { ...trackOf(value), trackId: 'track-2', media: null };
    second.slicing = { ...second.slicing, markers: [48, 12] };
    const decoded = decodeProject(encodeProject({ ...value, tracks: [trackOf(value), second] }));
    expect(decoded.tracks.map((track) => track.trackId)).toEqual(['project-1:track:1', 'track-2']);
    expect(decoded.tracks[1]?.slicing.markers).toEqual([12, 48]);
  });

  it('opens a version 2 file with shared markers and keeps its markers', () => {
    const current = project();
    const { sharedMarkers: _shared, ...global } = current.global;
    trackOf(current).slicing.markers = [24, 96];
    const parsed = parseProject({ ...current, schemaVersion: 2, global });
    expect(parsed.schemaVersion).toBe(6);
    expect(parsed.global.sharedMarkers).toBe(true);
    expect(trackOf(parsed).slicing.markers).toEqual([24, 96]);
  });
  it('opens a version 4 file with the fade-out on, so that its slices do not change', () => {
    const current = project();
    trackOf(current).slicing.fadeoutMs = 40;
    const { fadeoutEnabled: _enabled, ...slicing } = trackOf(current).slicing;
    const parsed = parseProject({
      ...current,
      schemaVersion: 4,
      tracks: [{ ...trackOf(current), slicing }],
    });
    expect(parsed.schemaVersion).toBe(6);
    expect(trackOf(parsed).slicing).toMatchObject({ fadeoutMs: 40, fadeoutEnabled: true });
    trackOf(current).slicing.fadeoutEnabled = false;
    expect(trackOf(decodeProject(encodeProject(current))).slicing.fadeoutEnabled).toBe(false);
  });
  it('opens a version 5 file with every track on, and keeps a track that is off', () => {
    const current = project();
    const { enabled: _enabled, ...track } = trackOf(current);
    const parsed = parseProject({ ...current, schemaVersion: 5, tracks: [track] });
    expect(parsed.schemaVersion).toBe(6);
    expect(trackOf(parsed).enabled).toBe(true);
    trackOf(current).enabled = false;
    expect(trackOf(decodeProject(encodeProject(current))).enabled).toBe(false);
  });
  it('keeps links only between markers at the same tick on several tracks', () => {
    const value = project();
    const first = trackOf(value);
    first.slicing.markers = [24, 48, 96];
    first.slicing.links = [96, 24, 48, 24];
    const second = structuredClone(first);
    second.trackId = 'track-2';
    second.slicing.markers = [24, 96];
    second.slicing.links = [24, 96];
    value.tracks.push(second);
    const decoded = decodeProject(encodeProject(value));
    // Tick 48 has no marker on the second track, so its link has no partner.
    expect(decoded.tracks.map((track) => track.slicing.links)).toEqual([
      [24, 96],
      [24, 96],
    ]);
    value.tracks.pop();
    const alone = decodeProject(encodeProject(value));
    expect(trackOf(alone).slicing.links).toBeUndefined();
  });

  describe('version 1 files', () => {
    // Version 1 kept markers and output at the project level and described audio as clips.
    function v1(clips: unknown[], media: unknown[]) {
      const current = project();
      const { media: _media, slicing, output, ...track } = trackOf(current);
      return {
        ...current,
        schemaVersion: 1,
        slicing: { ...slicing, markers: [24, 96] },
        output,
        media,
        tracks: [{ ...track, clips }],
      };
    }
    const asset = mediaOf(project());
    const whole = {
      clipId: 'c',
      mediaId: 'media-1',
      timelineStartSeconds: 0,
      sourceOffsetFrames: 0,
      frameCount: 48000,
    };

    it('upgrades a project without audio', () => {
      const parsed = parseProject(v1([], []));
      expect(parsed.schemaVersion).toBe(6);
      expect(trackOf(parsed).media).toBeNull();
      expect(trackOf(parsed).slicing.markers).toEqual([24, 96]);
    });

    it('upgrades one clip that covers its whole file and moves markers to the track', () => {
      const parsed = parseProject(v1([whole], [asset]));
      expect(mediaOf(parsed)).toEqual(asset);
      expect(trackOf(parsed).slicing.markers).toEqual([24, 96]);
      expect(trackOf(parsed).output.baseName).toBe('Song');
    });

    it.each([
      ['a trimmed clip', [{ ...whole, frameCount: 1200 }], [asset]],
      ['an offset clip', [{ ...whole, timelineStartSeconds: 2 }], [asset]],
      ['two clips', [whole, { ...whole, clipId: 'd' }], [asset]],
      ['media without a clip', [], [asset]],
    ])('rejects %s', (_label, clips, media) => {
      expect(() => parseProject(v1(clips, media))).toThrow(ProjectFormatError);
    });

    it('rejects several tracks', () => {
      const value = v1([], []);
      expect(() => parseProject({ ...value, tracks: [value.tracks[0], value.tracks[0]] })).toThrow(
        /several tracks/,
      );
    });
  });
});
