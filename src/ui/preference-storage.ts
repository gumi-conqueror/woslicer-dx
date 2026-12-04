/** The part of `Storage` that preferences use. */
export type PreferenceStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * Preferences that stay on this device, in the browser's local storage unless a caller
 * passes another store. Private browsing may deny the storage: then a read gives `null`
 * and a write does nothing, so a choice still applies until the page closes.
 */
export function preferenceStorage(store?: PreferenceStore | null) {
  let target: PreferenceStore | null = null;
  try {
    target = (store === undefined ? globalThis.localStorage : store) ?? null;
  } catch {
    /* denied */
  }
  /** The stored text of a key. A store that fails to read counts as absent from then on. */
  function read(key: string): string | null {
    try {
      return target?.getItem(key) ?? null;
    } catch {
      target = null;
      return null;
    }
  }
  /** The stored JSON value of a key; `null` when it is absent or not JSON. */
  function readJson(key: string): unknown {
    try {
      return JSON.parse(read(key) ?? 'null');
    } catch {
      return null;
    }
  }
  /** Stores the text of a key; `null` removes the key. */
  function write(key: string, value: string | null): void {
    try {
      if (value === null) target?.removeItem(key);
      else target?.setItem(key, value);
    } catch {
      /* denied */
    }
  }
  return { read, readJson, write, available: () => target !== null };
}
