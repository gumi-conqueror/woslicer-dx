import { computed, shallowRef, watch } from 'vue';
import { defineStore } from 'pinia';
import { preferenceStorage } from '../ui/preference-storage';
import { summarizeTaps } from '../core/calibration';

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
 *
 * While calibration is on, playback plays clicks on the grid and mutes the audio unless the
 * audio plays along, and each tap measures its time from the nearest click instead of adding a
 * marker. Playback starts when calibration starts and pauses when it ends.
 */
export const useCalibrationStore = defineStore('calibration', () => {
  const storage = preferenceStorage();
  /** How much later than the sound a tap comes, in milliseconds as heard. */
  const offsetMs = shallowRef(parseOffset(storage.readJson(STORAGE_KEY)));
  watch(offsetMs, (value) => {
    storage.write(STORAGE_KEY, value === 0 ? null : JSON.stringify(value));
  });
  const active = shallowRef(false);
  /** The audio plays along with the clicks. */
  const withAudio = shallowRef(false);
  /** How much later than its click each tap of this calibration came, in milliseconds. */
  const deviations = shallowRef<readonly number[]>([]);
  const summary = computed(() => summarizeTaps(deviations.value));
  function start(): void {
    deviations.value = [];
    active.value = true;
  }
  function stop(): void {
    active.value = false;
  }
  /** Clears the taps; the clicks go on. */
  function restart(): void {
    deviations.value = [];
  }
  function record(deviationMs: number): void {
    if (active.value) deviations.value = [...deviations.value, deviationMs];
  }
  /** Makes the median of the taps the tap offset and ends calibration. False without taps. */
  function apply(): boolean {
    if (!summary.value.count) return false;
    offsetMs.value = Math.round(summary.value.medianMs);
    stop();
    return true;
  }
  return { offsetMs, active, withAudio, deviations, summary, start, stop, restart, record, apply };
});
export type CalibrationStore = ReturnType<typeof useCalibrationStore>;
