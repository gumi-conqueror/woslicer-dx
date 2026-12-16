import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  decodeProject,
  encodeProject,
  parseProject,
  ProjectFormatError,
} from '../../src/project/codec';
import type { ProjectFile } from '../../src/project/schema';
import { damaged, projectArbitrary } from '../support/project';

/** What a project file can hold: any JSON value, a project, or a project with a damaged value. */
const projectJson = fc.oneof(fc.jsonValue(), projectArbitrary, damaged(projectArbitrary));

/** The project that `read` gives, or null when it reports a project format error. */
function projectOrError(read: () => ProjectFile): ProjectFile | null {
  try {
    return read();
  } catch (error) {
    expect(error).toBeInstanceOf(ProjectFormatError);
    return null;
  }
}

describe('reading a project file', () => {
  it('gives a project that saves and reads back unchanged, or a project format error', () => {
    fc.assert(
      fc.property(projectJson, (input) => {
        const project = projectOrError(() => parseProject(input));
        if (project) expect(decodeProject(encodeProject(project))).toEqual(project);
      }),
    );
  });

  it('reads any bytes as such a project or a project format error', () => {
    const bytes = fc.oneof(
      fc.uint8Array({ maxLength: 64 }),
      projectJson.map((value) => new TextEncoder().encode(JSON.stringify(value))),
      // A saved project with one byte changed.
      fc
        .tuple(projectArbitrary, fc.nat(), fc.integer({ min: 0, max: 255 }))
        .map(([project, at, byte]) => {
          const saved = encodeProject(project);
          saved[at % saved.length] = byte;
          return saved;
        }),
    );
    fc.assert(
      fc.property(bytes, (input) => {
        const project = projectOrError(() => decodeProject(input));
        if (project) expect(decodeProject(encodeProject(project))).toEqual(project);
      }),
    );
  });
});
