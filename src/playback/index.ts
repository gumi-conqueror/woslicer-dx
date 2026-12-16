import { effectScope, inject, provide, watch, type InjectionKey } from 'vue';
import type { AudioSource, EditorStore } from '../slicing/editor-store';
import type { WorkspaceAudio } from '../workspace/workspace';
import { errorMessage } from '../core/messages';
import { sliceRanges } from '../core/slices';
import { FULL_SCALE } from '../core/audio/pcm';
import { sliceIndexAtOrBefore } from '../core/markers';
import { measureStartTick, sampleToTick, tickToSample, tickToSampleExport } from '../core/timebase';
import { DEFAULT_PLAYBACK_RATE, PLAYBACK_RATES } from '../core/rate';
import { findCueCrossing } from '../core/cuecursor';
import { clickSpacingTicks, firstClickTick } from '../core/calibration';
import type { CalibrationStore } from '../calibration/store';
import { createCueSynth } from './cue';
import { createClickTrack } from './clicks';
import { createInputTimeline } from './input-timeline';

export interface Playback {
  play(): void;
  pause(): void;
  stop(): void;
  /**
   * Stops playback. The first rewind after `play` moves the playhead back to where `play`
   * started it; a rewind after that moves the playhead to the start of the audio.
   */
  rewind(): void;
  togglePlayPause(): void;
  seekSample(sample: number): void;
  /** Seeks to the export position of a tick of the current track. */
  seekTick(tick: number): void;
  currentSample(): number;
  /**
   * Where the playhead was at an input time, such as the `timeStamp` of a key event, and how
   * many samples it moved per millisecond then: 0 while playback was stopped.
   */
  positionAt(time: number): { sample: number; samplesPerMs: number } | null;
  setRate(rate: number): void;
  previewSlice(previous?: boolean): void;
  getAudioContext(): AudioContext;
  dispose(): void;
}

/** How far ahead of the audio clock the calibration clicks are scheduled, in seconds. */
const CLICK_LOOKAHEAD = 0.5;

/**
 * One owner per editor. All reactive effects and audio nodes share this lifetime. The
 * audio engines of the tracks render the slice previews. While tap calibration is on, playback
 * plays its clicks on the grid and mutes the audio, unless the audio plays along.
 */
export function createPlayback(
  editor: EditorStore,
  audio: Pick<WorkspaceAudio, 'currentEngine'>,
  calibration: Pick<CalibrationStore, 'active' | 'withAudio'>,
): Playback {
  const context = new AudioContext();
  const master = context.createGain();
  master.connect(context.destination);
  const cue = createCueSynth(context);
  const clicks = createClickTrack(context);
  const scope = effectScope(true);
  const inputTimeline = createInputTimeline();
  /** The buffer that plays a track's audio; audio without frames does not play. */
  function bufferOf(source: AudioSource | null): AudioBuffer | null {
    return source && source.length > 0 ? source.buffer : null;
  }
  /** Each playing track's gain stage, by track id. */
  const trackGains = new Map<string, GainNode>();
  /** Other tracks that play along with the current track. */
  let accompaniment: AudioBufferSourceNode[] = [];
  let track: AudioBufferSourceNode | null = null;
  let preview: AudioBufferSourceNode | null = null;
  /** Counts slice preview requests. Playback and stops make a pending preview stale. */
  let previewRequest = 0;
  let frame = 0;
  let disposed = false;
  let anchorSample = 0;
  let anchorTime = 0;
  let activeRate = editor.playbackRate;
  /** Sample rate of the track that drives the playhead while playing; see `playheadTrackId`. */
  let activeSampleRate = 0;
  let lastCueTick = 0;
  /** Where the latest `play` started the playhead, until a rewind returns the playhead there. */
  let returnSample: number | null = null;
  /** Ticks between the calibration clicks, 0 when none play, and the tick of the next click. */
  let clickSpacing = 0;
  let nextClick = 0;

  function tickAtSample(sample: number): number {
    return editor.playheadTimeBase ? sampleToTick(sample, editor.playheadTimeBase) : 0;
  }
  function release(node: AudioBufferSourceNode | null): void {
    if (!node) return;
    node.onended = null;
    try {
      node.stop();
    } catch {
      /* Already stopped by the audio clock. */
    }
    node.disconnect();
  }
  /** While playing: the anchor sample plus the audio time since the anchor at the monitor rate. */
  function elapsedSample(): number {
    if (!track) return editor.playheadSample;
    return anchorSample + (context.currentTime - anchorTime) * activeRate * activeSampleRate;
  }
  function currentSample(): number {
    return Math.min(editor.playheadSource?.length ?? 0, elapsedSample());
  }
  /** The samples of the playhead track that playing audio moves per millisecond. */
  function playingSamplesPerMs(): number {
    return (activeRate * activeSampleRate) / 1000;
  }
  function remember(previousSample: number): void {
    inputTimeline.record(
      performance.now(),
      previousSample,
      currentSample(),
      track && context.state !== 'suspended' ? playingSamplesPerMs() : 0,
    );
  }
  /** Schedules the calibration clicks up to CLICK_LOOKAHEAD ahead of the audio clock. */
  function scheduleClicks(): void {
    const base = editor.playheadTimeBase;
    if (!track || !base || clickSpacing === 0) return;
    const horizon = context.currentTime + CLICK_LOOKAHEAD;
    for (;;) {
      const time =
        anchorTime +
        (tickToSample(nextClick, base) - anchorSample) / (playingSamplesPerMs() * 1000);
      if (time > horizon) return;
      // A click that the scheduler reaches after its time, as after a long task, would sound off
      // the grid. Taps count from the grid, so the click is left out.
      if (time >= context.currentTime) clicks.play(time, measureStartTick(nextClick) === nextClick);
      nextClick += clickSpacing;
    }
  }
  /**
   * Starts the calibration clicks again from the playhead. Playback calls it when the playhead,
   * its speed or the grid changes, and the clicks that wait for their time no longer fit.
   */
  function restartClicks(): void {
    clicks.cancel();
    clickSpacing = 0;
    const base = editor.playheadTimeBase;
    if (!track || !calibration.active || !base) return;
    clickSpacing = clickSpacingTicks(base, playingSamplesPerMs());
    nextClick = firstClickTick(currentSample(), base, clickSpacing);
    scheduleClicks();
  }
  function stop(): void {
    const previous = elapsedSample();
    const sample = currentSample();
    previewRequest++;
    cancelAnimationFrame(frame);
    frame = 0;
    release(track);
    track = null;
    for (const node of accompaniment) release(node);
    accompaniment = [];
    for (const gain of trackGains.values()) gain.disconnect();
    trackGains.clear();
    release(preview);
    preview = null;
    cue.silence();
    clicks.cancel();
    clickSpacing = 0;
    editor.setPlayheadSample(sample);
    editor.setPlaying(false);
    remember(previous);
  }
  function tick(): void {
    if (disposed || !track || !editor.playheadSource) return;
    const sample = currentSample();
    const tickPosition = tickAtSample(sample);
    const index = findCueCrossing(editor.ticks, lastCueTick, tickPosition);
    lastCueTick = tickPosition;
    // During calibration, only the clicks sound on the grid.
    if (index >= 0 && !calibration.active) {
      cue.trigger(editor.cueMode);
    }
    scheduleClicks();
    editor.setPlayheadSample(sample);
    frame = requestAnimationFrame(tick);
  }
  function resume(node: AudioBufferSourceNode): void {
    void context
      .resume()
      .then(() => {
        if (!disposed && track === node) remember(currentSample());
      })
      .catch(() => {
        if (!disposed && (track === node || preview === node)) stop();
      });
  }
  /** A buffer node of one track, routed through that track's gain. */
  function trackNode(trackId: string, buffer: AudioBuffer): AudioBufferSourceNode {
    const gain = context.createGain();
    gain.gain.value = editor.trackAmps.get(trackId) ?? 1;
    gain.connect(master);
    trackGains.set(trackId, gain);
    const node = context.createBufferSource();
    node.buffer = buffer;
    node.playbackRate.value = activeRate;
    node.connect(gain);
    return node;
  }
  /**
   * Plays every track that has audio. The playhead track, normally the current track,
   * drives the playhead and ends playback; the others start at the same time position.
   * Seeks and audio changes start playback again with this function, not with `play`.
   */
  function start(): void {
    const lead = editor.playheadSource,
      leadId = editor.playheadTrackId;
    const buffer = bufferOf(lead);
    if (disposed || track || !buffer || !lead) return;
    previewRequest++;
    release(preview);
    preview = null;
    if (editor.playheadSample >= lead.length) editor.setPlayheadSample(0);
    activeRate = editor.playbackRate;
    activeSampleRate = buffer.sampleRate;
    const node = trackNode(leadId, buffer);
    anchorSample = editor.playheadSample;
    anchorTime = context.currentTime;
    // Tracks share the tick grid, so the same playhead time applies to every sample rate.
    const offset = anchorSample / buffer.sampleRate;
    for (const [trackId, session] of editor.sessions) {
      const other = trackId === leadId ? null : bufferOf(session.source);
      if (!other || offset >= other.duration) continue;
      if (!editor.document.tracks.some((item) => item.trackId === trackId)) continue;
      const along = trackNode(trackId, other);
      along.start(0, offset);
      accompaniment.push(along);
    }
    lastCueTick = tickAtSample(anchorSample);
    track = node;
    node.onended = () => {
      if (track !== node) return;
      editor.setPlayheadSample(editor.playheadSource?.length ?? 0);
      stop();
    };
    resume(node);
    node.start(0, offset);
    editor.setPlaying(true);
    remember(anchorSample);
    restartClicks();
    tick();
  }
  function play(): void {
    if (track) return;
    start();
    if (track) returnSample = anchorSample;
  }
  function pause(): void {
    if (track) stop();
  }
  function rewind(): void {
    const sample = returnSample ?? 0;
    returnSample = null;
    stop();
    seekSample(sample);
  }
  function seekSample(sample: number): void {
    const lead = editor.playheadSource;
    if (disposed || !lead || !Number.isFinite(sample)) return;
    const playing = track !== null;
    stop();
    const previous = editor.playheadSample;
    editor.setPlayheadSample(Math.floor(sample));
    remember(previous);
    if (playing && editor.playheadSample < lead.length) start();
  }
  function seekTick(tick: number): void {
    const base = editor.playheadTimeBase;
    if (base) seekSample(tickToSampleExport(tick, base));
  }
  function setRate(rate: number): void {
    if (!disposed)
      editor.setPlaybackRate(PLAYBACK_RATES.includes(rate) ? rate : DEFAULT_PLAYBACK_RATE);
  }
  /**
   * Plays the slice at the cursor, or the slice before it, as the export renders it. The
   * worker of the current track renders it; a later preview, a playback or other audio
   * makes the request stale.
   */
  function previewSlice(previous = false): void {
    const source = editor.source,
      base = editor.timeBase,
      engine = audio.currentEngine();
    if (disposed || !source || !base || !engine) return;
    const { ranges } = sliceRanges(editor.ticks, base, source.length);
    if (!ranges.length) {
      editor.setStatus('noMarkersToPreview');
      return;
    }
    let index = Math.max(
      0,
      sliceIndexAtOrBefore(
        ranges.map((range) => range.tick),
        editor.cursorTick,
      ),
    );
    if (previous) index = Math.max(0, index - 1);
    const range = ranges[index];
    if (range === undefined) return;
    const request = ++previewRequest;
    const stale = () => disposed || request !== previewRequest || editor.source !== source;
    engine.preview({ start: range.start, end: range.end, ...editor.sliceProcessing }).then(
      (rendered) => {
        if (stale()) return;
        if (!rendered.length) {
          editor.setStatus('emptySlice');
          return;
        }
        stop();
        const previewBuffer = context.createBuffer(
          rendered.channels.length,
          rendered.length,
          rendered.sampleRate,
        );
        rendered.channels.forEach((channel, index) => {
          const output = previewBuffer.getChannelData(index);
          channel.forEach((sample, frame) => {
            output[frame] = sample / FULL_SCALE;
          });
        });
        const node = context.createBufferSource();
        node.buffer = previewBuffer;
        node.connect(master);
        preview = node;
        node.onended = () => {
          if (preview === node) {
            preview = null;
            node.disconnect();
          }
        };
        resume(node);
        node.start();
        editor.setStatus('previewSlice', {
          slice: String(range.index).padStart(3, '0'),
          tick: range.tick,
        });
      },
      (error: unknown) => {
        if (!stale()) editor.setStatus('commandFailed', { message: errorMessage(error) }, true);
      },
    );
  }
  /** The audio of each track in the order of the list; tracks without audio give null. */
  const trackSources = () =>
    editor.document.tracks.map((item) => editor.sessions.get(item.trackId)?.source ?? null);
  scope.run(() => {
    // When another track drives the playhead, as when another track becomes current or the
    // current track is switched off, the playhead and the rewind position keep their time and
    // playback goes on. New audio of the same track starts again from the beginning, with no
    // rewind position. When other tracks gain or lose audio, playback starts again at the
    // same time, with them.
    watch(
      [() => editor.playheadTrackId, () => editor.playheadSource, trackSources],
      ([leadId, lead, sources], [lastLeadId, lastLead, lastSources]) => {
        // The first call has no earlier values.
        const earlier = lastSources ?? null;
        const switched = earlier !== null && leadId !== lastLeadId;
        const playing = track !== null;
        if (earlier !== null && !switched && lead === lastLead) {
          const same =
            sources.length === earlier.length &&
            sources.every((source, index) => source === earlier[index]);
          if (!playing || same) return;
          const sample = currentSample();
          stop();
          editor.setPlayheadSample(sample);
          start();
          return;
        }
        const lastRate = playing ? activeSampleRate : (lastLead?.sampleRate ?? 1);
        const seconds = switched ? elapsedSample() / lastRate : 0;
        stop();
        const rate = editor.playheadSource?.sampleRate ?? 0;
        editor.setPlayheadSample(Math.round(seconds * rate));
        returnSample =
          switched && returnSample !== null ? Math.round((returnSample / lastRate) * rate) : null;
        inputTimeline.reset();
        remember(editor.playheadSample);
        if (switched && playing) start();
      },
      { immediate: true, flush: 'sync' },
    );
    watch(
      () => editor.trackAmps,
      (amps) => {
        for (const [trackId, gain] of trackGains) gain.gain.value = amps.get(trackId) ?? 0;
      },
      { flush: 'sync' },
    );
    // Calibration mutes the audio, so that the clicks alone mark the beats.
    watch(
      () => (calibration.active && !calibration.withAudio ? 0 : editor.masterAmp),
      (value) => {
        master.gain.value = value;
      },
      { immediate: true, flush: 'sync' },
    );
    // Calibration plays: the clicks start with it, and playback pauses when it ends.
    watch(
      () => calibration.active,
      (active) => {
        if (!active) pause();
        else if (track) restartClicks();
        else play();
      },
      { flush: 'sync' },
    );
    watch(
      () => editor.cueAmp,
      (value) => cue.setVolume(value),
      { immediate: true, flush: 'sync' },
    );
    watch(
      () => editor.playbackRate,
      (value) => {
        const previous = elapsedSample();
        anchorSample = currentSample();
        anchorTime = context.currentTime;
        activeRate = value;
        if (track) track.playbackRate.value = value;
        for (const node of accompaniment) node.playbackRate.value = value;
        remember(previous);
        restartClicks();
      },
      { flush: 'sync' },
    );
    watch(() => `${editor.doc.bpm}|${editor.doc.shift}`, restartClicks, { flush: 'sync' });
    // Only marker and time base changes invalidate cue crossings; unrelated
    // document edits must not drop or re-fire cues around the playhead.
    watch(
      () => `${editor.doc.bpm}|${editor.doc.shift}|${editor.ticks.join(',')}`,
      () => {
        lastCueTick = tickAtSample(currentSample());
      },
    );
  });
  return {
    play,
    pause,
    stop,
    rewind,
    seekSample,
    seekTick,
    currentSample,
    positionAt(time) {
      const lead = editor.playheadSource;
      if (!lead) return null;
      const position = inputTimeline.at(time, { time: performance.now(), sample: elapsedSample() });
      return (
        position && {
          sample: Math.floor(Math.min(lead.length, Math.max(0, position.sample))),
          samplesPerMs: position.samplesPerMs,
        }
      );
    },
    setRate,
    previewSlice,
    togglePlayPause(): void {
      if (track) pause();
      else play();
    },
    getAudioContext: () => context,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      scope.stop();
      stop();
      cue.dispose();
      clicks.dispose();
      master.disconnect();
      void context.close().catch(() => {
        /* Disposal is idempotent even after host context shutdown. */
      });
    },
  };
}

export const playbackKey: InjectionKey<Playback> = Symbol('playback');
export function providePlayback(playback: Playback): void {
  provide(playbackKey, playback);
}
export function usePlayback(): Playback {
  const playback = inject(playbackKey);
  if (!playback) throw new Error('usePlayback requires providePlayback in an owning ancestor');
  return playback;
}
