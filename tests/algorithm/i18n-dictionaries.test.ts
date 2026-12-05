import { test } from 'vitest';
import assert from 'node:assert/strict';
import { DATA } from '../../src/i18n/generated.js';
import { LANGUAGES, detectLanguage, isLanguage } from '../../src/core/language.js';

/** Every text of a dictionary with its dotted path, in file order. */
function leaves(value: unknown, path = ''): [string, unknown][] {
  if (typeof value !== 'object' || value === null) return [[path, value]];
  return Object.entries(value).flatMap(([key, child]) => leaves(child, `${path}.${key}`));
}
const placeholders = (text: unknown) =>
  [...String(text).matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

// scripts/gen-i18n.js only copies the dictionaries; these two tests are the check.
test('every language has the keys of English, in the same order', () => {
  const reference = leaves(DATA.en).map(([path]) => path);
  assert.ok(reference.length > 400, `the English dictionary looks short: ${reference.length}`);
  for (const language of LANGUAGES)
    assert.deepEqual(
      leaves(DATA[language]).map(([path]) => path),
      reference,
      language,
    );
});

test('every text is non-empty and keeps the placeholder names of English', () => {
  const english = new Map(leaves(DATA.en));
  for (const language of LANGUAGES)
    for (const [path, text] of leaves(DATA[language])) {
      assert.ok(typeof text === 'string' && text.trim(), `${language}${path} is empty`);
      assert.deepEqual(
        placeholders(text),
        placeholders(english.get(path)),
        `${language}${path} placeholders`,
      );
    }
});

// A menu command ends with … when it needs more input before it finishes; English decides.
test('a text ends with an ellipsis in every language or in none', () => {
  const english = leaves(DATA.en);
  for (const language of LANGUAGES) {
    const texts = new Map(leaves(DATA[language]));
    for (const [path, text] of english)
      assert.equal(
        String(texts.get(path)).endsWith('…'),
        String(text).endsWith('…'),
        `${language}${path}`,
      );
  }
});

test('texts use the ellipsis character, and menu commands use one', () => {
  for (const language of LANGUAGES)
    for (const [path, text] of leaves(DATA[language])) {
      assert.ok(!String(text).includes('...'), `${language}${path}: write … instead of three dots`);
      if (path.startsWith('.menu.'))
        assert.ok(!String(text).endsWith('……'), `${language}${path}: …… belongs in sentences only`);
    }
});

test('auto detection walks the preference list without per-locale fallback', () => {
  assert.equal(detectLanguage(['de-DE', 'ja-JP', 'ko']), 'ja');
  assert.equal(detectLanguage(['zh-TW', 'en']), 'zh');
  assert.equal(detectLanguage(['fr-FR', 'de-DE']), 'en');
  assert.equal(detectLanguage([]), 'en');
  assert.equal(detectLanguage(['ko']), 'ko');
});

test('isLanguage validates stored preferences', () => {
  assert.equal(isLanguage('ja'), true);
  assert.equal(isLanguage('ko'), true);
  assert.equal(isLanguage('zh'), true);
  assert.equal(isLanguage('fr'), false);
  assert.equal(isLanguage(null), false);
  assert.equal(isLanguage(7), false);
  assert.equal(isLanguage(''), false);
});
