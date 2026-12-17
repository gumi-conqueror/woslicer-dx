import { test } from 'vitest';
import assert from 'node:assert/strict';
import { DATA } from '../../src/i18n/generated.js';
import { LANGUAGES, detectLanguage, isLanguage } from '../../src/core/language.js';
import { messageEntries } from '../support/messages';

const placeholders = (text: unknown) =>
  [...String(text).matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

// The language menu and the first-start dialog list the languages in one standard order.
test('the manifest lists the languages in the order of their language codes', () => {
  assert.deepEqual(LANGUAGES, [...LANGUAGES].sort());
});

// scripts/gen-i18n.js only copies the dictionaries; these two tests are the check.
test('every language has the keys of English, in the same order', () => {
  const reference = messageEntries(DATA.en).map(([key]) => key);
  assert.ok(reference.length > 400, `the English dictionary looks short: ${reference.length}`);
  for (const language of LANGUAGES)
    assert.deepEqual(
      messageEntries(DATA[language]).map(([key]) => key),
      reference,
      language,
    );
});

test('every text is non-empty and keeps the placeholder names of English', () => {
  const english = new Map(messageEntries(DATA.en));
  for (const language of LANGUAGES)
    for (const [key, text] of messageEntries(DATA[language])) {
      assert.ok(typeof text === 'string' && text.trim(), `${language} ${key} is empty`);
      assert.deepEqual(
        placeholders(text),
        placeholders(english.get(key)),
        `${language} ${key} placeholders`,
      );
    }
});

// A menu command ends with … when it needs more input before it finishes; English decides.
test('a text ends with an ellipsis in every language or in none', () => {
  const english = messageEntries(DATA.en);
  for (const language of LANGUAGES) {
    const texts = new Map(messageEntries(DATA[language]));
    for (const [key, text] of english)
      assert.equal(
        String(texts.get(key)).endsWith('…'),
        String(text).endsWith('…'),
        `${language} ${key}`,
      );
  }
});

test('texts use the ellipsis character, and menu commands use one', () => {
  for (const language of LANGUAGES)
    for (const [key, text] of messageEntries(DATA[language])) {
      assert.ok(!String(text).includes('...'), `${language} ${key}: write … instead of three dots`);
      if (key.startsWith('menu.'))
        assert.ok(!String(text).endsWith('……'), `${language} ${key}: …… belongs in sentences only`);
    }
});

/** The Chinese UI term for each English term, in menus, help and messages alike. */
const CHINESE_TERMS = {
  marker: '切点',
  slice: '切片',
  project: '工程',
  panel: '面板',
  'recovery data': '恢复数据',
  playback: '播放',
  'go to': '跳到',
};
/** 项目 names the software project; 打点 places a marker with a tap. */
const CHINESE_TERM_EXCEPTIONS = new Set([
  'chrome.aboutProjectLink',
  'chrome.aboutProjectUnavailable',
  'recording.tap',
  'recording.yuanconHint',
]);

test('Chinese texts use the glossary term of each English term', () => {
  const chinese = new Map(messageEntries(DATA.zh));
  for (const [key, text] of messageEntries(DATA.en))
    for (const [english, term] of Object.entries(CHINESE_TERMS))
      if (
        !CHINESE_TERM_EXCEPTIONS.has(key) &&
        new RegExp(`\\b${english}s?\\b`, 'i').test(String(text))
      )
        assert.ok(
          String(chinese.get(key)).includes(term),
          `zh ${key}: write ${term} for "${english}". Only the software project (项目) and marker taps (打点) are exceptions, listed by key.`,
        );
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
