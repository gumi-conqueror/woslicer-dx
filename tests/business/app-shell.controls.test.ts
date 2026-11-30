import { mount } from '@vue/test-utils';
import { createPinia, disposePinia } from 'pinia';
import { nextTick } from 'vue';
import { ElInputNumber, ElSelect, ElOption } from 'element-plus';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import NumberField from '../../src/ui/NumberField.vue';
import DocumentOptions from '../../src/app/components/DocumentOptions.vue';
import EditorToolbar from '../../src/app/components/EditorToolbar.vue';
import WorkspacePanels from '../../src/app/components/WorkspacePanels.vue';
import AboutDialog from '../../src/app/components/AboutDialog.vue';
import ApplicationMenu from '../../src/app/components/ApplicationMenu.vue';
import { APPLICATION_MENU } from '../../src/commands/menu';
import { APP_COMMANDS, commandEnabled, commandLabel } from '../../src/commands/commands';
import { setupI18n } from '../../src/i18n/setup';
import { useEditorStore } from '../../src/slicing/editor-store';
import { useBmhelperStore } from '../../src/bmhelper/store';
import { useUiPreferencesStore } from '../../src/ui/preferences';
import { GRID_DENSITIES } from '../../src/core/gridlines';
import { MAX_TICKS } from '../../src/core/timebase';
import { createI18n } from 'vue-i18n';
import en from '../../src/i18n/en.json';
import { fixture } from '../support/app';
import { creditLinks } from '../../src/platform/about-links';
import * as platformApi from '../../src/platform';
import { createTauriPlatform } from '../../src/platform/tauri';

function setup() {
  const pinia = createPinia();
  const localization = setupI18n(pinia, { storage: null, locales: ['en'] });
  const editor = useEditorStore(pinia);
  return {
    pinia,
    localization,
    editor,
    global: { plugins: [pinia, localization.i18n] },
    dispose() {
      localization.stop();
      disposePinia(pinia);
    },
  };
}
const source = {
  name: 'example',
  reference: null,
  sampleRate: 48000,
  channels: 1,
  length: 48000,
  data: [new Int16Array(48000)],
  sourceFormat: { kind: 'pcm' as const, bits: 16 },
  floatData: [new Float32Array(48000)],
};

describe('application controls', () => {
  it('commits document fields through validation and exposes every canonical grid density', async () => {
    const instance = setup();
    const wrapper = mount(DocumentOptions, { global: instance.global });
    try {
      const numbers = wrapper.findAllComponents(ElInputNumber);
      const oldBpm = instance.editor.doc.bpm;
      const revision = instance.editor.docRevision;
      numbers[0].vm.$emit('update:modelValue', Number.NaN);
      await nextTick();
      expect(instance.editor.doc.bpm).toBe(oldBpm);
      numbers[0].vm.$emit('update:modelValue', 175);
      await nextTick();
      expect(instance.editor.doc.bpm).toBe(175);
      expect(instance.editor.docRevision).toBeGreaterThan(revision);
      numbers[2].vm.$emit('update:modelValue', -1);
      await nextTick();
      expect(instance.editor.doc.fadeoutMs).toBeGreaterThanOrEqual(0);
      expect(wrapper.findAllComponents(ElOption).map((option) => option.props('value'))).toEqual(
        GRID_DENSITIES,
      );
      wrapper.findComponent(ElSelect).vm.$emit('update:modelValue', 12);
      await nextTick();
      expect(instance.editor.grid).toBe(12);
      wrapper.findComponent(ElSelect).vm.$emit('update:modelValue', 3);
      await nextTick();
      expect(instance.editor.grid).toBe(12);
      instance.editor.setDocumentOptions({ bpm: 140 });
      await nextTick();
      expect(numbers[0].props('modelValue')).toBe(140);
    } finally {
      wrapper.unmount();
      instance.dispose();
    }
  });
  it('steps a number box with the wheel and the arrow keys to multiples of its step', async () => {
    vi.useFakeTimers();
    const instance = setup();
    const wrapper = mount(DocumentOptions, { global: instance.global });
    try {
      const bpm = wrapper.findAllComponents(ElInputNumber)[0];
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
    } finally {
      wrapper.unmount();
      instance.dispose();
      vi.useRealTimers();
    }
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
    try {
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
    } finally {
      wrapper.unmount();
      instance.dispose();
    }
  });
  it('keeps settings in the toolbar and places calibration and help in their menus', async () => {
    const instance = setup();
    const wrapper = mount(EditorToolbar, { global: instance.global });
    try {
      expect(wrapper.findComponent(DocumentOptions).exists()).toBe(true);
      expect(wrapper.text()).not.toContain('Calibrate');
      const commandsOf = (label: string) =>
        APPLICATION_MENU.find((group) => group.label === label)?.commands.flatMap((item) =>
          item ? [item.id] : [],
        );
      expect(commandsOf('menu.tools')).toEqual([
        'toggle-recording',
        'connect-yuancon',
        'calibrate',
        'input-settings',
      ]);
      expect(commandsOf('menu.help')).toEqual([
        'help',
        'troubleshoot',
        'open-data-folder',
        'data-location',
        'about',
      ]);
      expect(commandEnabled('calibrate', instance.editor)).toBe(false);
      instance.editor.setSource(source);
      await nextTick();
      expect(commandEnabled('calibrate', instance.editor)).toBe(true);
    } finally {
      wrapper.unmount();
      instance.dispose();
    }
  });
  it('renders the application menu in every locale and keeps its commands inside the app command set', async () => {
    const instance = setup();
    const wrapper = mount(ApplicationMenu, { global: instance.global });
    try {
      const groups = APPLICATION_MENU;
      const menuCommands = groups.flatMap((group) =>
        group.commands.flatMap((item) => (item ? [item.id] : [])),
      );
      expect(new Set(menuCommands).size).toBe(menuCommands.length);
      expect(menuCommands.every((command) => APP_COMMANDS.includes(command))).toBe(true);
      expect(wrapper.find('[role="menubar"]').exists()).toBe(true);
      const translate = instance.localization.i18n.global.t;
      for (const language of ['en', 'zh', 'ja', 'ko']) {
        useUiPreferencesStore(instance.pinia).setLanguage(language);
        await nextTick();
        for (const group of groups) {
          // Group buttons render immediately; dropdown items mount on open, so their
          // labels are verified through the same translator the component uses.
          expect(wrapper.text()).toContain(translate(group.label));
          for (const item of group.commands)
            if (item) expect(translate(commandLabel(item.id))).not.toMatch(/^(menu|chrome)\./);
        }
      }
    } finally {
      wrapper.unmount();
      instance.dispose();
    }
  });
  it.each([false, true])('draws lines only between menu commands (desktop: %s)', (desktop) => {
    const instance = setup();
    const wrapper = mount(ApplicationMenu, { props: { desktop }, global: instance.global });
    try {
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
      // The web version has no data folder to open; it explains where its data is instead.
      expect(wrapper.find('[data-command="open-data-folder"]').exists()).toBe(desktop);
      expect(wrapper.find('[data-command="data-location"]').exists()).toBe(!desktop);
    } finally {
      wrapper.unmount();
      instance.dispose();
    }
  });
  it('checks the switching commands of the menu on the left', async () => {
    const instance = setup();
    const wrapper = mount(ApplicationMenu, { global: instance.global });
    try {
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
    } finally {
      wrapper.unmount();
      instance.dispose();
    }
  });
  it('updates menu availability as the project changes and emits selected commands', async () => {
    const instance = setup();
    const wrapper = mount(ApplicationMenu, { global: instance.global });
    try {
      const disabled = (command: string) => {
        return wrapper.get<HTMLButtonElement>(`[data-command="${command}"]`).element.disabled;
      };
      instance.editor.setTicks([24]);
      await nextTick();
      expect(disabled('open-audio')).toBe(false);
      expect(disabled('clear-markers')).toBe(false);
      expect(disabled('open-audio')).toBe(false);
      await wrapper.get('[data-command="save-project"]').trigger('click');
      expect(wrapper.emitted('command')).toEqual([['save-project']]);
    } finally {
      wrapper.unmount();
      instance.dispose();
    }
  });
  it('filters BMHelper cuts with one undo entry and preserves the BPM', () => {
    const f = fixture();
    onTestFinished(() => f.dispose());
    f.editor.setDocumentOptions({ bpm: 120 });
    f.editor.setTicks([24]);
    f.editor.setSource(source);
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
  it('keeps the BMHelper file name while its panel is hidden and shown again', async () => {
    const f = fixture();
    const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } });
    const wrapper = mount(WorkspacePanels, {
      global: {
        plugins: [f.pinia, i18n],
        provide: f.provide,
        stubs: {
          BMHelperPanel: true,
          SourceInfo: true,
          MarkerList: true,
          DetectionPanel: true,
          OutputPanel: true,
        },
      },
    });
    try {
      const bmh = useBmhelperStore(f.pinia);
      bmh.name = 'retained';
      await wrapper.get('button[aria-label="BMHelper"]').trigger('click');
      await nextTick();
      await wrapper.get('button[aria-label="BMHelper"]').trigger('click');
      await nextTick();
      expect(bmh.name).toBe('retained');
    } finally {
      wrapper.unmount();
      await f.dispose();
    }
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
    try {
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
    } finally {
      wrapper.unmount();
      instance.dispose();
    }
  });
  it('opens every About credit through its fixed native identifier', async () => {
    const instance = setup();
    vi.spyOn(platformApi, 'getPlatform').mockReturnValue(createTauriPlatform());
    const calls: { command: string; payload: unknown }[] = [];
    mockIPC((command, payload) => {
      calls.push({ command, payload });
    });
    const wrapper = mount(AboutDialog, {
      props: { modelValue: true, identity: null },
      global: {
        ...instance.global,
        stubs: { ElDialog: { template: '<div><slot /><slot name="footer" /></div>' } },
      },
    });
    try {
      for (const [id, url] of Object.entries(creditLinks)) {
        const event = new MouseEvent('click', { bubbles: true, cancelable: true });
        wrapper.get(`a[href="${url}"]`).element.dispatchEvent(event);
        await nextTick();
        expect(event.defaultPrevented).toBe(true);
        expect(calls.at(-1)).toEqual({ command: 'open_about_link', payload: { link: id } });
      }
      expect(calls).toHaveLength(Object.keys(creditLinks).length);
    } finally {
      wrapper.unmount();
      clearMocks();
      instance.dispose();
    }
  });
});
