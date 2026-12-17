import { afterEach, beforeEach, vi } from 'vitest';
import { createPlayback, type Playback } from '../../src/playback';
import { AudioContextDouble, contexts, stubAnimationFrames } from './web-audio';

/**
 * Prepares the tests of a file that listen; call it once at the top of the file. Before each
 * test, the Web Audio output becomes the doubles in `contexts`, and the animation frames wait in
 * `frames` until the test runs them. `listening` makes the real playback on the doubles. After
 * each test, its playbacks are released and the preferences of the device are cleared.
 */
export function listeningTests() {
  const owners: Playback[] = [];
  // One object for the file: each test puts its new frame clock in it.
  const frames = {} as ReturnType<typeof stubAnimationFrames>;
  beforeEach(() => {
    contexts.length = 0;
    vi.stubGlobal('AudioContext', AudioContextDouble);
    Object.assign(frames, stubAnimationFrames());
  });
  afterEach(() => {
    for (const owner of owners.splice(0)) owner.dispose();
    vi.unstubAllGlobals();
    // The tap offset is a preference of the device.
    localStorage.clear();
  });
  /** The real playback on the audio doubles; the test releases it when it ends. */
  function listening(...args: Parameters<typeof createPlayback>): Playback {
    const playback = createPlayback(...args);
    owners.push(playback);
    return playback;
  }
  return { listening, frames };
}
