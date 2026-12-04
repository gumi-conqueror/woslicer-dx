import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  decodeAudio as decode,
  type DecodeProgress,
  type StreamMessage,
} from '../../src/audio/decode';
import { FULL_SCALE } from '../../src/core/audio/pcm';
import { renderSlice } from '../../src/core/audio/slice';
import { wavFile } from '../support/audio';
import { buildPeakCache, peakRange } from '../../src/core/peaks';
import { wavBytesDepth, writeWavHeader } from '../fixtures';

const fixture = (name: string) => new Uint8Array(readFileSync(`tests/fixtures/audio/${name}`));
/** Decodes the bytes of a file with the WebAssembly decoder. */
const decodeAudio = (bytes: Uint8Array) => decode({ kind: 'bytes', bytes });

describe('published Symphonia decoder', () => {
  it('uses the same Float32 pipeline for WAV and other lossless containers', async () => {
    const reference = await decodeAudio(fixture('tone.wav'));
    expect(reference.data[0]).toBeInstanceOf(Float32Array);
    expect(reference.length).toBe(6000);
    for (const name of ['tone.flac', 'tone-alac.m4a', 'tone.aiff', 'tone.mka']) {
      const result = await decodeAudio(fixture(name));
      expect(result.sampleRate).toBe(48000);
      expect(result.channels).toBe(2);
      expect(result.data).toEqual(reference.data);
    }
  });

  it('retains sub-16-bit PCM samples and floating-point headroom until export', async () => {
    for (const bits of [24, 32] as const) {
      const result = await decodeAudio(wavBytesDepth([1, -1, 256], 48000, bits));
      expect(result.sourceFormat).toEqual({ kind: 'pcm', bits });
      expect(result.data[0][0]).toBe(2 ** (16 - bits));
      expect(result.data[0][1]).toBe(-(2 ** (16 - bits)));
    }
    const bytes = new Uint8Array(44 + 12);
    const view = new DataView(bytes.buffer);
    writeWavHeader(view, 12, 3, 1, 48000, 32);
    [0.25 / 32768, 1.25, -1.5].forEach((sample, index) =>
      view.setFloat32(44 + index * 4, sample, true),
    );
    const result = await decodeAudio(bytes);
    expect(result.sourceFormat).toEqual({ kind: 'float', bits: 32 });
    expect([...result.data[0]]).toEqual([0.25, 40960, -49152]);
    const peaks = buildPeakCache([Float32Array.of(40000, 41000)], 1);
    expect(peakRange(peaks, 2, 0, 2)).toMatchObject({ min: 40000, max: 41000 });
    const slice = renderSlice(result, { start: 0, end: 3, fadeoutMs: 0, noisegateDb: 0 });
    // Export clips the float headroom to PCM16.
    // 40960 clips to 32767; the attack gain at frame 1 of 3 is 0.25.
    expect([...slice.channels[0]]).toEqual([0, 8191]);
  });

  it('decodes compressed formats and includes the final Vorbis page', async () => {
    for (const name of ['tone.mp3', 'tone.ogg', 'tone.aac', 'tone-aac.m4a', 'tone.mkv']) {
      const result = await decodeAudio(fixture(name));
      expect(result.sampleRate).toBe(48000);
      expect(result.channels).toBe(2);
      expect(result.length).toBeGreaterThanOrEqual(6000);
      expect(result.length).toBeLessThanOrEqual(9000);
      expect(result.data[0].some((sample) => Math.abs(sample) > 1000)).toBe(true);
    }
    const ogg = await decodeAudio(fixture('generated-tone.ogg'));
    expect(ogg.length).toBe(13230);
    expect(ogg.channels).toBe(1);
    expect(ogg.sampleRate).toBe(44100);
  });

  it('rejects unsupported audio while keeping later decodes usable', async () => {
    await expect(decodeAudio(new Uint8Array([1, 2, 3]))).rejects.toThrow();
    await expect(decodeAudio(fixture('tone-opus.mka'))).rejects.toThrow();
    await expect(
      decodeAudio(wavFile([new Int16Array(10), new Int16Array(10), new Int16Array(10)], 48000)),
    ).rejects.toThrow(/channel count/);
    expect((await decodeAudio(fixture('tone.flac'))).length).toBe(6000);
  });
});

describe('native decoder stream', () => {
  /** Sends the messages of a native decode through a port, as the page does. */
  function stream(messages: StreamMessage[]) {
    const { port1, port2 } = new MessageChannel();
    for (const message of messages) port1.postMessage(message);
    return port2;
  }

  it('assembles native chunks exactly as the WebAssembly decoder does', async () => {
    const reference = await decodeAudio(fixture('tone.flac'));
    const interleaved = Float32Array.from({ length: reference.length * 2 }, (_, index) => {
      const channel = reference.data[index % 2];
      return channel[Math.floor(index / 2)] / FULL_SCALE;
    });
    // Chunks of whole frames with uneven sizes, as packets have.
    const chunks = [0, 1000, 1002, 7000, interleaved.length].flatMap((end, index, ends) =>
      index === 0 ? [] : [interleaved.slice(ends[index - 1], end)],
    );
    const progress: number[] = [];
    const result = await decode(
      {
        kind: 'stream',
        format: { sampleRate: 48000, channels: 2, frames: 5000, codec: 'flac' },
        port: stream([...chunks, { kind: 'end' }]),
      },
      (value) => progress.push(value.decoded),
    );
    expect(result.data).toEqual(reference.data);
    expect(result.length).toBe(reference.length);
    expect(result.sourceFormat).toEqual({ kind: 'encoded', codec: 'FLAC' });
    expect(progress.at(0)).toBe(0);
    expect(progress.at(-1)).toBe(reference.length);
  });

  it('rejects a stream that fails or has an unsupported format', async () => {
    const format = { sampleRate: 44100, channels: 1, frames: null, codec: 'pcm_s24le' };
    await expect(
      decode({
        kind: 'stream',
        format,
        port: stream([Float32Array.of(0.5), { kind: 'error', message: 'disk gone' }]),
      }),
    ).rejects.toThrow('disk gone');
    await expect(
      decode({ kind: 'stream', format: { ...format, channels: 3 }, port: stream([]) }),
    ).rejects.toThrow(/channel count/);
    const result = await decode({
      kind: 'stream',
      format,
      port: stream([Float32Array.of(0.5, -0.25), { kind: 'end' }]),
    });
    expect([...result.data[0]]).toEqual([16384, -8192]);
    expect(result.sourceFormat).toEqual({ kind: 'pcm', bits: 24 });
  });

  it('reports a rough waveform over the declared length while decoding', async () => {
    const roughOf = async (frames: number | null, chunks: Float32Array[]) => {
      const reports: DecodeProgress[] = [];
      await decode(
        {
          kind: 'stream',
          format: { sampleRate: 8000, channels: 2, frames, codec: 'pcm_s16le' },
          port: stream([...chunks, { kind: 'end' }]),
        },
        (value) => reports.push(value),
      );
      const last = reports.at(-1)?.rough;
      return last && { parts: last.parts, minMax: [...last.minMax] };
    };
    // Four parts of one frame each; the fifth frame is past the declared length.
    expect(
      await roughOf(4, [
        Float32Array.of(0.5, -0.5, 0.25, 0),
        Float32Array.of(-1, 0.75, 0, 0, 0.875, 0),
      ]),
    ).toEqual({ parts: 4, minMax: [-0.5, 0.5, 0, 0.25, -1, 0.75, 0, 0.875] });
    // A file shorter than it declares reaches only its first parts.
    expect(await roughOf(8, [Float32Array.of(0.5, 0, 0, -0.25)])).toEqual({
      parts: 8,
      minMax: [0, 0.5, -0.25, 0],
    });
    expect(await roughOf(null, [Float32Array.of(0.5, 0)])).toBeUndefined();
  });
});
