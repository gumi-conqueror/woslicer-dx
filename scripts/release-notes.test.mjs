import assert from 'node:assert/strict';
import { test } from 'node:test';
import { releaseNotes } from './release-notes.mjs';

test('release notes put the folded Chinese notes first and contain only the requested version', () => {
  const english =
    '# Changelog\n\n## 1.1.0 — 2026-11-21\n\n- Later change.\n\n## 1.0.0 — 2026-11-13\n\n### Added\n\n- Open projects.\n\n## 0.3.0\n\n- Old change.\n';
  const chinese =
    '# 变更日志\r\n\r\n## 1.0.0 — 2026-11-13\r\n\r\n### 修复\r\n\r\n- 正确保存名称。\r\n';
  assert.equal(
    releaseNotes('1.0.0', english, chinese),
    '<details>\n<summary>中文</summary>\n\n### 修复\n\n- 正确保存名称。\n\n</details>\n\n### Added\n\n- Open projects.\n',
  );
});

test('missing, duplicate and empty release entries stop note generation', () => {
  const valid = '## 1.0.0 — 2026-11-13\n\n- User-visible change.\n';
  const missing = /Expected one 1\.0\.0 release/;
  for (const [invalid, error] of [
    ['## 1.0.01 — 2026-11-13\n- Wrong version.', missing],
    ['## 1.1.0 — 2026-11-21\n- Later change.', missing],
    // A heading without a date is not a version entry.
    ['## 1.0.0\n- Change.', missing],
    ['## 1.0.0 — 2026-11-13\n\n## 0.3.0 — 2026-10-01\n- Old.', /1\.0\.0 release is empty/],
    [valid + valid, missing],
  ]) {
    assert.throws(() => releaseNotes('1.0.0', invalid, valid), error, invalid);
    assert.throws(() => releaseNotes('1.0.0', valid, invalid), error, invalid);
  }
});
