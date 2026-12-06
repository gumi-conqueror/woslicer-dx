import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { pendingMessage, pendingUpdates } from './release-dependencies.mjs';

const pull = (number, login, created_at, state = 'open') => ({
  number,
  title: `chore(deps): update ${number}`,
  html_url: `https://github.com/owner/project/pull/${number}`,
  state,
  created_at,
  user: { login },
});
const numbers = (pulls) => pulls.map((item) => item.number);

test('finds the open pull requests of Dependabot only', () => {
  const pulls = [
    pull(1, 'dependabot[bot]', '2026-12-05T08:07:26Z'),
    pull(2, 'someone', '2026-12-05T09:00:00Z'),
    pull(3, 'dependabot[bot]', '2026-12-05T10:00:00Z', 'closed'),
  ];
  assert.deepEqual(numbers(pendingUpdates(pulls)), [1]);
});

test('leaves a pull request that Dependabot opened after the release commit for the next release', () => {
  const pulls = [
    pull(1, 'dependabot[bot]', '2026-12-06T10:24:14Z'),
    pull(2, 'dependabot[bot]', '2026-12-06T15:57:00Z'),
  ];
  // The release commit at 15:41:20 UTC.
  assert.deepEqual(numbers(pendingUpdates(pulls, '2026-12-07T00:41:20+09:00')), [1]);
});

test('fails when the release time is missing or not a time', () => {
  assert.throws(() => pendingUpdates([], ''), /Not a time/);
  assert.throws(() => pendingUpdates([], 'yesterday'), /Not a time/);
});

test('the pull request from dev to main and the release workflow run the check', () => {
  for (const name of ['build.yml', 'release.yml'])
    assert.match(
      readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8'),
      /^\s+run: node scripts\/release-dependencies\.mjs\b/m,
      `${name}: each release takes in the Dependabot updates first; keep this check`,
    );
});

test('names the runbook and each pull request in the message', () => {
  const message = pendingMessage([pull(80, 'dependabot[bot]', '2026-12-06T10:24:14Z')]);
  assert.match(message, /docs\/RELEASING\.md/);
  assert.match(
    message,
    /^#80 chore\(deps\): update 80 https:\/\/github\.com\/owner\/project\/pull\/80$/m,
  );
});
