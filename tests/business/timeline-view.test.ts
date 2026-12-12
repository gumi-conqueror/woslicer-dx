import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { createPinia, disposePinia, setActivePinia } from 'pinia';
import { defineComponent, h, nextTick } from 'vue';
import { enableAutoUnmount, mount } from '@vue/test-utils';
import { ElSlider } from 'element-plus';
import { setupI18n } from '../../src/i18n/setup';
import { useEditorStore } from '../../src/slicing/editor-store';
import { useUiPreferencesStore } from '../../src/ui/preferences';
import { paletteFor } from '../../src/ui/palette';
import { providePlayback, type Playback } from '../../src/playback';
import TimelineEditor from '../../src/timeline/TimelineEditor.vue';
import ToolbarValue from '../../src/toolbars/ToolbarValue.vue';
import { buildPeakCache } from '../../src/core/peaks';
import { dbToAmp, sliderToDb } from '../../src/core/volume';
import { drawBandEnvelope, drawWaveLane } from '../../src/timeline/waveform';
import { drawOverview, setupCanvas } from '../../src/timeline/render';
import { silentPlayback } from '../support/app';
import { editorSource } from '../support/web-audio';
import { stubAnimationFrames } from '../support/web-audio';

type Fill = { color: string; x: number; y: number; width: number; height: number };
function recording() {
  const fills: Fill[] = [];
  const context = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textBaseline: '',
    fillRect(x: number, y: number, width: number, height: number) {
      fills.push({ color: context.fillStyle, x, y, width, height });
    },
    clearRect: vi.fn(),
    strokeRect: vi.fn(),
    setTransform: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    setLineDash: vi.fn(),
    fillText: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
  };
  return { context, fills };
}
const recordings = new Map<HTMLCanvasElement, ReturnType<typeof recording>>();
const originalContext = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext');
const originalCapture = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'setPointerCapture');
let frames: ReturnType<typeof stubAnimationFrames>;
beforeEach(() => {
  setActivePinia(createPinia());
  recordings.clear();
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value(this: HTMLCanvasElement) {
      let entry = recordings.get(this);
      if (!entry) {
        entry = recording();
        recordings.set(this, entry);
      }
      return entry.context;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', {
    configurable: true,
    value: vi.fn(),
  });
  frames = stubAnimationFrames();
});
afterEach(() => {
  if (originalContext)
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', originalContext);
  if (originalCapture)
    Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', originalCapture);
  else Reflect.deleteProperty(HTMLElement.prototype, 'setPointerCapture');
  vi.unstubAllGlobals();
});
// Registered last, so it runs first: components unmount while the canvas and frame doubles exist.
enableAutoUnmount(afterEach);
function canvasFixture() {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  const record = recordings.get(canvas);
  if (!context || !record) throw new Error('Missing canvas recorder');
  return { canvas, context, record };
}
const view = {
  width: 12,
  dpr: 2,
  scrollTick: 0.002,
  pxPerTick: 2000,
  timeBase: { bpm: 120, shift: 0, sampleRate: 48000 },
};
const colors = { outer: 'outer', rms: 'rms' };
/** Samples of a playback buffer: values on the PCM16 scale, normalized to -1..1. */
const normalized = (...values: number[]) => Float32Array.from(values, (value) => value / 32768);
async function flushFrame() {
  await nextTick();
  frames.run();
  await nextTick();
}

describe('waveform drawing algorithms', () => {
  it('sizes backing canvases using fractional DPR and CSS viewport size', () => {
    const { canvas, record } = canvasFixture();
    setupCanvas(canvas, { width: 801, height: 201, dpr: 1.25 });
    expect(canvas.width).toBe(1001);
    expect(canvas.height).toBe(251);
    expect(canvas.style.width).toBe('801px');
    expect(record.context.setTransform).toHaveBeenLastCalledWith(1.25, 0, 0, 1.25, 0, 0);
  });
  it('places one-device-pixel sample dots within their channel', () => {
    const { context, record } = canvasFixture();
    const data = normalized(1000, 8192, -16384, 4096, 0);
    drawWaveLane(context, view, data, { center: 20, halfHeight: 16 }, colors, true);
    expect(record.fills).toHaveLength(4);
    expect(
      record.fills.every(
        (fill) =>
          fill.width === 1 &&
          fill.height === 1 &&
          Number.isInteger(fill.x) &&
          Number.isInteger(fill.y),
      ),
    ).toBe(true);
    expect(record.context.setTransform).toHaveBeenCalledWith(1, 0, 0, 1, 0, 8);
    expect(record.context.clearRect).not.toHaveBeenCalled();
    expect(record.context.save.mock.calls.length).toBe(record.context.restore.mock.calls.length);
  });
  it('renders the intermediate connected curve instead of RMS envelope columns', () => {
    const { context, record } = canvasFixture();
    const data = normalized(0, 8192, -8192, 16384);
    drawWaveLane(
      context,
      { ...view, scrollTick: 0, pxPerTick: 500 },
      data,
      { center: 20, halfHeight: 16 },
      colors,
      true,
    );
    expect(record.fills).toHaveLength(4);
    expect(record.fills.every((fill) => fill.color === 'outer')).toBe(true);
    expect(record.context.moveTo).toHaveBeenCalledWith(0.5, 32.5);
    expect(record.context.lineTo).toHaveBeenCalledWith(2.5, 24.5);
    expect(record.context.lineTo).toHaveBeenCalledWith(4.5, 40.5);
  });
  it('draws envelope and RMS in device columns without extending the source', () => {
    const { context, record } = canvasFixture();
    const data = Float32Array.from({ length: 1000 }, (_, i) => (i % 2 ? 0.25 : -0.25));
    drawWaveLane(
      context,
      { ...view, scrollTick: 0, pxPerTick: 1 },
      data,
      { center: 20, halfHeight: 16 },
      colors,
      true,
    );
    expect(record.fills.filter((fill) => fill.color === 'outer')).toHaveLength(4);
    expect(record.fills.filter((fill) => fill.color === 'rms')).toHaveLength(4);
    expect(Math.max(...record.fills.map((fill) => fill.x))).toBe(3);
    record.fills.length = 0;
    drawWaveLane(
      context,
      { ...view, scrollTick: 0, pxPerTick: 1 },
      data,
      { center: 20, halfHeight: 16 },
      colors,
      false,
    );
    expect(record.fills.some((fill) => fill.color === 'rms')).toBe(false);
  });
  it('uses each channel raw samples at finer-than-cache envelope zoom', () => {
    const { context, record } = canvasFixture();
    const data = new Float32Array(1000).fill(-0.25);
    drawWaveLane(
      context,
      { ...view, dpr: 1, scrollTick: 0, pxPerTick: 10 },
      data,
      { center: 20, halfHeight: 16 },
      colors,
      false,
    );
    expect(record.fills[0]).toEqual({ color: 'outer', x: 0, y: 20, width: 1, height: 1 });
    expect(record.context.setTransform).toHaveBeenCalledWith(1, 0, 0, 1, 0, 4);
  });
  it('leaves band-silence gaps and interpolates non-silent envelopes', () => {
    const { context, record } = canvasFixture();
    drawBandEnvelope(
      context,
      { ...view, scrollTick: 0, pxPerTick: 500 },
      { peaks: buildPeakCache([new Int16Array(20)], 1), length: 20, color: 'band', dash: [4, 2] },
      { center: 20, halfHeight: 16 },
    );
    expect(record.context.moveTo).not.toHaveBeenCalled();
    drawBandEnvelope(
      context,
      { ...view, scrollTick: 0, pxPerTick: 500 },
      {
        peaks: buildPeakCache([new Int16Array(20).fill(8192)], 1),
        length: 20,
        color: 'band',
        dash: [4, 2],
      },
      { center: 20, halfHeight: 16 },
    );
    expect(record.context.moveTo).toHaveBeenCalledWith(0.25, 16.25);
    expect(record.context.lineWidth).toBe(0.5);
    expect(record.context.lineTo).toHaveBeenCalled();
    expect(record.context.setLineDash).toHaveBeenLastCalledWith([]);
  });
  it('maps overview viewport to the timeline length, not file percentages', () => {
    const { context, record } = canvasFixture();
    const editor = useEditorStore();
    editor.setScrollTick(192);
    editor.pxPerTick = 2;
    drawOverview(context, editor, { width: 1000, height: 36 }, 600, paletteFor('dark'));
    expect(record.context.strokeRect).toHaveBeenCalledWith(
      (192 / editor.timelineTicks) * 1000 + 0.5,
      0.5,
      (300 / editor.timelineTicks) * 1000,
      35,
    );
  });
});

it.each(['Escape', 'pointercancel', 'lostpointercapture', 'unmount'])(
  'discards an uncommitted canvas stroke on %s',
  async (event) => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
    const { wrapper, editor } = componentFixture();
    await flushFrame();
    const viewport = wrapper.get('.timeline-viewport');
    const revision = editor.docRevision;
    await viewport.trigger('pointerdown', { pointerId: 1, button: 0, clientX: 144, clientY: 30 });
    await viewport.trigger('pointermove', { pointerId: 1, clientX: 432, clientY: 30 });
    await flushFrame();
    expect(editor.previewTicks).toEqual([24, 48, 72]);
    expect(editor.ticks).toEqual([]);
    if (event === 'unmount') wrapper.unmount();
    else if (event === 'Escape') await viewport.trigger('keydown', { key: 'Escape' });
    else await viewport.trigger(event, { pointerId: 1 });
    expect(editor.previewTicks).toBeNull();
    expect(editor.docRevision).toBe(revision);
    expect(editor.ticks).toEqual([]);
    expect(editor.canUndo).toBe(false);
  },
);

function componentFixture() {
  const pinia = createPinia();
  const editor = useEditorStore(pinia);
  const setup = setupI18n(pinia, { storage: null, locales: ['en'], prefersDark: () => false });
  onTestFinished(() => {
    setup.stop();
    disposePinia(pinia);
  });
  const playback = {
    ...silentPlayback(editor),
    seekTick: vi.fn(),
  } satisfies Playback;
  const Host = defineComponent({
    setup() {
      providePlayback(playback);
      return () =>
        h('main', [
          h(TimelineEditor),
          h(ToolbarValue, { control: 'volume' }),
          h(ToolbarValue, { control: 'cue' }),
        ]);
    },
  });
  const wrapper = mount(Host, { global: { plugins: [pinia, setup.i18n] } });
  return { wrapper, editor, playback, preferences: useUiPreferencesStore(pinia) };
}
/** The master and cue volume sliders; the track headers have gain sliders too. */
function volumeSliders(wrapper: ReturnType<typeof componentFixture>['wrapper']) {
  return wrapper
    .findAllComponents(ToolbarValue)
    .flatMap((control) => control.findAllComponents(ElSlider));
}
describe('Vue timeline ownership', () => {
  it.each([1, 2])(
    'draws at DPR %s, responds to Pinia/theme, follows playback and cancels on unmount',
    async (dpr) => {
      vi.stubGlobal('devicePixelRatio', dpr);
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
      const { wrapper, editor, preferences } = componentFixture();
      await flushFrame();
      const canvas = wrapper.get('canvas.timeline-canvas').element;
      if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Missing canvas');
      const record = recordings.get(canvas);
      if (!record) throw new Error('Missing recording');
      expect(canvas.width).toBe(800 * dpr);
      expect(canvas.height).toBe(200 * dpr);
      expect(record.fills.some((fill) => fill.color === paletteFor('light').surface1)).toBe(true);
      record.fills.length = 0;
      preferences.theme = 'dark';
      await flushFrame();
      expect(record.fills.some((fill) => fill.color === paletteFor('dark').surface1)).toBe(true);
      const viewport = wrapper.get('.timeline-viewport');
      await viewport.trigger('pointerdown', { pointerId: 1, button: 0, clientX: 144, clientY: 30 });
      await viewport.trigger('pointermove', { pointerId: 1, clientX: 432, clientY: 30 });
      await viewport.trigger('pointerup', { pointerId: 1, button: 0, clientX: 432, clientY: 30 });
      expect(editor.ticks).toEqual([24, 48, 72]);
      editor.setSource(editorSource(480000));
      editor.setPlaying(true);
      editor.setPlayheadSample(240000);
      await flushFrame();
      expect(editor.scrollTick).toBeGreaterThan(0);
      const scroll = editor.scrollTick;
      editor.followPlayhead = false;
      editor.setPlayheadSample(480000);
      await flushFrame();
      expect(editor.scrollTick).toBe(scroll);
      await viewport.trigger('pointerdown', { pointerId: 2, button: 2, clientX: 144, clientY: 30 });
      wrapper.unmount();
      expect(frames.pending.size).toBe(0);
    },
  );
  it('uses shared playback for ruler seeks and typed volume controls', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
    const { wrapper, editor, playback } = componentFixture();
    editor.setSource(editorSource(48000));
    editor.setPhase({ kind: 'loading', name: 'replacement.wav' });
    await nextTick();
    const ruler = wrapper.get('.timeline-ruler');
    await ruler.trigger('pointerdown', { pointerId: 1, button: 0, clientX: 144, clientY: 10 });
    await ruler.trigger('pointerup', { pointerId: 1, button: 0, clientX: 144, clientY: 10 });
    expect(editor.cursorTick).toBe(24);
    expect(playback.seekTick).toHaveBeenCalledWith(24);
    // Element Plus re-emits the stale modelValue with change under a one-way
    // binding: the drag target must come from the update event instead.
    const slider = volumeSliders(wrapper)[0];
    slider?.vm.$emit('update:modelValue', 50);
    slider?.vm.$emit('change', 100);
    expect(editor.volume).toBeCloseTo(Math.pow(10, -30 / 20), 12);
  });
  it('moves the view with a ruler drag and zooms with its vertical distance', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
    const { wrapper, editor, playback } = componentFixture();
    await flushFrame();
    editor.setScrollTick(100);
    const scale = editor.pxPerTick;
    const ruler = wrapper.get('.timeline-ruler');
    // Grab tick 100 + 120 / 6 = 120, move 60 px right and 80 px up: twice the zoom,
    // with tick 120 now under x = 180.
    await ruler.trigger('pointerdown', { pointerId: 3, button: 0, clientX: 120, clientY: 100 });
    await ruler.trigger('pointermove', { pointerId: 3, clientX: 180, clientY: 20 });
    await ruler.trigger('pointerup', { pointerId: 3, button: 0, clientX: 180, clientY: 20 });
    expect(editor.pxPerTick).toBe(scale * 2);
    expect(editor.scrollTick + 180 / editor.pxPerTick).toBeCloseTo(120, 9);
    // Dragging down by the same distance halves the zoom again. A drag does not seek.
    await ruler.trigger('pointerdown', { pointerId: 4, button: 0, clientX: 180, clientY: 20 });
    await ruler.trigger('pointermove', { pointerId: 4, clientX: 180, clientY: 100 });
    await ruler.trigger('pointerup', { pointerId: 4, button: 0, clientX: 180, clientY: 100 });
    expect(editor.pxPerTick).toBe(scale);
    expect(playback.seekTick).not.toHaveBeenCalled();
  });
  it('seeks with a finger tap on the ruler that slides a little', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
    const { wrapper, editor, playback } = componentFixture();
    await flushFrame();
    const scale = editor.pxPerTick;
    const ruler = wrapper.get('.timeline-ruler');
    const finger = (clientX: number) => ({
      pointerId: 5,
      pointerType: 'touch',
      button: 0,
      clientX,
      clientY: 10,
    });
    // A slide of 5 px is a drag for the mouse, but a tap for a finger: tick 149 / 6 snaps to 24.
    await ruler.trigger('pointerdown', finger(144));
    await ruler.trigger('pointermove', finger(149));
    await ruler.trigger('pointerup', finger(149));
    expect(editor.pxPerTick).toBe(scale);
    expect(editor.cursorTick).toBe(24);
    expect(playback.seekTick).toHaveBeenCalledWith(24);
  });
  it('moves and zooms the view with two fingers, and a pinch leaves no marker', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
    const { wrapper, editor } = componentFixture();
    await flushFrame();
    editor.setScrollTick(100);
    const scale = editor.pxPerTick;
    const viewport = wrapper.get('.timeline-viewport');
    const finger = (pointerId: number, clientX: number) => ({
      pointerId,
      pointerType: 'touch',
      button: 0,
      clientX,
      clientY: 30,
    });
    // One finger starts a stroke. The second finger cancels it, and the cursor goes back.
    await viewport.trigger('pointerdown', finger(1, 120));
    await viewport.trigger('pointermove', finger(1, 160));
    expect(editor.previewTicks).toEqual([120]);
    expect(editor.cursorTick).toBe(120);
    await viewport.trigger('pointerdown', finger(2, 220));
    expect(editor.previewTicks).toBeNull();
    expect(editor.cursorTick).toBe(0);
    // The fingers hold tick 100 + 190 / 6 at their middle. Twice their distance is twice the
    // zoom, and the held tick stays under their new middle at x = 220.
    await viewport.trigger('pointermove', finger(2, 280));
    expect(editor.pxPerTick).toBe(scale * 2);
    expect(editor.scrollTick + 220 / editor.pxPerTick).toBeCloseTo(100 + 190 / scale, 9);
    // The finger that stays moves the view: 60 px to the left is 5 ticks at this zoom.
    await viewport.trigger('pointerup', finger(1, 160));
    const scroll = editor.scrollTick;
    await viewport.trigger('pointermove', finger(2, 220));
    expect(editor.scrollTick).toBeCloseTo(scroll + 60 / (scale * 2), 9);
    await viewport.trigger('pointerup', finger(2, 220));
    expect(editor.ticks).toEqual([]);
    expect(editor.canUndo).toBe(false);
  });
  it('selects with a finger that stays down, and not when the finger moves first', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
    const { wrapper, editor } = componentFixture();
    await flushFrame();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    editor.setTicks('addMarkers', [24, 48]);
    const viewport = wrapper.get('.timeline-viewport');
    const finger = (pointerId: number, clientX: number) => ({
      pointerId,
      pointerType: 'touch',
      button: 0,
      clientX,
      clientY: 30,
    });
    // At 6 px per tick, a finger stays at tick 10 for half a second, then drags to tick 50.
    await viewport.trigger('pointerdown', finger(1, 60));
    vi.advanceTimersByTime(499);
    expect(editor.selectedTicks).toEqual([]);
    vi.advanceTimersByTime(1);
    await viewport.trigger('pointermove', finger(1, 300));
    await viewport.trigger('pointerup', finger(1, 300));
    expect(editor.selectedTicks).toEqual([24, 48]);
    // A finger that moves first paints; the time does not start a selection then.
    await viewport.trigger('pointerdown', finger(2, 400));
    await viewport.trigger('pointermove', finger(2, 460));
    vi.advanceTimersByTime(500);
    await viewport.trigger('pointerup', finger(2, 460));
    expect(editor.ticks).toEqual([24, 48, 72]);
    expect(editor.selectedTicks).toEqual([24, 48]);
    // A second finger holds the view: no selection, and no marker.
    await viewport.trigger('pointerdown', finger(3, 600));
    await viewport.trigger('pointerdown', finger(4, 700));
    vi.advanceTimersByTime(500);
    await viewport.trigger('pointerup', finger(3, 600));
    await viewport.trigger('pointerup', finger(4, 700));
    expect(editor.ticks).toEqual([24, 48, 72]);
    expect(editor.selectedTicks).toEqual([24, 48]);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('drafts each volume slider independently and commits once per release', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
    const { wrapper, editor } = componentFixture();
    editor.setSource(editorSource(48000));
    editor.setPhase({ kind: 'ready' });
    await nextTick();
    const [master, cue] = volumeSliders(wrapper);
    if (!master || !cue) throw new Error('Missing volume sliders');
    const cueBefore = editor.cueVolume;
    const revisionBefore = editor.docRevision;
    // Master: several drag updates, one stale change payload, one commit.
    master.vm.$emit('update:modelValue', 50);
    expect(editor.masterAmp).toBeCloseTo(dbToAmp(sliderToDb(50)), 12);
    master.vm.$emit('update:modelValue', 42);
    expect(editor.masterAmp).toBeCloseTo(dbToAmp(sliderToDb(42)), 12);
    expect(editor.docRevision).toBe(revisionBefore);
    master.vm.$emit('change', 100);
    expect(editor.volume).toBeCloseTo(dbToAmp(sliderToDb(42)), 12);
    expect(editor.docRevision).toBe(revisionBefore + 1);
    expect(editor.cueVolume).toBe(cueBefore);
    // Cue: its own draft, stale change payload ignored, master untouched.
    cue.vm.$emit('update:modelValue', 30);
    expect(editor.cueAmp).toBeCloseTo(dbToAmp(sliderToDb(30)), 12);
    expect(editor.cueVolume).toBe(cueBefore);
    cue.vm.$emit('change', 99);
    expect(editor.cueVolume).toBeCloseTo(dbToAmp(sliderToDb(30)), 12);
    expect(editor.volume).toBeCloseTo(dbToAmp(sliderToDb(42)), 12);
    expect(editor.docRevision).toBe(revisionBefore + 2);
  });
  it('moves a volume slider by 1 dB per wheel notch and commits once when the wheel rests', async () => {
    vi.useFakeTimers();
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
    const { wrapper, editor } = componentFixture();
    await nextTick();
    const before = editor.document.global.masterGainDb;
    const revision = editor.docRevision;
    const master = wrapper.getComponent(ToolbarValue).get('.volume-slider').element;
    for (let notch = 0; notch < 3; notch++)
      master.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, cancelable: true }));
    // The wheel previews at once; the document changes only after it rests.
    expect(editor.masterAmp).toBeCloseTo(dbToAmp(before + 3), 9);
    expect(editor.docRevision).toBe(revision);
    vi.advanceTimersByTime(400);
    expect(editor.docRevision).toBe(revision + 1);
    expect(editor.document.global.masterGainDb).toBeCloseTo(before + 3, 9);
    vi.useRealTimers();
  });
  it('returns sliders to the bound value after undo clears the draft', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
    const { wrapper, editor } = componentFixture();
    editor.setSource(editorSource(48000));
    editor.setPhase({ kind: 'ready' });
    await nextTick();
    const [master] = volumeSliders(wrapper);
    if (!master) throw new Error('Missing volume sliders');
    const boundBefore = Number(master.props('modelValue'));
    master.vm.$emit('update:modelValue', 80);
    master.vm.$emit('change', 1);
    await nextTick();
    expect(editor.volume).toBeCloseTo(dbToAmp(sliderToDb(80)), 12);
    expect(Number(master.props('modelValue'))).toBe(80);
    editor.undo();
    await nextTick();
    expect(editor.volume).toBeCloseTo(dbToAmp(sliderToDb(boundBefore)), 12);
    expect(Number(master.props('modelValue'))).toBe(boundBefore);
  });
});
