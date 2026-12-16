import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createPlayback, type Playback } from '../../src/playback';
import type { CalibrationStore } from '../../src/calibration/store';
import type { EditorStore } from '../../src/slicing/editor-store';
import type { WorkspaceAudio } from '../../src/workspace/workspace';
import { handleKeyDown } from '../../src/input/keyboard';
import { audioFile, createTestApp, processorEngine } from '../support/app';
import { AudioContextDouble, contexts, stubAnimationFrames } from '../support/web-audio';

const owners: Playback[] = [];
let frames: ReturnType<typeof stubAnimationFrames>;
beforeEach(() => {
  contexts.length = 0;
  vi.stubGlobal('AudioContext', AudioContextDouble);
  frames = stubAnimationFrames();
});
afterEach(() => {
  for (const owner of owners.splice(0)) owner.dispose();
  vi.unstubAllGlobals();
  // The tap offset is a preference of the device.
  localStorage.clear();
});
/** The real playback on the audio doubles; the test releases it when it ends. */
function listening(
  editor: EditorStore,
  audio: Pick<WorkspaceAudio, 'currentEngine'>,
  calibration: CalibrationStore,
): Playback {
  const playback = createPlayback(editor, audio, calibration);
  owners.push(playback);
  return playback;
}
/** Ten seconds of audio at 48 kHz in the test app, with the real playback. */
async function calibrating() {
  const app = createTestApp(processorEngine, listening);
  await app.workspace.loadAudio(audioFile('calibration.wav', 480000));
  const context = contexts.at(-1);
  if (!context) throw new Error('Missing audio context');
  return { ...app, context };
}
/**
 * The clicks that sound: their pitch and their time on the audio clock. A click that
 * playback cancels before its time is cut off from the output.
 */
function clicks(context: AudioContextDouble): { hz: number; time: number }[] {
  return context.oscillators
    .filter((node) => node.disconnect.mock.calls.length === 0)
    .map((node) => ({ hz: node.frequency.value, time: at(Number(node.start.mock.calls[0]?.[0])) }));
}
/** A time of the audio clock to the microsecond, so that times from other sums compare equal. */
const at = (seconds: number) => Math.round(seconds * 1e6) / 1e6;

it('starts playback with clicks on the grid, and the clicks stay on the grid at another rate', async () => {
  const { editor, calibration, context, commands, playback } = await calibrating();
  await commands.run('calibrate');
  expect(calibration.active).toBe(true);
  expect(editor.playing).toBe(true);
  // At 120 BPM and 1x, a beat is 500 ms. The clicks come each two beats (96 ticks, 1000 ms):
  // the shortest spacing of 600 ms or more. With Shift -0.1, tick 96 starts at sample
  // 95.9 * 500 = 47950. Clicks are scheduled 0.5 s before their time.
  expect(clicks(context)).toEqual([]);
  context.currentTime = 0.6;
  frames.run();
  expect(clicks(context)).toEqual([{ hz: 1320, time: at(47950 / 48000) }]);
  // Tick 192 starts measure 2, so its click is higher.
  context.currentTime = 1.6;
  frames.run();
  expect(clicks(context)).toEqual([
    { hz: 1320, time: at(47950 / 48000) },
    { hz: 1760, time: at(95950 / 48000) },
  ]);
  // At 0.5x the playhead is at 1.6 * 48000 = 76800 and a beat takes 1000 ms, so the clicks
  // come each beat. The waiting click is cancelled; tick 192 now plays at
  // 1.6 + (95950 - 76800) / 24000 s.
  playback.setRate(0.5);
  expect(clicks(context)).toEqual([{ hz: 1320, time: at(47950 / 48000) }]);
  context.currentTime = 2;
  frames.run();
  expect(clicks(context)).toEqual([
    { hz: 1320, time: at(47950 / 48000) },
    { hz: 1760, time: at(1.6 + 19150 / 24000) },
  ]);
  // Tick 240 is one beat later: 1.6 + (119950 - 76800) / 24000 s.
  context.currentTime = 3;
  frames.run();
  expect(clicks(context).at(-1)).toEqual({ hz: 1320, time: at(1.6 + 43150 / 24000) });
});

it('leaves out a click that the scheduler reaches after its time', async () => {
  const { context, commands } = await calibrating();
  await commands.run('calibrate');
  // No frame ran between 0 s and 1.2 s, so the click at 47950 / 48000 s is late.
  context.currentTime = 1.2;
  frames.run();
  expect(clicks(context)).toEqual([]);
  context.currentTime = 1.6;
  frames.run();
  expect(clicks(context)).toEqual([{ hz: 1760, time: at(95950 / 48000) }]);
});

it('measures each tap from the nearest click, adds no marker and ignores taps while paused', async () => {
  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const { editor, calibration, context, commands, playback } = await calibrating();
  // With Shift 0, the clicks of ticks 96 and 192 sound 1000 ms and 2000 ms after the start.
  editor.setDocumentOptions({ shift: 0 });
  await commands.run('calibrate');
  await Promise.resolve();
  // The taps arrive 3000 ms after the start.
  now = 4000;
  context.currentTime = 3;
  // 1030 ms after the start: 30 ms after the click of tick 96.
  await commands.run('place-marker', 2030);
  // 1980 ms after the start: 20 ms before the click of tick 192. The tap key with Alt adds a
  // marker without snap, and it taps the same.
  await commands.run('place-marker-free', 2980);
  // A key held down taps once. The time of a key is the time of its event: here 3000 ms after
  // the start, at the click of tick 288.
  handleKeyDown(new KeyboardEvent('keydown', { key: 'Enter' }), 'edit', commands);
  handleKeyDown(new KeyboardEvent('keydown', { key: 'Enter', repeat: true }), 'edit', commands);
  expect(calibration.deviations).toEqual([30, -20, 0]);
  expect(editor.ticks).toEqual([]);
  playback.pause();
  await commands.run('place-marker');
  expect(calibration.deviations).toHaveLength(3);
});

it('mutes the audio during calibration unless the audio plays along, and pauses when it ends', async () => {
  const { editor, calibration, context, commands } = await calibrating();
  const master = context.gains[0];
  if (!master) throw new Error('Missing master gain');
  const volume = master.gain.value;
  await commands.run('calibrate');
  expect(master.gain.value).toBe(0);
  calibration.withAudio = true;
  expect(master.gain.value).toBe(volume);
  calibration.withAudio = false;
  expect(master.gain.value).toBe(0);
  context.currentTime = 0.6;
  frames.run();
  expect(clicks(context)).toHaveLength(1);
  await commands.run('calibrate');
  expect(calibration.active).toBe(false);
  expect(editor.playing).toBe(false);
  expect(master.gain.value).toBe(volume);
  // The click that waited for its time does not sound.
  expect(clicks(context)).toEqual([]);
});

it('uses the median of the taps as the tap offset and ends calibration', async () => {
  const { editor, calibration, commands } = await calibrating();
  await commands.run('calibrate');
  for (const deviation of [31.4, 12, 40.2, 8]) calibration.record(deviation);
  // The median of 8, 12, 31.4 and 40.2 is (12 + 31.4) / 2 = 21.7, rounded to 22 ms.
  expect(calibration.apply()).toBe(true);
  expect(calibration.offsetMs).toBe(22);
  expect(calibration.active).toBe(false);
  expect(editor.playing).toBe(false);
  // A new calibration starts without the earlier taps, and without taps it changes nothing.
  await commands.run('calibrate');
  expect(calibration.deviations).toEqual([]);
  expect(calibration.apply()).toBe(false);
  expect(calibration.offsetMs).toBe(22);
});

it('cannot start calibration without audio to play', async () => {
  const { editor, calibration, commands } = createTestApp(processorEngine, listening);
  await commands.run('calibrate');
  expect(calibration.active).toBe(false);
  expect(editor.playing).toBe(false);
});
