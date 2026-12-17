// Checks the structure of the English and Chinese changelogs. People review the wording.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const { VERSION } = createRequire(import.meta.url)('./check-version.js');

/** The sections that a version entry can have, in this order, with their Chinese names. */
const SECTIONS = [
  ['Before upgrading', '升级前'],
  ['Added', '新增'],
  ['Changed', '调整'],
  ['Fixed', '修复'],
];
const HEADING = /^## (\S+) — (\d{4}-\d{2}-\d{2})$/;
/** A changelog entry describes a version; it does not say that the version is unreleased. */
const RELEASE_STATE = /unreleased|pre-?release|未发布|预发布/i;

/** The version entries of a changelog, with their sections and the number of items in each. */
function entries(text) {
  const result = [];
  let entry;
  let section;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('## ')) {
      entry = { heading: line, sections: [], loose: [] };
      result.push(entry);
      section = undefined;
    } else if (!entry) {
      continue; // title and language links
    } else if (line.startsWith('### ')) {
      section = { name: line.slice(4), items: 0 };
      entry.sections.push(section);
    } else if (line.startsWith('- ') && section) {
      section.items++;
    } else if (line.trim() && section) {
      entry.loose.push(line);
    }
  }
  return result;
}

/** The prerelease kinds in their order. A final version comes after them. */
const KINDS = ['alpha', 'beta', 'rc'];
/** [major, minor, patch, kind, number]: the index of the kind, or `KINDS.length` for a final version. */
function rank(version) {
  const parts = VERSION.exec(version);
  const index = KINDS.findIndex((name) => version.includes(`-${name}.`));
  const kind = index < 0 ? KINDS.length : index;
  return [Number(parts[1]), Number(parts[2]), Number(parts[3]), kind, Number(parts[4] ?? 0)];
}
const newer = (a, b) => {
  const difference = rank(a)
    .map((part, index) => part - rank(b)[index])
    .find((part) => part);
  return (difference ?? 0) > 0;
};
const core = (version) => version.split('-')[0];
const kind = (version) => rank(version)[3];

/** Returns one line for each structure problem in the pair of changelogs. */
export function changelogProblems(english, chinese) {
  const problems = [];
  const en = entries(english);
  const zh = entries(chinese);
  for (const [file, list] of [
    ['CHANGELOG.md', en],
    ['CHANGELOG.zh-CN.md', zh],
  ]) {
    for (const entry of list) {
      const version = HEADING.exec(entry.heading)?.[1];
      if (!version || !VERSION.test(version))
        problems.push(`${file}: "${entry.heading}" is not "## <version> — <yyyy-mm-dd>"`);
      for (const line of entry.loose)
        problems.push(`${file}: "${line}" is not an item; write each change as one "- " line`);
    }
    const text = file === 'CHANGELOG.md' ? english : chinese;
    for (const line of text.split(/\r?\n/))
      if (!line.startsWith('#') && RELEASE_STATE.test(line))
        problems.push(`${file}: "${line}" says that a version is unreleased or a prerelease`);
  }
  if (problems.length) return problems;

  const headings = (list) => list.map((entry) => entry.heading).join('\n');
  if (headings(en) !== headings(zh))
    problems.push('both changelogs list the same versions and dates in the same order');
  const versions = en.map((entry) => HEADING.exec(entry.heading)[1]);
  for (let index = 1; index < versions.length; index++) {
    const [previous, version] = [versions[index - 1], versions[index]];
    if (!newer(previous, version)) problems.push(`${version} is listed after ${previous}`);
    if (
      kind(version) < KINDS.length &&
      (core(version) !== core(versions[0]) || kind(version) !== kind(versions[0]))
    )
      problems.push(
        `${version}: merge the earlier prerelease entries into one entry before the first beta, the first release candidate and the final version`,
      );
  }

  en.forEach((entry, index) => {
    const names = entry.sections.map((section) => section.name);
    const order = SECTIONS.map(([name]) => name).filter((name) => names.includes(name));
    if (names.join() !== order.join())
      problems.push(
        `${entry.heading}: sections are ${SECTIONS.map(([name]) => name).join(', ')}, in this order`,
      );
    const translated = zh[index]?.sections ?? [];
    entry.sections.forEach((section, position) => {
      const other = translated[position];
      const chineseName = SECTIONS.find(([name]) => name === section.name)?.[1];
      if (section.items === 0) problems.push(`${entry.heading}: "${section.name}" is empty`);
      if (!other || other.name !== chineseName)
        problems.push(
          `${entry.heading}: the Chinese entry needs "${chineseName}" for "${section.name}"`,
        );
      else if (other.items !== section.items)
        problems.push(
          `${entry.heading}: "${section.name}" has ${section.items} items, "${other.name}" ${other.items}`,
        );
    });
    if (translated.length > entry.sections.length)
      problems.push(`${entry.heading}: the Chinese entry has more sections than the English entry`);
  });
  return problems;
}

test('both changelogs have the same versions, sections and number of changes', () => {
  const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  assert.deepEqual(changelogProblems(read('CHANGELOG.md'), read('CHANGELOG.zh-CN.md')), []);
});

test('the changelog check reports what people get wrong', () => {
  const english = [
    '# Changelog',
    '## 2.0.0-beta.2 — 2026-12-09',
    '### Fixed',
    '- Fix the fade.',
    '### Added',
    '- Add tracks.',
    '## 2.0.0-alpha.9 — 2026-12-01',
    '### Changed',
    '## 1.2.0 — 2026-11-25',
    '### Added',
    '- Add a wheel.',
  ].join('\n');
  const chinese = english
    .replace('# Changelog', '# 变更日志')
    .replace('### Fixed', '### 修复')
    .replace('### Added\n- Add tracks.', '### 新增\n- 添加音轨。\n- 多余。')
    .replace('### Changed', '### 调整')
    .replace('### Added\n- Add a wheel.', '### 新增\n- 添加转盘。');
  assert.deepEqual(changelogProblems(english, chinese), [
    '2.0.0-alpha.9: merge the earlier prerelease entries into one entry before the first beta, the first release candidate and the final version',
    '## 2.0.0-beta.2 — 2026-12-09: sections are Before upgrading, Added, Changed, Fixed, in this order',
    '## 2.0.0-beta.2 — 2026-12-09: "Added" has 1 items, "新增" 2',
    '## 2.0.0-alpha.9 — 2026-12-01: "Changed" is empty',
  ]);
  // The first release candidate also takes in the entries of the betas.
  const candidate = [
    '## 2.0.0-rc.1 — 2026-12-18',
    '### Added',
    '- Add tracks.',
    '## 2.0.0-beta.7 — 2026-12-17',
    '### Added',
    '- Add a wheel.',
  ].join('\n');
  assert.deepEqual(changelogProblems(candidate, candidate.replaceAll('Added', '新增')), [
    '2.0.0-beta.7: merge the earlier prerelease entries into one entry before the first beta, the first release candidate and the final version',
  ]);
  assert.deepEqual(
    changelogProblems('## Unreleased\n### Added\n- New.', '## 未发布\n### 新增\n- 新。'),
    [
      'CHANGELOG.md: "## Unreleased" is not "## <version> — <yyyy-mm-dd>"',
      'CHANGELOG.zh-CN.md: "## 未发布" is not "## <version> — <yyyy-mm-dd>"',
    ],
  );
});
