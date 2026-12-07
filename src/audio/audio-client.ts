import type {
  AudioEngine,
  AudioInput,
  AudioReply,
  AudioRequest,
  DecodedAudio,
  DecodingProgress,
} from './audio-jobs';
import type { DecodeInput, DecodeProgress, StreamFormat, StreamMessage } from './decode';
import { errorMessage } from '../core/messages';
import type { PeakCache } from '../core/peaks';
import type { SourceAudio } from '../core/audio/pcm';

/**
 * The memory in bytes that one decoded track keeps: two copies of its samples, in the
 * worker and in the playback buffer of the page, and the peaks. Each copy holds four-byte
 * floats.
 */
export function decodedAudioBytes(
  source: Pick<SourceAudio, 'channels' | 'length'>,
  peaks: PeakCache,
): number {
  const samples = source.channels * source.length * Float32Array.BYTES_PER_ELEMENT;
  return 2 * samples + peaks.levels.reduce((sum, level) => sum + level.minMax.byteLength, 0);
}

/**
 * The page's copy of decoded audio: a buffer that playback plays as it is and that the
 * waveform reads. Audio without frames gets one silent frame, because a buffer cannot be
 * empty. A sample rate that the browser cannot play makes an error.
 */
export function playbackBuffer({ source, samples }: DecodedAudio): AudioBuffer {
  const buffer = new AudioBuffer({
    numberOfChannels: samples.length,
    length: Math.max(1, source.length),
    sampleRate: source.sampleRate,
  });
  for (const [index, channel] of samples.entries()) buffer.copyToChannel(channel, index);
  return buffer;
}

/** Delivers a request to the audio processor and resolves with its final reply. */
type Transport = (
  request: AudioRequest,
  progress?: (value: DecodeProgress) => void,
) => Promise<AudioReply>;

/**
 * Starts a decode in the host and returns the input that the processor reads: the format,
 * and a port that receives the samples, then the end or the failure. Samples that arrive
 * before the processor listens wait in the port.
 */
async function nativeInput(
  start: Extract<AudioInput, { kind: 'native' }>['start'],
): Promise<{ input: DecodeInput; cancel: () => void }> {
  const { port1, port2 } = new MessageChannel();
  const post = (message: StreamMessage) =>
    port1.postMessage(message, message instanceof Float32Array ? [message.buffer] : []);
  let cancel = () => {};
  const format = await new Promise<StreamFormat>((resolve, reject) => {
    const decode = start((message) => {
      if (message instanceof Float32Array) post(message);
      else resolve(message);
    });
    cancel = () => decode.cancel();
    decode.finished.then(
      () => {
        reject(new Error('Audio ended before its format'));
        post({ kind: 'end' });
      },
      (error: unknown) => {
        reject(error instanceof Error ? error : new Error(errorMessage(error)));
        post({ kind: 'error', message: errorMessage(error) });
      },
    );
  });
  return { input: { kind: 'stream', format, port: port2 }, cancel };
}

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
    async decode(audio, progress) {
      const id = ++sequence;
      if (audio.kind === 'bytes') {
        const reply = await send({ kind: 'decode', id, input: audio }, progress);
        if (reply.kind !== 'decoded') throw failure(reply);
        return reply;
      }
      const { input, cancel } = await nativeInput(audio.start);
      // A failed or cancelled request stops the host from decoding samples that nobody reads.
      try {
        const reply = await send({ kind: 'decode', id, input }, progress);
        if (reply.kind !== 'decoded') throw failure(reply);
        return reply;
      } catch (error) {
        cancel();
        throw error;
      }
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
    async preview(params) {
      const reply = await send({ kind: 'preview', id: ++sequence, params });
      if (reply.kind !== 'preview') throw failure(reply);
      return reply.slice;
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
        // The port of a native decode moves to the worker.
        const input = request.kind === 'decode' ? request.input : null;
        worker.postMessage(request, input?.kind === 'stream' ? [input.port] : []);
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
