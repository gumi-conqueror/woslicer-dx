import { describe, expect, it, vi } from 'vitest';
import { isReactive } from 'vue';
import { createTestApp as setup, audioFile, deferred, processorEngine } from '../support/app';
import type { DecodedAudio } from '../../src/audio/audio-jobs';
import type { NativeDecodeMessage } from '../../src/platform/contracts';

it('decodes PCM, builds peaks, keeps buffers raw, and keeps cuts when changing audio', async () => {
  const { editor, workspace, actions } = setup();
  actions.setMarker(24);
  await workspace.loadAudio(audioFile());
  expect(editor.source?.sampleRate).toBe(48000);
  expect(editor.peaks).not.toBeNull();
  expect(editor.phase.kind).toBe('ready');
  expect(isReactive(editor.source)).toBe(false);
  expect(isReactive(editor.doc)).toBe(false);
  await workspace.loadAudio(audioFile('other.wav'));
  expect(editor.ticks).toEqual([24]);
  expect(editor.baseName).toBe('other');
});

it('does not let a late decode resurrect audio after reset', async () => {
  const decoding = deferred<DecodedAudio>();
  const decode = vi.fn(() => decoding.promise);
  const result = await processorEngine().decode({ kind: 'bytes', bytes: audioFile().bytes });
  const f = setup(() => ({ ...processorEngine(), decode }));
  const loading = f.workspace.loadAudio(audioFile());
  expect(f.editor.phase.kind).toBe('loading');
  await vi.waitFor(() => expect(decode).toHaveBeenCalled());
  await f.workspace.reset();
  decoding.resolve(result);
  await loading;
  expect(f.editor.source).toBeNull();
  expect(f.editor.phase.kind).toBe('empty');
  expect(f.session).toBeNull();
  await f.workspace.flushSession();
  expect(f.session).toBeNull();
});

describe('native decoding', () => {
  /** A host decoder that sends the format and `frames` frames of a quiet mono tone. */
  function nativeDecoder(frames: number, finished: Promise<void> = Promise.resolve()) {
    const cancel = vi.fn();
    const decodeAudio = vi.fn(
      (_reference: string, receive: (message: NativeDecodeMessage) => void) => {
        receive({ sampleRate: 44100, channels: 1, frames, codec: 'vorbis' });
        receive(Float32Array.from({ length: frames }, (_, index) => Math.sin(index / 10) / 4));
        return { finished, cancel };
      },
    );
    return { decodeAudio, cancel };
  }

  it('decodes a granted file in the host instead of the worker', async () => {
    const app = setup();
    const native = nativeDecoder(1000);
    app.platform.decodeAudio = native.decodeAudio;
    await app.workspace.loadAudio(audioFile('tone.wav', 48000));
    expect(native.decodeAudio).toHaveBeenCalledWith('/audio/tone.wav', expect.any(Function));
    // The host's audio, not the 48000 frames of 48 kHz that the bytes hold.
    expect(app.editor.source).toMatchObject({ sampleRate: 44100, length: 1000, channels: 1 });
    expect(app.editor.source?.sourceFormat).toEqual({ kind: 'encoded', codec: 'Ogg Vorbis' });
    expect(app.editor.track.media).toMatchObject({ sampleRateHz: 44100, framesPerChannel: 1000 });
    expect(native.cancel).not.toHaveBeenCalled();
  });

  it('decodes dropped bytes without a host reference in the worker', async () => {
    const app = setup();
    const native = nativeDecoder(1000);
    app.platform.decodeAudio = native.decodeAudio;
    await app.workspace.loadAudio({ ...audioFile(), reference: null });
    expect(native.decodeAudio).not.toHaveBeenCalled();
    expect(app.editor.source?.length).toBe(48000);
  });

  it('stops the host decode when loading fails or is abandoned', async () => {
    const failing = setup();
    const broken = nativeDecoder(10, Promise.reject(new Error('Host decoder failed')));
    failing.platform.decodeAudio = broken.decodeAudio;
    await failing.workspace.loadAudio(audioFile());
    expect(failing.editor.source).toBeNull();
    expect(failing.editor.isError).toBe(true);

    const app = setup();
    const native = nativeDecoder(10, new Promise(() => {}));
    app.platform.decodeAudio = native.decodeAudio;
    const loading = app.workspace.loadAudio(audioFile());
    await vi.waitFor(() => expect(native.decodeAudio).toHaveBeenCalled());
    await app.workspace.reset();
    await loading;
    expect(native.cancel).toHaveBeenCalled();
    expect(app.editor.source).toBeNull();
  });
});
