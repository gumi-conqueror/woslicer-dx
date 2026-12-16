import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const { languages } = JSON.parse(readFileSync('src/i18n/languages.json', 'utf8'));

// The report button opens `report-<language>.yml` (src/platform/about-links.ts). The form
// tells where the app copies the diagnostics, in the terms of that language's UI.
test('each application language has a report form that names its UI path', () => {
  for (const { id } of languages) {
    const form = readFileSync(`.github/ISSUE_TEMPLATE/report-${id}.yml`, 'utf8');
    const { menu, support } = JSON.parse(readFileSync(`src/i18n/${id}.json`, 'utf8'));
    assert.ok(
      form.includes(`${menu.help} → ${menu.troubleshoot} → ${support.report}`),
      `report-${id}.yml names the UI path of the report button`,
    );
    assert.match(form, /id: feeling\n(?:.*\n)*?\s+required: true/, `report-${id}.yml`);
  }
});
