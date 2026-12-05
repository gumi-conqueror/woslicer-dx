import type { AppCommand } from '../commands/commands';
import {
  boundCommands,
  gamepadControls,
  keyboardChords,
  yuanconControls,
  type KeyChord,
} from './bindings';
import type { GamepadControl } from './gamepad';
import type { YuanconGuideControl } from './yuancon/protocol';

/** The input devices that the recording guides describe. */
export type GuideDevice = 'keyboard' | 'gamepad' | 'yuancon';
/** A command of the recording mode, with the controls that run it on each device. */
export interface RecordingRow {
  command: AppCommand;
  keyboard: readonly KeyChord[];
  gamepad: readonly GamepadControl[];
  /** The turntable directions. The keys of the YuanCon are the recording keys 1–7. */
  yuancon: readonly YuanconGuideControl[];
}
/**
 * The commands that a device runs in recording mode, in the order of the binding table. The help
 * and the controls panel show them. The taps always show, because the recording keys 1–7 have
 * their own list.
 */
export function recordingRows(device: GuideDevice): RecordingRow[] {
  return boundCommands('recording')
    .map((command) => ({
      command,
      keyboard: keyboardChords(command, 'recording'),
      gamepad: gamepadControls(command, 'recording'),
      yuancon: yuanconControls(command).filter(
        (control): control is YuanconGuideControl =>
          control === 'positive' || control === 'negative',
      ),
    }))
    .filter((row) => row.command === 'recording-tap' || row[device].length > 0);
}
