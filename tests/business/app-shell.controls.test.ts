import { enableAutoUnmount, mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { ElInputNumber, ElSelect, ElOption } from 'element-plus';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import NumberField from '../../src/ui/NumberField.vue';
import ToolbarValue from '../../src/toolbars/ToolbarValue.vue';
import { playbackKey } from '../../src/playback';
import AboutDialog from '../../src/app/components/AboutDialog.vue';
import ApplicationMenu from '../../src/app/components/ApplicationMenu.vue';
import { APPLICATION_MENU } from '../../src/commands/menu';
import { useEditorStore } from '../../src/slicing/editor-store';
import { GRID_DENSITIES } from '../../src/core/gridlines';
import { MAX_TICKS } from '../../src/core/timebase';
import { fixture, mountPlugins, silentPlayback } from '../support/app';
import { editorSource } from '../support/web-audio';
import { creditLinks } from '../../src/platform/about-links';
import * as platformApi from '../../src/platform';
import type { Platform } from '../../src/platform/contracts';
import { createTauriPlatform } from '../../src/platform/tauri';

enableAutoUnmount(afterEach);

function setup() {
  const { pinia, plugins } = mountPlugins();
  const editor = useEditorStore(pinia);
  return { editor, global: { plugins, provide: { [playbackKey]: silentPlayback(editor) } } };
}
/** The app runs on this host in the test: `browser` is the web version, `tauri` the desktop app. */
function runOn(host: Platform['kind']): void {
  const platform = platformApi.getPlatform();
  vi.spyOn(platformApi, 'getPlatform').mockReturnValue({ ...platform, kind: host });
}

describe('application controls', () => {
  it('commits toolbar fields through validation and offers every canonical grid density', async () => {
    const instance = setup();
    const bpm = mount(ToolbarValue, { props: { control: 'bpm' }, global: instance.global });
    const number = bpm.getComponent(ElInputNumber);
    const oldBpm = instance.editor.doc.bpm;
    const revision = instance.editor.docRevision;
    number.vm.$emit('update:modelValue', Number.NaN);
    await nextTick();
    expect(instance.editor.doc.bpm).toBe(oldBpm);
    number.vm.$emit('update:modelValue', 175);
    await nextTick();
    expect(instance.editor.doc.bpm).toBe(175);
    expect(instance.editor.docRevision).toBeGreaterThan(revision);
    instance.editor.setDocumentOptions({ bpm: 140 });
    await nextTick();
    expect(number.props('modelValue')).toBe(140);
    const grid = mount(ToolbarValue, { props: { control: 'grid' }, global: instance.global });
    expect(grid.findAllComponents(ElOption).map((option) => option.props('value'))).toEqual(
      GRID_DENSITIES,
    );
    grid.getComponent(ElSelect).vm.$emit('update:modelValue', 12);
    await nextTick();
    expect(instance.editor.grid).toBe(12);
    grid.getComponent(ElSelect).vm.$emit('update:modelValue', 3);
    await nextTick();
    expect(instance.editor.grid).toBe(12);
  });
  it('steps a number box with the wheel and the arrow keys to multiples of its step', async () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const instance = setup();
    const wrapper = mount(ToolbarValue, { props: { control: 'bpm' }, global: instance.global });
    const bpm = wrapper.getComponent(ElInputNumber);
    const shown = () => bpm.get('input').element.value;
    instance.editor.setDocumentOptions({ bpm: 120.37 });
    await nextTick();
    // The BPM step is 0.1. The first notch takes the part under 0.1 along: 120.37 → 120.4 → 120.5.
    // Notches can arrive faster than the box redraws.
    void bpm.trigger('wheel', { deltaY: -100 });
    await bpm.trigger('wheel', { deltaY: -100 });
    expect(shown()).toBe('120.5');
    // The wheel gesture is one edit, made when the wheel rests.
    expect(instance.editor.doc.bpm).toBe(120.37);
    vi.advanceTimersByTime(400);
    await nextTick();
    expect(instance.editor.doc.bpm).toBe(120.5);
    instance.editor.undo();
    await nextTick();
    expect(instance.editor.doc.bpm).toBe(120.37);
    // Down goes to the multiple below; the arrow keys follow the same rule and edit at once.
    await bpm.trigger('wheel', { deltaY: 100 });
    vi.advanceTimersByTime(400);
    await nextTick();
    expect(instance.editor.doc.bpm).toBe(120.3);
    await bpm.get('input').trigger('keydown', { key: 'ArrowUp' });
    expect(instance.editor.doc.bpm).toBe(120.4);
    await bpm.get('input').trigger('keydown', { key: 'ArrowDown' });
    await bpm.get('input').trigger('keydown', { key: 'ArrowDown' });
    expect(instance.editor.doc.bpm).toBe(120.2);
    // Typed digits stay as typed.
    bpm.vm.$emit('update:modelValue', 172.33);
    await nextTick();
    expect(instance.editor.doc.bpm).toBe(172.33);
  });
  it('steps a number box with its + and − buttons to multiples of its step', async () => {
    const instance = setup();
    const wrapper = mount(NumberField, {
      props: {
        modelValue: 120.37,
        step: 0.1,
        'onUpdate:modelValue': (value: number | undefined) =>
          wrapper.setProps({ modelValue: value }),
      },
      global: instance.global,
    });
    const press = async (button: string) => {
      const target = wrapper.get(button);
      await target.trigger('pointerdown');
      await target.trigger('mousedown');
      await target.trigger('pointerup');
      document.dispatchEvent(new MouseEvent('mouseup'));
      await nextTick();
    };
    await press('.el-input-number__increase');
    expect(wrapper.props('modelValue')).toBe(120.4);
    await press('.el-input-number__decrease');
    await press('.el-input-number__decrease');
    expect(wrapper.props('modelValue')).toBe(120.2);
  });
  it('keeps a number that is not on a step valid for the browser, so it shows no message', async () => {
    const instance = setup();
    const wrapper = mount(NumberField, {
      props: { modelValue: 120.37, step: 0.1, min: 0.01 },
      global: instance.global,
    });
    const input = wrapper.get('input').element;
    expect(input.validity.valid).toBe(true);
    // Element Plus writes a new step to the input element.
    await wrapper.setProps({ step: 0.125 });
    expect(input.validity.valid).toBe(true);
  });
  it.each(['browser', 'tauri'] as const)('draws lines only between menu commands (%s)', (host) => {
    runOn(host);
    const wrapper = mount(ApplicationMenu, { global: setup().global });
    const popups = wrapper.findAll('.menu-popup');
    expect(popups).toHaveLength(APPLICATION_MENU.length);
    for (const popup of popups) {
      const kinds = popup
        .findAll('hr, [role^="menuitem"]')
        .map((node) => (node.element.tagName === 'HR' ? 'line' : 'command'));
      expect(kinds[0]).toBe('command');
      expect(kinds.at(-1)).toBe('command');
      expect(kinds.join(' ')).not.toContain('line line');
    }
  });
  // The web version has no data folder to open; it explains where its data is instead.
  it.each([
    ['browser', false],
    ['tauri', true],
  ] as const)('has the data folder command only in the desktop app (%s)', (host, desktop) => {
    runOn(host);
    const wrapper = mount(ApplicationMenu, { global: setup().global });
    expect(wrapper.find('[data-command="open-data-folder"]').exists()).toBe(desktop);
    expect(wrapper.find('[data-command="data-location"]').exists()).toBe(!desktop);
  });
  it('has the BMSE clipboard exchange in the menu bar, not only on keys and panel buttons', () => {
    const wrapper = mount(ApplicationMenu, { global: setup().global });
    expect(wrapper.find('[data-command="copy-bmse"]').exists()).toBe(true);
    expect(wrapper.find('[data-command="paste-bmse"]').exists()).toBe(true);
  });
  it('checks the switching commands of the menu on the left', async () => {
    const instance = setup();
    const wrapper = mount(ApplicationMenu, { global: instance.global });
    const item = (command: string) => wrapper.get(`[data-command="${command}"]`);
    for (const command of ['toggle-track-mute', 'toggle-track-solo']) {
      expect(item(command).attributes('role')).toBe('menuitemcheckbox');
      expect(item(command).attributes('aria-checked')).toBe('false');
    }
    // A new project shares markers across tracks.
    expect(item('toggle-shared-markers').attributes('aria-checked')).toBe('true');
    // A command that does not switch has no check column state.
    expect(item('about').attributes('role')).toBe('menuitem');
    expect(item('about').attributes('aria-checked')).toBeUndefined();
    instance.editor.setTrackMix(instance.editor.track.trackId, { muted: true });
    instance.editor.sharedMarkers = false;
    await nextTick();
    expect(item('toggle-track-mute').attributes('aria-checked')).toBe('true');
    expect(item('toggle-track-mute').find('.menu-check.on').exists()).toBe(true);
    expect(item('toggle-shared-markers').attributes('aria-checked')).toBe('false');
    expect(item('toggle-track-solo').find('.menu-check.on').exists()).toBe(false);
  });
  it('names the edit that undo or redo takes back in the Edit menu', async () => {
    const instance = setup();
    const wrapper = mount(ApplicationMenu, { global: instance.global });
    const label = (command: string) =>
      wrapper.get(`[data-command="${command}"]`).attributes('aria-label');
    expect(label('undo')).toBe('Undo');
    instance.editor.setTicks('addMarkers', [24]);
    instance.editor.setDocumentOptions({ bpm: 140 });
    await nextTick();
    expect(label('undo')).toBe('Undo BPM');
    expect(label('redo')).toBe('Redo');
    instance.editor.undo();
    await nextTick();
    expect(label('undo')).toBe('Undo Add markers');
    expect(label('redo')).toBe('Redo BPM');
  });
  it('updates menu availability as the project changes and emits selected commands', async () => {
    const instance = setup();
    const wrapper = mount(ApplicationMenu, { global: instance.global });
    instance.editor.setTicks('addMarkers', [24]);
    await nextTick();
    const clear = wrapper.get<HTMLButtonElement>('[data-command="clear-markers"]');
    expect(clear.element.disabled).toBe(false);
    await wrapper.get('[data-command="save-project"]').trigger('click');
    expect(wrapper.emitted('command')).toEqual([['save-project']]);
  });
  it('filters BMHelper cuts with one undo entry and preserves the BPM', () => {
    const f = fixture();
    onTestFinished(() => f.dispose());
    f.editor.setDocumentOptions({ bpm: 120 });
    f.editor.setTicks('addMarkers', [24]);
    f.editor.setSource(editorSource(48000));
    f.actions.applyBmhelperCuts([-1, 0, 48, 1000, MAX_TICKS, 0.5]);
    expect(f.editor.ticks).toEqual([0, 48]);
    expect(f.editor.doc.bpm).toBe(120);
    expect(f.editor.status.segments[0]).toMatchObject({
      key: 'bmhAppliedDropped',
      params: { count: 2, dropped: 4 },
    });
    f.editor.undo();
    expect(f.editor.ticks).toEqual([24]);
  });
  it('shows the full bundled build identity in About', () => {
    const instance = setup();
    const wrapper = mount(AboutDialog, {
      props: {
        modelValue: true,
        identity: {
          name: 'woslicer-dx',
          version: '0.3.0',
          commit: '0123456789abcdef0123456789abcdef01234567',
          dirty: true,
          builtAt: '2026-01-01T00:00:00Z',
          repositoryUrl: null,
        },
      },
      global: {
        ...instance.global,
        stubs: { ElDialog: { template: '<div><slot /><slot name="footer" /></div>' } },
      },
    });
    expect(wrapper.text()).toContain('0123456789abcdef0123456789abcdef01234567');
    expect(wrapper.text()).toContain('2026-01-01T00:00:00Z');
    expect(wrapper.text()).toContain('Uncommitted changes');
    expect(wrapper.text()).toContain('v0.3.0');
    expect(wrapper.text()).toContain('No project link in this build.');
    const links = wrapper.findAll('.credits a');
    expect(links.map((link) => link.text())).toEqual([
      'woslicer II/III — wosderge',
      'Be-Music Helper — exclusion',
      'waveform-playlist — Naomi',
      'audio-decode / Symphonia',
    ]);
    expect(links.map((link) => link.attributes('href'))).toEqual(Object.values(creditLinks));
    for (const link of links) {
      expect(link.attributes('target')).toBe('_blank');
      expect(link.attributes('rel')).toBe('noopener noreferrer');
    }
    expect(wrapper.text()).toContain('MPL-2.0');
  });
  it('opens every About credit through its fixed native identifier', async () => {
    const instance = setup();
    vi.spyOn(platformApi, 'getPlatform').mockReturnValue(createTauriPlatform());
    const calls: { command: string; payload: unknown }[] = [];
    mockIPC((command, payload) => {
      calls.push({ command, payload });
    });
    onTestFinished(clearMocks);
    const wrapper = mount(AboutDialog, {
      props: { modelValue: true, identity: null },
      global: {
        ...instance.global,
        stubs: { ElDialog: { template: '<div><slot /><slot name="footer" /></div>' } },
      },
    });
    for (const [id, url] of Object.entries(creditLinks)) {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true });
      wrapper.get(`a[href="${url}"]`).element.dispatchEvent(event);
      await nextTick();
      expect(event.defaultPrevented).toBe(true);
      expect(calls.at(-1)).toEqual({ command: 'open_about_link', payload: { link: id } });
    }
    expect(calls).toHaveLength(Object.keys(creditLinks).length);
  });
});
