import { computed, shallowRef, watch } from 'vue';
import { defineStore } from 'pinia';
import {
  activeBindings,
  applyBindingOverrides,
  BINDINGS,
  bindingId,
  type Binding,
  type BindingOverride,
  type KeyChord,
} from './bindings';
import {
  chordBase,
  eventControl,
  GAMEPAD_CONTROLS,
  makesChords,
  MODIFIER,
  type GamepadControl,
  type GamepadEvent,
} from './gamepad';
import type { InputLayer } from '../commands/commands';
import { preferenceStorage } from '../ui/preference-storage';

/**
 * Local preference key; the value is `{ version: 2, overrides }`. Only changed rows are stored.
 * Version 2 has controller chords; the bindings of version 1 do not fit its controller layout.
 */
const STORAGE_KEY = 'woslicer.bindings';
const STORAGE_VERSION = 2;
export type RebindableDevice = 'keyboard' | 'gamepad';
type Overrides = Readonly<Record<string, BindingOverride>>;

/** Keys that open menus, move focus or cancel; users cannot bind them. */
export function reservedKey(chord: KeyChord, mnemonics: readonly string[]): boolean {
  const key = chord.key ?? chord.code ?? '';
  if (['Tab', 'Escape', 'Alt', 'Control', 'Shift', 'Meta', 'Process'].includes(key)) return true;
  return !!chord.alt && !chord.primary && mnemonics.includes(key.toLowerCase());
}
/**
 * The Menu button opens the menu and cancels recording, and LT is the modifier of chords; users
 * cannot bind them alone.
 */
export function reservedControl(control: GamepadControl): boolean {
  return control === 'menu' || control === MODIFIER;
}
/**
 * The control that a row of `layer` can hold, or `null` for a reserved control. A layer where the
 * modifier makes no chords takes the control of a chord alone.
 */
function bindableControl(control: GamepadControl, layer: InputLayer): GamepadControl | null {
  if (reservedControl(control)) return null;
  return makesChords(layer) ? control : (chordBase(control) ?? control);
}

function sameChord(a: KeyChord, b: KeyChord): boolean {
  return (
    (a.code ?? a.key?.toLowerCase()) === (b.code ?? b.key?.toLowerCase()) &&
    !!a.primary === !!b.primary &&
    !!a.alt === !!b.alt &&
    (a.shift === 'either' || b.shift === 'either' || !!a.shift === !!b.shift)
  );
}
function chordValue(value: unknown): KeyChord | null {
  if (typeof value !== 'object' || value === null) return null;
  const chord: Record<string, unknown> = { ...value };
  const key = typeof chord.key === 'string' ? chord.key : undefined;
  const code = typeof chord.code === 'string' ? chord.code : undefined;
  if (!key === !code || (key ?? code ?? '').length > 32) return null;
  return {
    ...(key === undefined ? { code } : { key }),
    ...(chord.primary === true ? { primary: true } : {}),
    ...(chord.alt === true ? { alt: true } : {}),
    ...(chord.shift === true || chord.shift === 'either' ? { shift: chord.shift } : {}),
  };
}
function controlValue(value: unknown, layer: InputLayer): GamepadControl | null {
  const control = GAMEPAD_CONTROLS.find((item) => item.id === value)?.id;
  return control && bindableControl(control, layer) === control ? control : null;
}

/** Validates stored overrides once; rows that no longer exist are dropped. */
export function parseOverrides(value: unknown): Record<string, BindingOverride> {
  const result: Record<string, BindingOverride> = {};
  if (typeof value !== 'object' || value === null || !('version' in value)) return result;
  if (value.version !== STORAGE_VERSION || !('overrides' in value)) return result;
  const stored = value.overrides;
  if (typeof stored !== 'object' || stored === null) return result;
  const layers = new Map(BINDINGS.map((binding) => [bindingId(binding), binding.layer]));
  const entries: [string, unknown][] = Object.entries(stored);
  for (const [id, entry] of entries) {
    const layer = layers.get(id);
    if (!layer || typeof entry !== 'object' || entry === null) continue;
    const fields: Record<string, unknown> = { ...entry };
    const override: BindingOverride = {};
    if (Array.isArray(fields.keyboard)) {
      const chords: unknown[] = fields.keyboard;
      override.keyboard = chords.flatMap((chord) => chordValue(chord) ?? []);
    }
    if (Array.isArray(fields.gamepad)) {
      const controls: unknown[] = fields.gamepad;
      override.gamepad = controls.flatMap((control) => controlValue(control, layer) ?? []);
    }
    result[id] = override;
  }
  return result;
}

/**
 * The user's key and controller bindings. A new binding takes its control
 * away from any other row of the same layer, so one control runs one command.
 */
export const useBindingOverrides = defineStore('binding-overrides', () => {
  const storage = preferenceStorage();
  const overrides = shallowRef<Overrides>(parseOverrides(storage.readJson(STORAGE_KEY)));
  /** Whether the user changed any binding. Only changed bindings are stored. */
  const customized = computed(() => Object.keys(overrides.value).length > 0);
  applyBindingOverrides(overrides.value);
  // Lookups must see a change at once: the next key press already uses it.
  watch(
    overrides,
    (value) => {
      applyBindingOverrides(value);
      const text = JSON.stringify({ version: STORAGE_VERSION, overrides: value });
      storage.write(STORAGE_KEY, customized.value ? text : null);
    },
    { flush: 'sync' },
  );
  /** Binds one control to a row, replacing its controls of that device. */
  function assign(
    row: Binding,
    device: RebindableDevice,
    control: KeyChord | GamepadControl,
  ): void {
    const next: Record<string, BindingOverride> = { ...overrides.value };
    // The active bindings already hold the overrides.
    for (const other of activeBindings()) {
      if (other.layer !== row.layer || bindingId(other) === bindingId(row)) continue;
      const controls = other[device] ?? [];
      const kept =
        device === 'keyboard'
          ? controls.filter(
              (item) =>
                typeof item !== 'object' ||
                typeof control !== 'object' ||
                !sameChord(item, control),
            )
          : controls.filter((item) => item !== control);
      if (kept.length !== controls.length)
        next[bindingId(other)] = { ...next[bindingId(other)], [device]: kept };
    }
    next[bindingId(row)] = { ...next[bindingId(row)], [device]: [control] };
    overrides.value = next;
  }
  function clear(row: Binding, device: RebindableDevice): void {
    overrides.value = {
      ...overrides.value,
      [bindingId(row)]: { ...overrides.value[bindingId(row)], [device]: [] },
    };
  }
  /** Restores the default controls of one row and device. */
  function restore(row: Binding, device: RebindableDevice): void {
    const next: Record<string, BindingOverride> = { ...overrides.value };
    const entry = { ...next[bindingId(row)] };
    delete entry[device];
    if (entry.keyboard || entry.gamepad) next[bindingId(row)] = entry;
    else delete next[bindingId(row)];
    overrides.value = next;
  }
  function restoreAll(): void {
    overrides.value = {};
  }
  /** The row and device waiting for its next control, while the user records one. */
  const capture = shallowRef<{ row: Binding; device: RebindableDevice } | null>(null);
  /**
   * While a controller binding is recorded, its next press is the new binding: a chord in
   * editing, the control alone in recording. LT waits for the press that makes a chord with it.
   * A reserved control, such as Menu, cancels. Returns whether the recording took the events.
   */
  function captureGamepad(events: readonly GamepadEvent[]): boolean {
    const target = capture.value;
    if (target?.device !== 'gamepad') return false;
    const press = events.find((event) => event.phase === 'press' && event.control !== MODIFIER);
    if (!press) return true;
    const control = bindableControl(eventControl(press), target.row.layer);
    if (control) assign(target.row, 'gamepad', control);
    capture.value = null;
    return true;
  }
  return { overrides, customized, assign, clear, restore, restoreAll, capture, captureGamepad };
});
