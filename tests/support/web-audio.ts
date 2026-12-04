import { vi } from 'vitest';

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
  buffer: BufferDouble | null = null;
  onended: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
}
class BufferDouble {
  readonly channels: Float32Array[];
  constructor(
    readonly numberOfChannels: number,
    readonly length: number,
    readonly sampleRate: number,
  ) {
    this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }
  get duration(): number {
    return this.length / this.sampleRate;
  }
  getChannelData(index: number): Float32Array {
    const channel = this.channels[index];
    if (!channel) throw new RangeError('Invalid channel');
    return channel;
  }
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
  createBuffer(channels: number, length: number, rate: number) {
    return new BufferDouble(channels, length, rate);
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
