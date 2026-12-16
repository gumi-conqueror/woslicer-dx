import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { readWos, writeWos } from '@gumi-conqueror/wos-file';
import { buildBmseClipboard, parseBmseClipboard } from '../../src/core/formats/bmse';
import { offsetsToTargets, selectionToOffsets } from '../../src/core/markers';
import { MAX_TICKS, MEASURE_TICKS, WOS_TICKS } from '../../src/core/timebase';
import {
  createEmptyProject,
  currentTrack,
  decodeProject,
  encodeProject,
  markersBeyondWos,
  parseProject,
  projectFromWos,
  projectToWos,
} from '../../src/project/codec';
import { FIELD_RANGES, type ProjectFile } from '../../src/project/schema';
import { numberIn, projectArbitrary, tickArbitrary } from '../support/project';

describe('a saved project', () => {
  it('reads back as the project that was saved', () => {
    fc.assert(
      fc.property(projectArbitrary, (project) => {
        expect(decodeProject(encodeProject(project))).toEqual(parseProject(project));
      }),
    );
  });

  /** The project without the order of its markers, and without marker keys and links. */
  function withoutMarkerOrder(project: ProjectFile) {
    return {
      ...project,
      tracks: project.tracks.map(({ slicing, ...track }) => ({
        ...track,
        slicing: {
          ...slicing,
          markers: new Set(slicing.markers),
          markerKeys: undefined,
          links: undefined,
        },
      })),
    };
  }

  it('keeps every value of the project, media and BMHelper data included', () => {
    fc.assert(
      fc.property(projectArbitrary, (project) => {
        expect(withoutMarkerOrder(decodeProject(encodeProject(project)))).toEqual(
          withoutMarkerOrder(project),
        );
      }),
    );
  });
});

describe('a .wos file', () => {
  /** The project fields that a .wos file holds. It stores the gate as whole decibels. */
  const wosProject = fc
    .record({
      bpm: numberIn(FIELD_RANGES.bpm),
      shiftTicks: numberIn(FIELD_RANGES.shiftTicks),
      fadeoutMs: fc.integer(FIELD_RANGES.fadeoutMs),
      noisegateDb: fc.integer(FIELD_RANGES.noisegateDb),
      markers: fc.uniqueArray(
        // Ticks on the marker map, around its end and anywhere on the timeline.
        fc.oneof(
          fc.integer({ min: 0, max: WOS_TICKS + 99 }),
          fc.integer({ min: WOS_TICKS - 2, max: WOS_TICKS + 1 }),
          tickArbitrary,
        ),
        { maxLength: 40 },
      ),
    })
    .map(({ bpm, shiftTicks, fadeoutMs, noisegateDb, markers }) => {
      const project = createEmptyProject('wos-project');
      project.timing = { bpm, shiftTicks };
      Object.assign(currentTrack(project).slicing, { fadeoutMs, noisegateDb, markers });
      return parseProject(project);
    });

  it('keeps the timing, the processing settings and the markers that fit in it', () => {
    fc.assert(
      fc.property(wosProject, (project) => {
        const read = projectFromWos(readWos(writeWos(projectToWos(project))), 'song.wos');
        const saved = currentTrack(project).slicing;
        const { fadeoutMs, noisegateDb, markers } = currentTrack(read).slicing;
        expect(read.timing).toEqual(project.timing);
        expect({ fadeoutMs, noisegateDb }).toEqual({
          fadeoutMs: saved.fadeoutMs,
          noisegateDb: saved.noisegateDb,
        });
        // The marker map ends at WOS_TICKS; the app reports how many markers it drops.
        expect(markers).toEqual(saved.markers.filter((tick) => tick < WOS_TICKS));
        expect(markersBeyondWos(project)).toBe(saved.markers.length - markers.length);
      }),
    );
  });
});

describe('the BMSE clipboard', () => {
  it('reads back, in order, the markers of the 1000 measures that BMSE holds', () => {
    // Ticks in the 1000 measures, in the last of them and just after it, and anywhere.
    const tick = fc.oneof(
      fc.integer({ min: 0, max: 1000 * MEASURE_TICKS + 99 }),
      fc.integer({ min: 999 * MEASURE_TICKS, max: 1000 * MEASURE_TICKS + 1 }),
      tickArbitrary,
    );
    fc.assert(
      fc.property(
        fc.uniqueArray(tick, { maxLength: 40 }),
        // Definition numbers 00 through ZZ.
        fc.integer({ min: 0, max: 36 * 36 - 1 }),
        fc.constantFrom('extended', 'restricted'),
        (ticks, startNumber, numbering) => {
          const text = buildBmseClipboard(ticks, { startNumber, numbering });
          expect(parseBmseClipboard(text)).toEqual({
            ticks: ticks.filter((t) => t < 1000 * MEASURE_TICKS).sort((a, b) => a - b),
            invalidLines: [],
          });
        },
      ),
    );
  });
});

describe('copied markers', () => {
  it('paste at their origin as the same markers, and at any tick with the same spacing', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(tickArbitrary, { minLength: 1, maxLength: 20 }),
        fc.nat(),
        (selection, pick) => {
          const sorted = [...selection].sort((a, b) => a - b);
          const offsets = selectionToOffsets(selection);
          expect(offsetsToTargets(offsets, sorted[0] ?? 0)).toEqual(sorted);
          // A paste target that keeps every pasted marker on the marker map.
          const target = pick % (MAX_TICKS - (offsets.at(-1) ?? 0));
          expect(selectionToOffsets(offsetsToTargets(offsets, target))).toEqual(offsets);
        },
      ),
    );
  });
});
