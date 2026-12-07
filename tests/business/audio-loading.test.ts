import { describe, expect, it, vi } from 'vitest';
import { isReactive } from 'vue';
import {
  createTestApp as setup,
  audioFile,
  chosen,
  deferred,
  nativeAudioHost,
  processorEngine,
} from '../support/app';
import type { DecodedAudio } from '../../src/audio/audio-jobs';
import { wavFile } from '../support/audio';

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

it('keeps one copy of the samples in the page: the playback buffer, normalized to -1..1', async () => {
  const { editor, workspace } = setup();
  const bytes = wavFile([Int16Array.of(16384, -8192, 0)]);
  await workspace.loadAudio(chosen({ name: 'steps.wav', reference: null, bytes }));
  expect(editor.source).not.toHaveProperty('data');
  expect([...(editor.source?.buffer.getChannelData(0) ?? [])]).toEqual([0.5, -0.25, 0]);
});

it('does not load audio at a sample rate that the browser cannot play', async () => {
  const { editor, workspace } = setup();
  const bytes = wavFile([new Int16Array(100)], 2000);
  await workspace.loadAudio(chosen({ name: 'low.wav', reference: null, bytes }));
  expect(editor.source).toBeNull();
  expect(editor.track.media).toBeNull();
  expect(editor.phase.kind).toBe('empty');
  expect(editor.isError).toBe(true);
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
  it('decodes and hashes a granted file in the host without reading it', async () => {
    const app = setup();
    const native = nativeAudioHost(app.platform, 1000);
    const file = audioFile('tone.wav', 48000);
    const read = vi.spyOn(file, 'open');
    await app.workspace.loadAudio(file);
    expect(read).not.toHaveBeenCalled();
    expect(native.decodeAudio).toHaveBeenCalledWith('/audio/tone.wav', expect.any(Function));
    expect(native.hashFile).toHaveBeenCalledWith('/audio/tone.wav');
    // The host's audio, not the 48000 frames of 48 kHz that the bytes hold.
    expect(app.editor.source).toMatchObject({ sampleRate: 44100, length: 1000, channels: 1 });
    expect(app.editor.source?.sourceFormat).toEqual({ kind: 'encoded', codec: 'Ogg Vorbis' });
    // The project records the identity of the file as the host reports it.
    expect(app.editor.track.media).toMatchObject({
      sampleRateHz: 44100,
      framesPerChannel: 1000,
      byteLength: 34_000_000,
      integrity: { algorithm: 'sha256', digest: '0123456789abcdef'.repeat(4) },
    });
    expect(native.cancel).not.toHaveBeenCalled();
  });

  it('reads, hashes and decodes dropped bytes without a host reference in the page', async () => {
    const app = setup();
    const native = nativeAudioHost(app.platform, 1000);
    await app.workspace.loadAudio({ ...audioFile(), reference: null });
    expect(native.decodeAudio).not.toHaveBeenCalled();
    expect(native.hashFile).not.toHaveBeenCalled();
    expect(app.editor.source?.length).toBe(48000);
    // A 44-byte WAV header and 48000 mono 16-bit frames.
    expect(app.editor.track.media?.byteLength).toBe(96_044);
  });

  it('fails the load when the host cannot hash the file', async () => {
    const app = setup();
    const native = nativeAudioHost(app.platform, 10);
    native.hashFile.mockRejectedValue(new Error('File moved'));
    await app.workspace.loadAudio(audioFile());
    expect(app.editor.source).toBeNull();
    expect(app.editor.status.segments[0]).toMatchObject({
      key: 'loadFailed',
      params: { message: 'File moved' },
    });
  });

  it('stops the host decode when loading fails or is abandoned', async () => {
    const failing = setup();
    nativeAudioHost(failing.platform, 10, Promise.reject(new Error('Host decoder failed')));
    await failing.workspace.loadAudio(audioFile());
    expect(failing.editor.source).toBeNull();
    expect(failing.editor.isError).toBe(true);

    const app = setup();
    const native = nativeAudioHost(app.platform, 10, new Promise(() => {}));
    const loading = app.workspace.loadAudio(audioFile());
    await vi.waitFor(() => expect(native.decodeAudio).toHaveBeenCalled());
    await app.workspace.reset();
    await loading;
    expect(native.cancel).toHaveBeenCalled();
    expect(app.editor.source).toBeNull();
  });
});
