import { afterEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount, mount, flushPromises } from '@vue/test-utils';
import ElementPlus, { ElButton, ElCheckbox, ElInput, ElInputNumber } from 'element-plus';
import { createI18n } from 'vue-i18n';
import en from '../../src/i18n/en.json';
import MarkerList from '../../src/slicing/MarkerList.vue';
import ExportDialog from '../../src/export/ExportDialog.vue';
import ControlsPanel from '../../src/app/components/ControlsPanel.vue';
import { useInputState } from '../../src/input/state';
import OutputPanel from '../../src/export/OutputPanel.vue';
import ProcessingPanel from '../../src/slicing/ProcessingPanel.vue';
import DetectionPanel from '../../src/detection/DetectionPanel.vue';
import { createTestApp, audioFile, twoTracks } from '../support/app';
import { editorSource } from '../support/web-audio';

enableAutoUnmount(afterEach);

function setup() {
  const f = createTestApp();
  const options = {
    global: {
      plugins: [
        f.pinia,
        ElementPlus,
        createI18n({ legacy: false, locale: 'en', messages: { en } }),
      ],
      provide: f.provide,
    },
  };
  return { f, options };
}

describe('editor panels with real Element Plus controls', () => {
  it('routes output controls through undoable document edits and reflects undo in the form', async () => {
    const { f, options } = setup();
    const wrapper = mount(OutputPanel, options);
    const input = wrapper.getComponent(ElInput);
    input.vm.$emit('update:modelValue', 'custom');
    await flushPromises();
    expect(f.editor.document.tracks[0].output.baseName).toBe('custom');
    f.actions.undo();
    await flushPromises();
    expect(input.props('modelValue')).toBe('slice');
    f.actions.redo();
    await flushPromises();
    expect(input.props('modelValue')).toBe('custom');
    input.vm.$emit('update:modelValue', '');
    await flushPromises();
    expect(f.editor.baseName).toBe('');
    f.actions.undo();
    expect(f.editor.baseName).toBe('custom');
    const ffNumbering = wrapper.getComponent(ElCheckbox);
    ffNumbering.vm.$emit('update:modelValue', true);
    await flushPromises();
    expect(f.editor.useFfNumbering).toBe(true);
    f.actions.undo();
    expect(f.editor.useFfNumbering).toBe(false);
    const clipStart = wrapper.getComponent(ElInputNumber);
    clipStart.vm.$emit('update:modelValue', 17);
    await flushPromises();
    expect(f.editor.clipStartNumber).toBe(17);
    f.actions.undo();
    expect(f.editor.clipStartNumber).toBe(1);
    // The fade-out and the noise gate are in the slice processing panel only.
    expect(wrapper.text()).not.toContain('Noise gate');
  });
  it('switches the fade-out and the noise gate off and keeps their values for later', async () => {
    const { f, options } = setup();
    const wrapper = mount(ProcessingPanel, options);
    const group = (name: string) => wrapper.get(`[data-processor="${name}"]`);
    const fade = group('fade').getComponent(ElInputNumber);
    fade.vm.$emit('update:modelValue', 40);
    await flushPromises();
    expect(f.editor.sliceProcessing.fadeoutMs).toBe(40);
    // The store keeps the fade in its range.
    fade.vm.$emit('update:modelValue', -1);
    await flushPromises();
    expect(f.editor.doc.fadeoutMs).toBe(40);
    group('fade').getComponent(ElCheckbox).vm.$emit('update:modelValue', false);
    await flushPromises();
    // The slices have no fade-out, and the length stays for the next time it is on.
    expect(f.editor.sliceProcessing.fadeoutMs).toBe(0);
    expect(fade.props('modelValue')).toBe(40);
    expect(fade.props('disabled')).toBe(true);
    expect(group('fade').classes()).toContain('is-off');
    expect(f.editor.document.tracks[0].slicing.fadeoutEnabled).toBe(false);
    f.actions.undo();
    await flushPromises();
    expect(f.editor.sliceProcessing.fadeoutMs).toBe(40);
    expect(fade.props('disabled')).toBe(false);
    // A noise gate that is off cuts only the digital silence at the end: 0 dB.
    const gate = group('gate').getComponent(ElInputNumber);
    expect(gate.props('modelValue')).toBe(-48);
    group('gate').getComponent(ElCheckbox).vm.$emit('update:modelValue', false);
    await flushPromises();
    expect(f.editor.sliceProcessing.noisegateDb).toBe(0);
    expect(gate.props('modelValue')).toBe(-48);
    expect(gate.props('disabled')).toBe(true);
    f.actions.undo();
    await flushPromises();
    expect(f.editor.sliceProcessing.noisegateDb).toBe(-48);
    expect(gate.props('disabled')).toBe(false);
  });
  it('virtualizes large cut lists and selects a clicked cut', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(640);
    const { f, options } = setup();
    f.editor.addTicks(
      'addMarkers',
      Array.from({ length: 10000 }, (_, i) => i),
    );
    const wrapper = mount(MarkerList, options);
    await flushPromises();
    expect(wrapper.findAll('.marker-row')).toHaveLength(26);
    await wrapper.findAll('.marker-row')[5].trigger('click');
    expect(f.editor.cursorTick).toBe(5);
    expect(f.editor.selectedTicks).toEqual([5]);
    await wrapper.findAll('.marker-row')[7].trigger('click', { ctrlKey: true });
    expect(f.editor.selectedTicks).toEqual([5, 7]);
    f.actions.clearMarkers();
    await flushPromises();
    expect(wrapper.findAll('.marker-row')).toHaveLength(0);
  });
  it('quantizes the selected cuts with the command of the Quantize button', async () => {
    const { f, options } = setup();
    // The app runs the commands that the panels send.
    const wrapper = mount(MarkerList, { ...options, attrs: { onCommand: f.run } });
    f.editor.addTicks('addMarkers', [10, 100]);
    // 8 cells per measure: a grid step of 24 ticks.
    f.editor.grid = 8;
    f.editor.setSelectedTicks([10]);
    await flushPromises();
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Quantize')
      ?.trigger('click');
    await flushPromises();
    expect(f.editor.ticks).toEqual([0, 100]);
  });
  it('toggles cuts with ctrl, freezes the playhead while playing, and numbers measures at 192 ticks', async () => {
    const { f, options } = setup();
    f.editor.setSource(editorSource(48000));
    f.editor.addTicks('addMarkers', [191, 192, 383]);
    const wrapper = mount(MarkerList, options);
    const rows = wrapper.findAll('.marker-row');
    // Tick 191 closes measure 1; tick 192 opens measure 2.
    expect(rows[0].text()).toContain('M1');
    expect(rows[0].text()).toContain('191');
    expect(rows[1].text()).toContain('M2');
    // Plain click replaces; Ctrl adds, and removes an already-selected tick.
    await rows[0].trigger('click');
    expect(f.editor.selectedTicks).toEqual([191]);
    await rows[1].trigger('click', { ctrlKey: true });
    expect(f.editor.selectedTicks).toEqual([191, 192]);
    await rows[1].trigger('click', { ctrlKey: true });
    expect(f.editor.selectedTicks).toEqual([191]);
    // The playhead only follows clicks while playback is stopped.
    f.editor.setPlaying(true);
    f.editor.setPlayheadSample(12345);
    await rows[2].trigger('click');
    expect(f.editor.cursorTick).toBe(383);
    expect(f.editor.playheadSample).toBe(12345);
    f.editor.setPlaying(false);
    await rows[2].trigger('click');
    expect(f.editor.playheadSample).not.toBe(12345);
  });
  it('selects, links and goes to points in the marker list and wraps track cells after eight tracks', async () => {
    const { f, options } = setup();
    // Track markers: tick 24 on two tracks, not linked.
    f.editor.sharedMarkers = false;
    f.editor.transact('addTrack', (draft) => {
      const second = structuredClone(draft.tracks[0]);
      second.trackId = 'second';
      draft.tracks.push(second);
    });
    f.editor.setTicks('addMarkers', [24]);
    f.editor.selectTrack('second');
    f.editor.setTicks('addMarkers', [24]);
    const wrapper = mount(MarkerList, options);
    await flushPromises();
    const links = () => f.editor.document.tracks.map((track) => track.slicing.links ?? []);
    const cell = (name: string) => wrapper.get(`[aria-label="${name}"]`);
    const click = (name: string, detail = 1) =>
      cell(name).element.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
    const middle = async (name: string) => {
      cell(name).element.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, button: 1 }));
      await flushPromises();
    };
    // Left clicks select cells; a middle click links a selection without linked markers.
    click('1: marker');
    click('2: marker');
    await flushPromises();
    expect(wrapper.findAll('.marker-cell.picked')).toHaveLength(2);
    await middle('2: marker');
    expect(links()).toEqual([[24], [24]]);
    expect(wrapper.findAll('.marker-cell.picked')).toHaveLength(0);
    // A second click adds the cells linked with the clicked one.
    click('1: linked marker');
    click('1: linked marker', 2);
    await flushPromises();
    expect(wrapper.findAll('.marker-cell.picked')).toHaveLength(2);
    // A middle click on a selection with linked markers unlinks them.
    await middle('1: linked marker');
    expect(links()).toEqual([[], []]);
    // A third click selects the whole row.
    click('1: marker', 3);
    await middle('1: marker');
    expect(links()).toEqual([[24], [24]]);
    // With nothing selected, a middle click acts on the clicked cell.
    await middle('2: linked marker');
    expect(links()).toEqual([[], []]);
    // A right click makes the cell's track current and moves the cursor to the marker.
    f.editor.selectTrack(f.editor.document.tracks[0]?.trackId ?? '');
    await cell('2: marker').trigger('contextmenu');
    expect(f.editor.track.trackId).toBe('second');
    expect(f.editor.cursorTick).toBe(24);
    expect(f.editor.selectedTicks).toEqual([24]);
    // A second right click on the cell removes that track's marker, on that track only.
    const markers = () => f.editor.document.tracks.map((track) => track.slicing.markers);
    await cell('2: marker').trigger('contextmenu');
    expect(markers()).toEqual([[24], []]);
    // A double right click on an empty cell adds the marker.
    await cell('2: no marker').trigger('contextmenu');
    await cell('2: no marker').trigger('contextmenu');
    expect(markers()).toEqual([[24], [24]]);
    // Ten tracks need two lines of cells, so rows grow from 32 px to 46 px.
    f.editor.transact('addTrack', (draft) => {
      for (let index = 3; index <= 10; index++) {
        const track = structuredClone(draft.tracks[0]);
        track.trackId = `track-${index}`;
        draft.tracks.push(track);
      }
    });
    await flushPromises();
    expect(wrapper.get('.marker-row').attributes('style')).toContain('height: 46px');
  });
  it('lists all the controls of the last area under the pointer in the controls panel', async () => {
    const { f, options } = setup();
    const area = document.createElement('div');
    area.dataset.hintArea = 'track';
    document.body.append(area);
    const wrapper = mount(ControlsPanel, { ...options, attachTo: document.body });
    expect(wrapper.text()).toMatch(/^Move the pointer onto an area of the editor/);
    area.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    await flushPromises();
    expect(wrapper.get('h3').text()).toBe('Track header');
    // All the mouse actions, then each shortcut.
    expect(wrapper.findAll('dt').map((term) => term.text())).toEqual([
      'Select the track',
      'On the name: rename',
      'On the number: move the track up or down',
      'Track menu',
      'Rename track',
      'Mute track',
      'Solo track',
      'Select previous track',
      'Select next track',
    ]);
    const keys = (label: string) =>
      wrapper
        .findAll('dt')
        .find((term) => term.text() === label)
        ?.element.nextElementSibling?.querySelectorAll('kbd');
    expect([...(keys('Mute track') ?? [])].map((key) => key.textContent)).toEqual(['Shift', 'M']);
    // A mouse action shows a mouse icon.
    expect(
      wrapper.get('[aria-label="Right button click"]').element.parentElement?.previousElementSibling
        ?.textContent,
    ).toBe('Track menu');
    // Moving the pointer onto the panel, or onto a part without hints, keeps the area.
    wrapper
      .get('.controls-panel')
      .element.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    document.body.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    await flushPromises();
    expect(wrapper.get('h3').text()).toBe('Track header');
    // With a controller, the panel lists all the controller buttons of the input layer.
    useInputState(f.pinia).device = 'gamepad';
    await flushPromises();
    expect(wrapper.get('h3').text()).toBe('Controller buttons');
    const place = wrapper
      .findAll('dt')
      .find((term) => term.text() === 'Add marker at playhead or cursor');
    expect(
      place?.element.nextElementSibling?.querySelector('[role="img"]')?.getAttribute('aria-label'),
    ).toBe('A');
    expect(wrapper.findAll('dt').at(-1)?.text()).toBe('Menu');
    area.remove();
  });
  it('lists the touch actions of the last area that a finger touched', async () => {
    // The main pointer is a finger: the empty panel tells to touch an area.
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        Object.assign(new EventTarget(), {
          matches: query === '(pointer: coarse)',
          media: query,
        }) as unknown as MediaQueryList,
    );
    const { options } = setup();
    const timeline = document.createElement('div');
    timeline.dataset.hintArea = 'timeline';
    const markers = document.createElement('div');
    markers.dataset.hintArea = 'markers';
    document.body.append(timeline, markers);
    const wrapper = mount(ControlsPanel, { ...options, attachTo: document.body });
    expect(wrapper.text()).toMatch(/^Touch an area of the editor/);
    const over = (element: Element, pointerType: string) =>
      element.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType }));
    const terms = () => wrapper.findAll('dt').map((term) => term.text());
    over(timeline, 'touch');
    await flushPromises();
    expect(wrapper.get('h3').text()).toBe('Waveform');
    expect(terms()).toEqual([
      'Add markers',
      'On a marker: select it',
      'On a marker: move the selection',
      'Select the markers in a range',
      'Move the view',
      'Zoom',
    ]);
    expect(wrapper.findAll('dd').map((value) => value.text())).toEqual([
      'Tap / Drag',
      'Tap',
      'Drag',
      'Hold, then drag',
      'Drag with two fingers',
      'Pinch',
    ]);
    // An area without touch actions shows its mouse actions, and so does the mouse.
    over(markers, 'touch');
    await flushPromises();
    expect(wrapper.get('h3').text()).toBe('Marker list');
    expect(wrapper.find('[aria-label="Right button click"]').exists()).toBe(true);
    over(timeline, 'mouse');
    await flushPromises();
    expect(terms()).toContain('Remove markers');
    timeline.remove();
    markers.remove();
  });
  it('shows the recording controls of the device in the controls panel while recording', async () => {
    const { f, options } = setup();
    const wrapper = mount(ControlsPanel, options);
    const input = useInputState(f.pinia);
    input.recording = true;
    await flushPromises();
    // Recording needs audio: without it, the panel keeps its editing content.
    expect(wrapper.find('h3').exists()).toBe(false);
    await f.workspace.loadAudio(audioFile());
    await flushPromises();
    expect(wrapper.get('h3').text()).toBe('Record');
    const terms = () => wrapper.findAll('dt').map((term) => term.text());
    expect(terms()).toEqual(expect.arrayContaining(['Play / pause', 'Add marker at playhead']));
    // The taps list the recording keys 1–7, each with its key.
    const taps = wrapper.findAll('.key-binding');
    expect(taps.map((tap) => tap.find('span').text())).toEqual([
      '1:',
      '2:',
      '3:',
      '4:',
      '5:',
      '6:',
      '7:',
    ]);
    expect(taps.every((tap) => tap.find('kbd').exists())).toBe(true);
    // A YuanCon shows its numbered keys and the turntable directions.
    input.device = 'yuancon';
    await flushPromises();
    expect(wrapper.find('.numbered-controller').exists()).toBe(true);
    expect(wrapper.findAll('.yuancon-binding').length).toBeGreaterThan(0);
    // A controller also shows the menu button, which keeps working.
    input.device = 'gamepad';
    await flushPromises();
    expect(wrapper.get('h3').text()).toBe('Record');
    expect(terms().at(-1)).toBe('Menu');
    input.recording = false;
    await flushPromises();
    expect(wrapper.get('h3').text()).toBe('Controller buttons');
  });
  it('exports the checked tracks of the export window, each cut at its row of markers', async () => {
    const { f, options } = setup();
    await f.workspace.loadAudio(audioFile('kick.wav', 96000));
    f.editor.sharedMarkers = false;
    f.actions.setMarker(48);
    await f.workspace.loadAudio(audioFile('snare.wav', 96000), false, { newTrack: true });
    f.actions.setMarker(96);
    const wrapper = mount(ExportDialog, { ...options, props: { modelValue: true } });
    await flushPromises();
    const checked = () =>
      wrapper.findAllComponents(ElCheckbox).map((box) => box.props('modelValue'));
    // Rows: markers of track 1, markers of track 2. The default is the diagonal.
    expect(checked()).toEqual([true, false, false, true]);
    // The row button cycles the first row from its default to all tracks.
    const rowButtons = wrapper
      .findAllComponents(ElButton)
      .filter((button) => ['Default', 'All', 'None'].includes(button.text()));
    await rowButtons[0]?.trigger('click');
    expect(checked()).toEqual([true, true, false, true]);
    await wrapper
      .findAllComponents(ElButton)
      .find((button) => button.text() === 'Export')
      ?.trigger('click');
    const jobs = wrapper.emitted('export')?.[0]?.[0];
    if (!Array.isArray(jobs)) throw new Error('Expected export jobs');
    await f.exporter.exportTracks(jobs);
    // The snare is cut at both rows, so its files carry the row; the kick keeps its name.
    expect(f.exported.map((file) => file.name).sort()).toEqual([
      'kick_000.wav',
      'snare_m1_000.wav',
      'snare_m2_000.wav',
    ]);
  });
  it('checks a track that is off in the export window when the export can read its file', async () => {
    const { f, options } = setup();
    const { snareId } = await twoTracks(f);
    f.editor.addTicks('addMarkers', [0, 24]);
    f.workspace.switchTrack(snareId, false);
    await vi.waitFor(() => expect(f.editor.source).toBeNull());
    const dialog = (mounting: typeof options) => {
      const wrapper = mount(ExportDialog, { ...mounting, props: { modelValue: true } });
      const boxes = () => wrapper.findAllComponents(ElCheckbox);
      return {
        checked: () => boxes().map((box) => box.props('modelValue')),
        disabled: () => boxes().map((box) => box.props('disabled')),
        // The dialog shows its content in the document body.
        titles: () =>
          [...document.body.querySelectorAll('thead th[title]')].map((cell) =>
            cell.getAttribute('title'),
          ),
        close: () => wrapper.unmount(),
      };
    };
    // Rows: the markers of both tracks, then the linked markers. The default is the first row.
    const readable = dialog(options);
    await flushPromises();
    expect(readable.checked()).toEqual([true, true, false, false]);
    expect(readable.disabled()).toEqual([false, false, false, false]);
    expect(readable.titles()).toEqual([
      'kick',
      'snare: the track is off. The export reads its file.',
    ]);
    readable.close();
    // A browser cannot read the files of a project that it opens, until the user relinks them.
    await f.workspace.saveProject();
    const saved = f.saved[0];
    if (!saved) throw new Error('Missing saved project');
    const opened = setup();
    opened.f.opened = { ...saved, reference: null };
    await opened.f.workspace.openProject();
    const unread = dialog(opened.options);
    await flushPromises();
    expect(unread.checked()).toEqual([false, false, false, false]);
    expect(unread.disabled()).toEqual([true, true, true, true]);
    expect(unread.titles()).toEqual(['kick', 'snare: the track is off. Turn it on to export it.']);
  });
  it('disables export without audio and exports real WAV bytes through its button', async () => {
    const { f, options } = setup();
    const wrapper = mount(OutputPanel, options);
    const button = wrapper.findAll('button').find((item) => item.text() === 'Export');
    if (!button) throw new Error('Missing export button');
    expect(button.attributes('disabled')).toBeDefined();
    await f.workspace.loadAudio(audioFile());
    f.actions.setMarker(0);
    await flushPromises();
    expect(button.attributes('disabled')).toBeUndefined();
    await button.trigger('click');
    await flushPromises();
    expect(f.exported).toHaveLength(1);
    expect(new TextDecoder().decode(f.exported[0].bytes.slice(0, 4))).toBe('RIFF');
  });
  it('keeps detection disabled without a source and performs real band analysis after load', async () => {
    const { f, options } = setup();
    const wrapper = mount(DetectionPanel, options);
    const button = wrapper.findAll('button').find((item) => item.text() === 'Detect');
    if (!button) throw new Error('Missing detect button');
    expect(button.attributes('disabled')).toBeDefined();
    await f.workspace.loadAudio(audioFile('short.wav', 4800));
    await flushPromises();
    expect(button.attributes('disabled')).toBeUndefined();
    await button.trigger('click');
    await flushPromises();
    expect(f.editor.bandAnalysis).not.toBeNull();
    expect(f.editor.bandBusy).toBe(false);
  });
  it('shows beside each band name the line that the timeline draws for the band', () => {
    const { options } = setup();
    const wrapper = mount(DetectionPanel, options);
    const line = (band: string) => wrapper.get(`.band-line[data-band="${band}"] line`);
    // Three colors; the mid band is also dashed, so it differs in shape too.
    const colors = ['low', 'mid', 'high'].map((band) => line(band).attributes('stroke'));
    expect(new Set(colors).size).toBe(3);
    expect(line('mid').attributes('stroke-dasharray')).toBe('4 2');
    expect(line('low').attributes('stroke-dasharray')).toBeUndefined();
    expect(line('high').attributes('stroke-dasharray')).toBeUndefined();
  });
});
