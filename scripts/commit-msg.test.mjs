import assert from 'node:assert/strict';
import test from 'node:test';
import { commitMessageProblem } from './commit-msg.mjs';

test('one line of the form genre(module): summary is valid', () => {
  for (const message of [
    'feat(timeline): draw a rough waveform while a track decodes\n',
    'chore(release): prepare version 2.0.0-beta.1',
    'fix(audio-decode)!: reject truncated frames\n\n',
    'fixup! feat(timeline): draw a rough waveform\n\nmore text',
  ])
    assert.equal(commitMessageProblem(message), undefined, message);
});

test('comment lines and the text below the scissors line are not part of the message', () => {
  const message = [
    'test(tooling): check commit messages',
    '# Please enter the commit message for your changes.',
    '# ------------------------ >8 ------------------------',
    'diff --git a/x b/x',
  ].join('\n');
  assert.equal(commitMessageProblem(message), undefined);
});

test('a missing module, an unknown genre, a capital letter, a body or a footer is invalid', () => {
  for (const message of [
    'feat: integrate the restyled themes',
    'Merge remote-tracking branch origin/dev into feature/multitrack',
    'update(ui): change the colors',
    'feat(ui): Change the colors',
    'feat(UI): change the colors',
    'fix(export): keep the fade\n\nThe old fade cut the tail.',
    'fix(export): keep the fade\n\nCo-Authored-By: Someone <someone@example.com>',
    '# only a comment\n',
  ])
    assert.ok(commitMessageProblem(message), message);
});
