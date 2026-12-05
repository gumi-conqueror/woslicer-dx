// Checks a commit message: one line `genre(module): summary`, with no body or
// footers. .husky/commit-msg runs it with the path of the message file.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const GENRES = [
  'feat',
  'fix',
  'perf',
  'refactor',
  'test',
  'docs',
  'build',
  'ci',
  'chore',
  'style',
  'revert',
];
const SUBJECT = new RegExp(`^(?:${GENRES.join('|')})\\([a-z0-9][a-z0-9-]*\\)!?: [a-z]`);
/** `git commit --verbose` drops this line and everything below it. */
const SCISSORS = /^# -+ >8 -+$/;
/** Autosquash commits disappear when their branch is rebased. */
const AUTOSQUASH = /^(?:fixup|squash|amend)! /;

/** Returns why the message is not valid, or undefined when it is valid. */
export function commitMessageProblem(text) {
  const lines = [];
  for (const line of text.split(/\r?\n/)) {
    if (SCISSORS.test(line)) break;
    if (!line.startsWith('#')) lines.push(line.trimEnd());
  }
  const written = lines.filter((line) => line !== '');
  if (written.length === 0) return 'the message is empty';
  if (AUTOSQUASH.test(written[0])) return undefined;
  if (written.length > 1)
    return 'write one line only: no body and no footers such as Co-authored-by';
  if (!SUBJECT.test(written[0]))
    return `"${written[0]}" does not have the form genre(module): summary`;
  return undefined;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problem = commitMessageProblem(readFileSync(process.argv[2], 'utf8'));
  if (problem) {
    console.error(`commit-msg: ${problem}.`);
    console.error('Write one line: genre(module): summary in the imperative mood, in lowercase.');
    console.error(`genre is one of: ${GENRES.join(', ')}. module names the changed area.`);
    process.exit(1);
  }
}
