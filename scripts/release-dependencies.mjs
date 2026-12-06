// A release takes in the dependency updates of Dependabot first (docs/RELEASING.md). The pull
// request from dev to main and the release workflow run this check on GitHub, so the rule applies
// to each release, from any environment.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

/**
 * The open Dependabot pull requests in `pulls`, which have the fields of the GitHub REST API. With
 * `before`, only those that Dependabot opened before that time. A later one goes into the next
 * release.
 */
export function pendingUpdates(pulls, before) {
  const limit = before === undefined ? Infinity : Date.parse(before);
  assert.ok(!Number.isNaN(limit), `Not a time: ${before}`);
  return pulls.filter(
    (pull) =>
      pull.state === 'open' &&
      pull.user?.login === 'dependabot[bot]' &&
      Date.parse(pull.created_at) < limit,
  );
}

/** What to do, then one line for each pull request. */
export function pendingMessage(pulls) {
  return [
    'Before a release, merge each open Dependabot pull request into dev after its checks pass, or close it and give the reason (docs/RELEASING.md). Then run this check again.',
    ...pulls.map((pull) => `#${pull.number} ${pull.title} ${pull.html_url}`),
  ].join('\n');
}

if (import.meta.main) {
  // Optional: the time of the release commit.
  const [before] = process.argv.slice(2);
  const repository = process.env.GITHUB_REPOSITORY ?? '{owner}/{repo}';
  const lines = execFileSync(
    'gh',
    [
      'api',
      '--paginate',
      `repos/${repository}/pulls?state=open&per_page=100`,
      '--jq',
      '.[] | {number, title, html_url, state, created_at, user: {login: .user.login}}',
    ],
    { encoding: 'utf8', timeout: 30000 },
  );
  const pulls = lines
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  const pending = pendingUpdates(pulls, before);
  if (pending.length) {
    console.error(pendingMessage(pending));
    process.exitCode = 1;
  } else console.log('No Dependabot pull request is open for this release.');
}
