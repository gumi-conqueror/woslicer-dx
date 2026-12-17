import { computed, shallowRef, watch } from 'vue';
import { defineStore } from 'pinia';
import { isAppCommand, runsWithoutInput, type AppCommand } from '../commands/commands';
import { DEFAULT_WHEELS, WHEEL_SLOTS, type WheelSlots } from './wheel';
import { preferenceStorage } from '../ui/preference-storage';

/** Local preference key; the value is `{ version: 1, wheels }`. Absent means the defaults. */
const STORAGE_KEY = 'woslicer.wheels';
const STORAGE_VERSION = 1;
export const MAX_WHEELS = 4;

/**
 * Commands that a wheel slot can hold: every command that runs without the input of a press,
 * except the command that opens the wheel.
 */
export function wheelCommand(value: unknown): value is AppCommand {
  return isAppCommand(value) && runsWithoutInput(value) && value !== 'open-wheel';
}

/** Validates stored wheels once; unknown commands become empty slots. */
export function parseWheels(value: unknown): WheelSlots[] | null {
  if (typeof value !== 'object' || value === null || !('version' in value) || !('wheels' in value))
    return null;
  if (value.version !== STORAGE_VERSION || !Array.isArray(value.wheels)) return null;
  const wheels: unknown[] = value.wheels;
  if (wheels.length < 1 || wheels.length > MAX_WHEELS) return null;
  const parsed: WheelSlots[] = [];
  for (const wheel of wheels) {
    if (!Array.isArray(wheel) || wheel.length !== WHEEL_SLOTS) return null;
    const slots: unknown[] = wheel;
    parsed.push(slots.map((slot) => (wheelCommand(slot) ? slot : null)));
  }
  return parsed;
}

/** The user's command wheel layouts, kept in local preferences. */
export const useWheelLayout = defineStore('wheel-layout', () => {
  const storage = preferenceStorage();
  const wheels = shallowRef<readonly WheelSlots[]>(
    parseWheels(storage.readJson(STORAGE_KEY)) ?? DEFAULT_WHEELS,
  );
  /** Whether the user changed the wheels. Only changed wheels are stored. */
  const customized = computed(() => wheels.value !== DEFAULT_WHEELS);
  watch(wheels, (value) => {
    const text = JSON.stringify({ version: STORAGE_VERSION, wheels: value });
    storage.write(STORAGE_KEY, customized.value ? text : null);
  });
  function setSlot(page: number, slot: number, command: AppCommand | null): void {
    wheels.value = wheels.value.map((wheel, index) =>
      index === page ? wheel.map((current, i) => (i === slot ? command : current)) : wheel,
    );
  }
  function addWheel(): void {
    if (wheels.value.length < MAX_WHEELS)
      wheels.value = [...wheels.value, Array.from({ length: WHEEL_SLOTS }, () => null)];
  }
  function removeWheel(page: number): void {
    if (wheels.value.length > 1) wheels.value = wheels.value.filter((_, index) => index !== page);
  }
  function reset(): void {
    wheels.value = DEFAULT_WHEELS;
  }
  return { wheels, customized, setSlot, addWheel, removeWheel, reset };
});
