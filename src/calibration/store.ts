import { shallowRef, watch } from 'vue';
import { defineStore } from 'pinia';
import { preferenceStorage } from '../ui/preference-storage';

/** Local preference key; the value is the tap offset in milliseconds. Absent means 0. */
const STORAGE_KEY = 'woslicer.tapOffset';
/** A stored offset beyond this is not a delay of sound, reaction and keys. */
const MAX_OFFSET_MS = 2000;

/** Validates a stored tap offset once; any other value counts as no offset. */
function parseOffset(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_OFFSET_MS
    ? value
    : 0;
}

/**
 * Tap calibration. The tap offset measures the delays of this device and of the person who
 * taps, not of a project, so it stays on this device when projects open and close.
 */
export const useCalibrationStore = defineStore('calibration', () => {
  const storage = preferenceStorage();
  /** How much later than the sound a tap comes, in milliseconds as heard. */
  const offsetMs = shallowRef(parseOffset(storage.readJson(STORAGE_KEY)));
  watch(offsetMs, (value) => {
    storage.write(STORAGE_KEY, value === 0 ? null : JSON.stringify(value));
  });
  return { offsetMs };
});
export type CalibrationStore = ReturnType<typeof useCalibrationStore>;
