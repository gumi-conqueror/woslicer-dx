import init, { AudioDecoder } from '@gumi-conqueror/audio-decode';
import wasmUrl from '@gumi-conqueror/audio-decode/index_bg.wasm?url';
import { FULL_SCALE, type SourceAudio, type SourceFormat } from '../core/audio/pcm';

/** How far decoding is: the length that the file declares, if any, and the frames decoded so far. */
export interface DecodeProgress {
  sampleRate: number;
  /** Frames per channel that the file declares before decoding; `null` when it declares none. */
  frames: number | null;
  decoded: number;
}
/** Progress reports of one decode are at least this far apart. */
const PROGRESS_INTERVAL_MS = 100;

/** The format that a decoder reports before its samples. */
export interface StreamFormat {
  sampleRate: number;
  channels: number;
  /** Frames per channel that the file declares; `null` when it declares none. */
  frames: number | null;
  /** The codec name of the decoder, such as `pcm_s16le` or `vorbis`. */
  codec: string;
}
/** A message on the port of a stream: a chunk of interleaved samples, the end, or a failure. */
export type StreamMessage = Float32Array | { kind: 'end' } | { kind: 'error'; message: string };
/**
 * The audio to decode: the bytes of a file, which the WebAssembly decoder reads, or the
 * format and the samples that the native decoder of the desktop app sends through a port.
 */
export type DecodeInput =
  | { kind: 'bytes'; bytes: Uint8Array }
  | { kind: 'stream'; format: StreamFormat; port: MessagePort };

/** The chunks of the WebAssembly decoder. */
function* wasmChunks(decoder: AudioDecoder): Generator<Float32Array> {
  for (let samples = decoder.nextChunk(); samples !== undefined; samples = decoder.nextChunk())
    yield samples;
}
/** The chunks that arrive on a port, until the end message. A failure message throws. */
async function* portChunks(port: MessagePort): AsyncGenerator<Float32Array> {
  const queue: StreamMessage[] = [];
  let wake: (() => void) | null = null;
  port.onmessage = (event: MessageEvent<StreamMessage>) => {
    queue.push(event.data);
    wake?.();
  };
  for (;;) {
    const message = queue.shift();
    if (message === undefined) {
      await new Promise<void>((resolve) => {
        wake = resolve;
      });
    } else if (message instanceof Float32Array) yield message;
    else if (message.kind === 'end') return;
    else throw new Error(message.message);
  }
}

/** The codec name as the app shows it: PCM depth for raw samples, otherwise the codec. */
function sourceFormatOf(codec: string): SourceFormat {
  const pcm = /^pcm_([suf])(\d+)/.exec(codec);
  if (pcm) return { kind: pcm[1] === 'f' ? 'float' : 'pcm', bits: Number(pcm[2]) };
  return { kind: 'encoded', codec: codec === 'vorbis' ? 'Ogg Vorbis' : codec.toUpperCase() };
}

/**
 * Turns interleaved chunks of samples in −1…1 into one buffer per channel.
 * `progress` receives the declared length first, then the decoded frames while decoding.
 */
async function assemble(
  format: StreamFormat,
  chunks: Iterable<Float32Array> | AsyncIterable<Float32Array>,
  progress?: (value: DecodeProgress) => void,
): Promise<SourceAudio> {
  const { channels, sampleRate, frames } = format;
  if (channels < 1 || channels > 2) {
    throw new Error(`Unsupported audio channel count ${channels} (1 or 2 expected)`);
  }
  const report = (decoded: number) => progress?.({ sampleRate, frames, decoded });
  report(0);
  let reported = performance.now();
  // Samples go straight into per-channel buffers sized to the declared length.
  // A file without a declared length, or with more frames, grows the buffers.
  let data = Array.from({ length: channels }, () => new Float32Array(frames ?? 0));
  let length = 0;
  for await (const samples of chunks) {
    const count = samples.length / channels;
    if (length + count > (data[0]?.length ?? 0)) {
      const capacity = Math.max(length + count, Math.ceil(length * 1.5), 65536);
      data = data.map((channel) => {
        const grown = new Float32Array(capacity);
        grown.set(channel.subarray(0, length));
        return grown;
      });
    }
    for (let frame = 0; frame < count; frame++) {
      for (let channel = 0; channel < channels; channel++) {
        const sample = samples[frame * channels + channel];
        if (!Number.isFinite(sample)) throw new Error('Audio contains a non-finite sample');
        // Keep the existing DSP amplitude scale without rounding or clipping samples.
        data[channel][length + frame] = sample * FULL_SCALE;
      }
    }
    length += count;
    if (performance.now() - reported >= PROGRESS_INTERVAL_MS) {
      report(length);
      reported = performance.now();
    }
  }
  report(length);
  data = data.map((channel) => (channel.length === length ? channel : channel.slice(0, length)));
  return { channels, sampleRate, length, data, sourceFormat: sourceFormatOf(format.codec) };
}

/**
 * Runs inside the audio Worker. Disposing that Worker cancels a WebAssembly decode; the page
 * cancels a native one. Both decoders deliver interleaved chunks, which one loop assembles.
 */
export async function decodeAudio(
  input: DecodeInput,
  progress?: (value: DecodeProgress) => void,
): Promise<SourceAudio> {
  if (input.kind === 'stream') {
    try {
      return await assemble(input.format, portChunks(input.port), progress);
    } finally {
      input.port.close();
    }
  }
  await init({ module_or_path: wasmUrl });
  const decoder = new AudioDecoder(input.bytes);
  try {
    const format = {
      sampleRate: decoder.sampleRate,
      channels: decoder.channels,
      frames: decoder.frames ?? null,
      codec: decoder.codec,
    };
    return await assemble(format, wasmChunks(decoder), progress);
  } finally {
    decoder.free();
  }
}
