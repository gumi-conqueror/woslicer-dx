import { test } from 'vitest';
import assert from 'node:assert/strict';
import { stepId, formatId, renumber, markerNextId } from '../../src/core/formats/numbering';
import { assignDefinitions } from '../../src/core/notes/definition-assignment';

/** Reads a two-character base-36 number in the test text. */
const parseId = (text: string): number => parseInt(text, 36);
test('restricted numbering steps through hexadecimal digits and wraps after FF', () => {
  assert.equal(formatId(stepId(15, 1, 'restricted')), '10');
  assert.equal(formatId(stepId(parseId('FF'), 1, 'restricted')), '00');
  assert.equal(formatId(stepId(0, -1, 'restricted')), 'FF');
  assert.deepEqual(renumber([30, 900], 14, 'restricted'), [14, 15]);
});

test('extended numbering wraps after ZZ', () => {
  assert.equal(stepId(1295, 1, 'extended'), 0);
  assert.equal(stepId(0, -1, 'extended'), 1295);
  assert.deepEqual(renumber([1295, 0], 1, 'extended'), [1, 2]);
});

test('extended numbering stays exact at the largest accepted step', () => {
  // 2^53 ≡ 608 (mod 1296), so 2 + (2^53 − 1) ≡ 609, and 609 − (2^53 − 1) ≡ 2.
  assert.equal(stepId(2, Number.MAX_SAFE_INTEGER, 'extended'), 609);
  assert.equal(stepId(609, -Number.MAX_SAFE_INTEGER, 'extended'), 2);
});

test('formats numbers as two uppercase base-36 digits', () => {
  assert.deepEqual([0, 10, 36, 1295].map(formatId), ['00', '0A', '10', 'ZZ']);
});

test('marker clip numbers skip low digits G-Z only in restricted numbering', () => {
  assert.equal(markerNextId(parseId('0F'), 'restricted'), parseId('10'));
  assert.equal(markerNextId(parseId('FF'), 'restricted'), parseId('G0'));
  assert.equal(markerNextId(parseId('0F'), 'extended'), parseId('0G'));
  assert.equal(markerNextId(parseId('ZZ'), 'extended'), parseId('00'));
});
test('approved restricted entry transitions', () => {
  const cases = [
    ['0G', '10', '0F'],
    ['0H', '10', 'F0'],
    ['0Z', '10', 'F0'],
    ['1Z', '20', '00'],
    ['FG', '00', 'FF'],
    ['FZ', '00', 'E0'],
    ['G0', '01', 'FF'],
    ['G1', '02', '00'],
    ['GF', '00', '0E'],
    ['GG', '00', '0F'],
    ['Z0', '01', '0F'],
    ['ZZ', '00', '00'],
  ] as const;
  for (const [input, forward, backward] of cases) {
    assert.equal(formatId(stepId(parseId(input), 1, 'restricted')), forward, input);
    assert.equal(formatId(stepId(parseId(input), -1, 'restricted')), backward, input);
  }
});

test('all restricted entries retain zero and compose directional steps', () => {
  for (let id = 0; id < 1296; id++) {
    assert.equal(stepId(id, 0, 'restricted'), id);
    assert.deepEqual(renumber([0], id, 'restricted'), [id]);
    for (const direction of [-1, 1]) {
      let successive = id;
      for (let count = 1; count <= 513; count++) {
        successive = stepId(successive, direction, 'restricted');
        assert.ok(Number.isInteger(successive) && successive >= 0 && successive < 1296);
        assert.equal(stepId(id, direction * count, 'restricted'), successive);
      }
    }
  }
});

test('invalid numeric identifiers and offsets retain rejection conventions', () => {
  for (const id of [-1, 0.5, NaN, Infinity, -Infinity, 1296]) {
    for (const mode of ['restricted', 'extended'] as const) {
      for (const offset of [-1, 0, 1]) {
        assert.throws(() => stepId(id, offset, mode), {
          name: 'RangeError',
          message: 'Invalid definition identifier',
        });
      }
      assert.throws(() => renumber([0], id, mode), RangeError);
    }
  }
  for (const delta of [0.5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => stepId(parseId('0Z'), delta, 'restricted'), {
      name: 'RangeError',
      message: 'Invalid step',
    });
  }
});

test('ordinary restricted cycle remains exhaustive', () => {
  const digits = '0123456789ABCDEF';
  const cycle = [...digits].flatMap((high) => [...digits].map((low) => parseId(high + low)));
  for (const [index, id] of cycle.entries()) {
    assert.equal(stepId(id, 1, 'restricted'), cycle[(index + 1) % 256]);
    assert.equal(stepId(id, -1, 'restricted'), cycle[(index + 255) % 256]);
    assert.equal(stepId(stepId(id, 1, 'restricted'), -1, 'restricted'), id);
    assert.equal(stepId(stepId(id, -1, 'restricted'), 1, 'restricted'), id);
    assert.equal(stepId(id, 256, 'restricted'), id);
    assert.equal(stepId(id, -256, 'restricted'), id);
  }
});

test('definition assignment numbers the sounds in restricted order', () => {
  const notes = [
    { sourceId: 'later', onset: 480, duration: 90, pitch: 62, velocity: 80 },
    { sourceId: 'earlier', onset: 0, duration: 60, pitch: 60, velocity: 70 },
  ];
  const sounds = [
    { soundId: 7, sourceIds: ['later'], onset: 900, duration: 90, pitch: 62, velocity: 80 },
    { soundId: 3, sourceIds: ['earlier'], onset: 100, duration: 60, pitch: 60, velocity: 70 },
  ];
  // After FG, restricted numbering continues at 00. Extended numbering would continue at FH.
  const result = assignDefinitions(notes, sounds, {
    sharing: false,
    freeGap: 0,
    firstDefinition: parseId('FG'),
    numbering: 'restricted',
  });
  assert.deepEqual(result.definitions, [
    { definitionId: parseId('FG'), soundId: 7 },
    { definitionId: parseId('00'), soundId: 3 },
  ]);
  assert.deepEqual(result.assignments, [
    { sourceId: 'later', definitionId: parseId('FG') },
    { sourceId: 'earlier', definitionId: parseId('00') },
  ]);
});
