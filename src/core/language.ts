/** Language metadata and preference matching shared by UI and tests. */
import { MANIFEST } from '../i18n/generated.js';

/** Every shipped language, as declared by the i18n manifest. */
export type Language = (typeof MANIFEST.languages)[number]['id'];

/** Every shipped language, in selector order. */
export const LANGUAGES: readonly Language[] = MANIFEST.languages.map((entry) => entry.id);

/** One manifest field per language. The entries are the manifest's own languages, so the record is complete. */
const record = (field: 'label' | 'docLang') =>
  Object.fromEntries(MANIFEST.languages.map((entry) => [entry.id, entry[field]])) as Record<
    Language,
    string
  >;

/** Selector label per language (the language's own name). */
export const LANGUAGE_LABELS = record('label');

/** BCP-47 tag for the root element, per UI language. */
export const DOC_LANG = record('docLang');

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value);
}

/** Picks the first shipped language in the user's ordered locale preferences. */
export function detectLanguage(locales: readonly string[]): Language {
  for (const locale of locales ?? []) {
    const tag = String(locale ?? '').toLowerCase();
    for (const lang of LANGUAGES) {
      if (tag === lang || tag.startsWith(lang + '-')) return lang;
    }
  }
  return 'en';
}
