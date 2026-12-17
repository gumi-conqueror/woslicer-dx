import creditLinks from './about-links.json';
import reportForm from './report-form.json';
import type { Language } from '../core/language';

export { creditLinks };
/** `report-<language>` is the problem report form of that language in the project repository. */
export type AboutLink = 'project' | `report-${Language}` | keyof typeof creditLinks;

/**
 * The problem report form of a language. `report-form.json` gives its address in the repository;
 * `src-tauri/src/about.rs` reads the same file.
 */
export function reportUrl(repositoryUrl: string, language: Language): string {
  return repositoryUrl + reportForm.path.replaceAll('{language}', language);
}
