import creditLinks from './about-links.json';
import type { Language } from '../core/language';

export { creditLinks };
/** `report-<language>` is the problem report form of that language in the project repository. */
export type AboutLink = 'project' | `report-${Language}` | keyof typeof creditLinks;

/** The problem report form of a language. `src-tauri/src/about.rs` builds the same address. */
export function reportUrl(repositoryUrl: string, language: Language): string {
  return `${repositoryUrl}/issues/new?template=report-${language}.yml`;
}
