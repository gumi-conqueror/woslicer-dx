import type { AudioEngine, AudioReply, AudioRequest, DecodingProgress } from './audio-jobs';
import type { DecodeProgress } from './decode';
import type { PeakCache } from '../core/peaks';
import type { SourceAudio } from '../core/audio/pcm';

/**
 * The memory in bytes that one decoded track keeps: three copies of its samples, in the
 * worker, in the page and in the playback buffer that the first playback makes, and the
 * peaks. Each copy holds four-byte floats.
 */
export function decodedAudioBytes(source: SourceAudio, peaks: PeakCache): number {
  const samples = source.channels * source.length * Float32Array.BYTES_PER_ELEMENT;
  return 3 * samples + peaks.levels.reduce((sum, level) => sum + level.minMax.byteLength, 0);
}

/** Delivers a request to the audio processor and resolves with its final reply. */
type Transport = (
  request: AudioRequest,
  progress?: (value: DecodeProgress) => void,
) => Promise<AudioReply>;

/**
 * The request methods of an audio engine over a transport: the Worker in the
 * app, a direct call of the processor in tests. The processor answers a
 * request with the reply of its kind or with `error`.
 */
export function engineRequests(send: Transport): Omit<AudioEngine, 'dispose'> {
  let sequence = 0;
  const failure = (reply: AudioReply) =>
    new Error(reply.kind === 'error' ? reply.message : 'Unexpected audio reply');
  return {
    async decode(bytes, progress) {
      const reply = await send({ kind: 'decode', id: ++sequence, bytes }, progress);
      if (reply.kind !== 'decoded') throw failure(reply);
      return reply;
    },
    async bands() {
      const reply = await send({ kind: 'bands', id: ++sequence });
      if (reply.kind !== 'bands') throw failure(reply);
      return reply.analysis;
    },
    async detect(params) {
      const reply = await send({ kind: 'detect', id: ++sequence, params });
      if (reply.kind !== 'detected') throw failure(reply);
      return reply.ticks;
    },
    async slice(params) {
      const reply = await send({ kind: 'slice', id: ++sequence, params });
      if (reply.kind !== 'slice') throw failure(reply);
      return reply.bytes;
    },
    async tempo() {
      const reply = await send({ kind: 'tempo', id: ++sequence });
      if (reply.kind !== 'tempo') throw failure(reply);
      return reply.bpm;
    },
    async edges(base) {
      const reply = await send({ kind: 'edges', id: ++sequence, base });
      if (reply.kind !== 'edges') throw failure(reply);
      return reply.ticks;
    },
  };
}

export function createAudioEngine(): AudioEngine {
  const worker = new Worker(new URL('./audio.worker.ts', import.meta.url), { type: 'module' });
  let disposed = false;
  const pending = new Map<
    number,
    {
      resolve: (reply: AudioReply) => void;
      reject: (error: Error) => void;
      progress?: (value: DecodeProgress) => void;
    }
  >();
  function fail(error: Error): void {
    for (const task of pending.values()) task.reject(error);
    pending.clear();
  }
  worker.onmessage = (event: MessageEvent<AudioReply | DecodingProgress>) => {
    const reply = event.data;
    const task = pending.get(reply.id);
    if (!task) return;
    if (reply.kind === 'decoding') {
      task.progress?.(reply.progress);
      return;
    }
    pending.delete(reply.id);
    task.resolve(reply);
  };
  worker.onerror = (event) => {
    disposed = true;
    worker.terminate();
    fail(new Error(event.message || 'Audio worker failed'));
  };
  // A reply that the page cannot allocate, such as the samples of a very long file.
  worker.onmessageerror = () => {
    disposed = true;
    worker.terminate();
    fail(new Error('Invalid audio worker message'));
  };
  return {
    ...engineRequests((request, progress) => {
      if (disposed) return Promise.reject(new DOMException('Audio task cancelled', 'AbortError'));
      return new Promise((resolve, reject) => {
        // A request that cannot be posted rejects here and does not stay pending.
        worker.postMessage(request);
        pending.set(request.id, { resolve, reject, progress });
      });
    }),
    dispose() {
      if (disposed) return;
      disposed = true;
      worker.terminate();
      fail(new DOMException('Audio task cancelled', 'AbortError'));
    },
  };
}
