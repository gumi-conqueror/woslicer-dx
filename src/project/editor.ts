import { parseProject } from './codec';
import type { ProjectDocument, ProjectFile } from './schema';

const HISTORY_LIMIT = 200;

export interface ProjectTransactionResult<T> {
  changed: boolean;
  value: T;
  revision: number;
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

/** Owns the one editable ProjectDocument and its bounded transaction history. */
export class ProjectEditor {
  private documentValue: ProjectFile;
  private savedValue: ProjectFile;
  private undoHistory: ProjectFile[] = [];
  private redoHistory: ProjectFile[] = [];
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

  transact<T>(edit: (draft: ProjectFile) => T): ProjectTransactionResult<T> {
    const before = this.documentValue;
    const draft = structuredClone(before);
    const value = edit(draft);
    const after = parseProject(draft);
    if (equal(before, after)) return { changed: false, value, revision: this.revisionValue };
    this.undoHistory.push(before);
    if (this.undoHistory.length > HISTORY_LIMIT) this.undoHistory.shift();
    this.redoHistory = [];
    this.documentValue = freeze(after);
    this.revisionValue++;
    return { changed: true, value, revision: this.revisionValue };
  }

  undo(): boolean {
    const previous = this.undoHistory.pop();
    if (!previous) return false;
    this.redoHistory.push(this.documentValue);
    this.documentValue = previous;
    this.revisionValue++;
    return true;
  }

  redo(): boolean {
    const next = this.redoHistory.pop();
    if (!next) return false;
    this.undoHistory.push(this.documentValue);
    this.documentValue = next;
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
