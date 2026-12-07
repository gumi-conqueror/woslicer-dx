import { vi } from 'vitest';
import { FULL_SCALE, type SourceAudio } from '../../src/core/audio/pcm';
import type { AudioSource } from '../../src/slicing/editor-store';
import { sourceAudio } from './audio';

/**
 * Web Audio doubles for the business tests. They have only the members that the
 * application uses, and they record the nodes that it creates.
 */
class AudioNodeDouble {
  connect = vi.fn();
  disconnect = vi.fn();
  gain = { value: 1, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
  playbackRate = { value: 1 };
  frequency = { value: 0 };
  Q = { value: 0 };
  type = '';
  buffer: AudioBufferDouble | null = null;
  onended: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
}
/** A buffer of samples, as `new AudioBuffer()` and `createBuffer()` make it. */
export class AudioBufferDouble {
  readonly numberOfChannels: number;
  readonly length: number;
  readonly sampleRate: number;
  readonly channels: Float32Array[];
  constructor(options: AudioBufferOptions) {
    // The sample rates that Chromium can play.
    if (options.sampleRate < 3000 || options.sampleRate > 768000)
      throw new DOMException('Unsupported sample rate', 'NotSupportedError');
    this.numberOfChannels = options.numberOfChannels ?? 1;
    this.length = options.length;
    this.sampleRate = options.sampleRate;
    this.channels = Array.from(
      { length: this.numberOfChannels },
      () => new Float32Array(options.length),
    );
  }
  get duration(): number {
    return this.length / this.sampleRate;
  }
  getChannelData(index: number): Float32Array {
    const channel = this.channels[index];
    if (!channel) throw new RangeError('Invalid channel');
    return channel;
  }
  copyToChannel(source: Float32Array, index: number): void {
    this.getChannelData(index).set(source.subarray(0, this.length));
  }
}
/**
 * Decoded audio as the editor holds it: the channels on the full PCM16 scale go to a
 * playback buffer, normalized to -1..1.
 */
export function editorAudio(data: SourceAudio['data'], sampleRate = 48000): AudioSource {
  const { data: _data, ...format } = sourceAudio(data, sampleRate);
  const buffer = new AudioBufferDouble({
    numberOfChannels: data.length,
    length: Math.max(1, format.length),
    sampleRate,
  });
  for (const [index, channel] of data.entries())
    buffer.copyToChannel(
      Float32Array.from(channel, (value) => value / FULL_SCALE),
      index,
    );
  // The double has the members of AudioBuffer that the application uses.
  return {
    ...format,
    name: 'audio',
    reference: null,
    buffer: buffer as unknown as AudioBuffer,
    mediaKey: null,
  };
}

/** Silent mono audio of the given length, as the editor holds a decoded source. */
export function editorSource(frames: number): AudioSource {
  return { ...editorAudio([new Int16Array(frames)]), name: 'silence' };
}

/** Every context created in this test file, oldest first. A test file clears it between tests. */
export const contexts: AudioContextDouble[] = [];
export class AudioContextDouble {
  currentTime = 0;
  sampleRate = 48000;
  destination = new AudioNodeDouble();
  gains: AudioNodeDouble[] = [];
  sources: AudioNodeDouble[] = [];
  oscillators: AudioNodeDouble[] = [];
  filters: AudioNodeDouble[] = [];
  resume = vi.fn(async () => {});
  close = vi.fn(async () => {});
  constructor() {
    contexts.push(this);
  }
  createGain() {
    const node = new AudioNodeDouble();
    this.gains.push(node);
    return node;
  }
  createBufferSource() {
    const node = new AudioNodeDouble();
    this.sources.push(node);
    return node;
  }
  createOscillator() {
    const node = new AudioNodeDouble();
    this.oscillators.push(node);
    return node;
  }
  createBiquadFilter() {
    const node = new AudioNodeDouble();
    this.filters.push(node);
    return node;
  }
  createBuffer(numberOfChannels: number, length: number, sampleRate: number) {
    return new AudioBufferDouble({ numberOfChannels, length, sampleRate });
  }
}

// Frame numbers never repeat, so a late cancel from an earlier test finds nothing.
let lastFrame = 0;
/**
 * Replaces the animation frame clock for the current test: callbacks wait in
 * `pending` until the test runs them. The test file restores the globals.
 */
export function stubAnimationFrames() {
  const pending = new Map<number, FrameRequestCallback>();
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    pending.set(++lastFrame, callback);
    return lastFrame;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    pending.delete(id);
  });
  return {
    pending,
    /** Runs the callbacks that wait now. */
    run(): void {
      const callbacks = [...pending.values()];
      pending.clear();
      for (const callback of callbacks) callback(0);
    },
  };
}
