import { DATA } from '../../src/i18n/generated';
import type { Language } from '../../src/core/language';

/**
 * Every text of a dictionary with its message key, in file order. A key joins the names on the
 * path with dots, as in `menu.project`.
 */
export function messageEntries(dictionary: unknown, key = ''): [string, unknown][] {
  if (typeof dictionary !== 'object' || dictionary === null) return [[key, dictionary]];
  return Object.entries(dictionary).flatMap(([name, child]) =>
    messageEntries(child, key ? `${key}.${name}` : name),
  );
}

const dictionaries = new Map<Language, ReadonlyMap<string, unknown>>();
/**
 * The text of a message key, in English unless a language is given. Throws when the key names no
 * text.
 */
export function message(key: string, language: Language = 'en'): string {
  let texts = dictionaries.get(language);
  if (!texts) {
    texts = new Map(messageEntries(DATA[language]));
    dictionaries.set(language, texts);
  }
  const text = texts.get(key);
  if (typeof text !== 'string') throw new Error(`${language} has no text for ${key}`);
  return text;
}
