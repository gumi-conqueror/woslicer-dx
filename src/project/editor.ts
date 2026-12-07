import type { HistoryKey } from '../core/messages';
import { parseProject } from './codec';
import type { ProjectDocument, ProjectFile } from './schema';

const HISTORY_LIMIT = 200;

export interface ProjectTransactionResult<T> {
  changed: boolean;
  value: T;
}

/** A document that undo or redo restores, and the name of the edit between it and the next one. */
interface HistoryEntry {
  document: ProjectFile;
  step: HistoryKey;
}

function equal(left: ProjectDocument, right: ProjectDocument): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function freeze(document: ProjectFile): ProjectFile {
  function visit(value: unknown): void {
    if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return;
    for (const child of Object.values(value)) visit(child);
    Object.freeze(value);
  }
  visit(document);
  return document;
}

/** Owns the one editable ProjectDocument and its bounded history of named edits. */
export class ProjectEditor {
  private documentValue: ProjectFile;
  private savedValue: ProjectFile;
  private undoHistory: HistoryEntry[] = [];
  private redoHistory: HistoryEntry[] = [];
  private revisionValue = 0;

  constructor(document: ProjectDocument) {
    this.documentValue = freeze(parseProject(document));
    this.savedValue = this.documentValue;
  }

  get document(): ProjectDocument {
    return this.documentValue;
  }
  get revision(): number {
    return this.revisionValue;
  }
  get isDirty(): boolean {
    return !equal(this.documentValue, this.savedValue);
  }
  get canUndo(): boolean {
    return this.undoHistory.length > 0;
  }
  get canRedo(): boolean {
    return this.redoHistory.length > 0;
  }
  /** The names of the edits that undo reverts, the most recent first. */
  get undoSteps(): HistoryKey[] {
    return this.undoHistory.map((entry) => entry.step).reverse();
  }
  /** The names of the edits that redo applies again, the next one first. */
  get redoSteps(): HistoryKey[] {
    return this.redoHistory.map((entry) => entry.step).reverse();
  }

  /** Edits a copy of the document. A change becomes one undo step with the name `step`. */
  transact<T>(step: HistoryKey, edit: (draft: ProjectFile) => T): ProjectTransactionResult<T> {
    const before = this.documentValue;
    const draft = structuredClone(before);
    const value = edit(draft);
    const after = parseProject(draft);
    if (equal(before, after)) return { changed: false, value };
    this.undoHistory.push({ document: before, step });
    if (this.undoHistory.length > HISTORY_LIMIT) this.undoHistory.shift();
    this.redoHistory = [];
    this.documentValue = freeze(after);
    this.revisionValue++;
    return { changed: true, value };
  }

  /** Reverts the last `steps` edits, or all edits when there are fewer. */
  undo(steps = 1): boolean {
    return this.travel(this.undoHistory, this.redoHistory, steps);
  }

  /** Applies the next `steps` reverted edits again, or all of them when there are fewer. */
  redo(steps = 1): boolean {
    return this.travel(this.redoHistory, this.undoHistory, steps);
  }

  /** Moves `steps` entries from `from` to `to`; each move swaps in the document of the entry. */
  private travel(from: HistoryEntry[], to: HistoryEntry[], steps: number): boolean {
    let moved = 0;
    while (moved < steps) {
      const entry = from.pop();
      if (!entry) break;
      to.push({ document: this.documentValue, step: entry.step });
      this.documentValue = entry.document;
      moved++;
    }
    if (!moved) return false;
    this.revisionValue++;
    return true;
  }

  markSaved(revision: number): boolean {
    if (revision !== this.revisionValue) return false;
    this.savedValue = this.documentValue;
    return true;
  }

  replace(document: ProjectDocument, options: { saved?: boolean } = {}): void {
    this.documentValue = freeze(parseProject(document));
    if (options.saved !== false) this.savedValue = this.documentValue;
    this.undoHistory = [];
    this.redoHistory = [];
    this.revisionValue++;
  }
}
