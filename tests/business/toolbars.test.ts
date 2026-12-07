import { afterEach, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import ElementPlus, { ElDropdown } from 'element-plus';
import { createI18n } from 'vue-i18n';
import en from '../../src/i18n/en.json';
import ToolbarArea from '../../src/toolbars/ToolbarArea.vue';
import { useToolbarLayout } from '../../src/commands/toolbars';
import { audioFile, createTestApp } from '../support/app';

enableAutoUnmount(afterEach);
afterEach(() => localStorage.clear());

function setup() {
  const f = createTestApp();
  const wrapper = mount(ToolbarArea, {
    attrs: { onCommand: f.run },
    global: {
      plugins: [
        f.pinia,
        ElementPlus,
        createI18n({ legacy: false, locale: 'en', messages: { en } }),
      ],
      provide: f.provide,
    },
  });
  const button = (command: string) => wrapper.get(`button[data-command="${command}"]`);
  return { f, wrapper, button, toolbars: useToolbarLayout(f.pinia) };
}

it('runs the commands of the toolbar buttons and shows their state', async () => {
  const { f, wrapper, button } = setup();
  // The output toolbar is hidden at first.
  expect(wrapper.findAll('[role="toolbar"]').map((bar) => bar.attributes('data-toolbar'))).toEqual([
    'edit',
    'timing',
    'playback',
  ]);
  expect(button('play-pause').attributes('disabled')).toBeDefined();
  await f.workspace.loadAudio(audioFile());
  await flushPromises();
  const toggle = vi.spyOn(f.playback, 'togglePlayPause');
  await button('play-pause').trigger('click');
  expect(toggle).toHaveBeenCalledOnce();
  f.playback.seekSample(24000);
  await button('stop').trigger('click');
  expect(f.editor.playheadSample).toBe(0);
  // A toggle button is pressed while its setting is on.
  expect(button('toggle-snap').attributes('aria-pressed')).toBe('true');
  await button('toggle-snap').trigger('click');
  expect(f.editor.snap).toBe(false);
  expect(button('toggle-snap').attributes('aria-pressed')).toBe('false');
  // Buttons are available as their commands are.
  expect(button('quantize-selection').attributes('disabled')).toBeDefined();
  f.actions.setMarker(24);
  f.editor.setSelectedTicks([24]);
  await flushPromises();
  expect(button('quantize-selection').attributes('disabled')).toBeUndefined();
  // The tooltip of Undo names the step that it takes back.
  expect(button('undo').attributes('title')).toMatch(/^Undo Add markers/);
});

it('undoes several steps at once from the list beside Undo', async () => {
  const { f, wrapper } = setup();
  f.editor.setDocumentOptions({ bpm: 150 });
  f.actions.setMarker(24);
  f.actions.setMarker(48);
  await flushPromises();
  const undo = wrapper.findAllComponents(ElDropdown)[0];
  if (!undo) throw new Error('Missing the list of Undo');
  // The list names the steps, the latest first; the second entry undoes two steps.
  undo.vm.$emit('command', 2);
  await flushPromises();
  expect(f.editor.ticks).toEqual([]);
  expect(f.editor.doc.bpm).toBe(150);
  expect(f.editor.redoSteps).toEqual(['addMarkers', 'addMarkers']);
});

it('shows icons, icons and text, or text as chosen, and text where a command has no icon', async () => {
  const { wrapper, button, toolbars } = setup();
  const label = (command: string) => button(command).find('.toolbar-text');
  // Icons only: Stop has an icon and its name as the accessible label; Cut has no icon.
  expect(label('stop').exists()).toBe(false);
  expect(button('stop').attributes('aria-label')).toBe('Stop');
  expect(button('stop').find('.app-icon').exists()).toBe(true);
  expect(label('cut-selection').text()).toBe('Cut');
  toolbars.setDisplay('icons-text');
  await flushPromises();
  expect(label('stop').text()).toBe('Stop');
  expect(button('stop').find('.app-icon').exists()).toBe(true);
  toolbars.setDisplay('text');
  await flushPromises();
  expect(button('stop').find('.app-icon').exists()).toBe(false);
  // A hidden toolbar and an emptied toolbar are not shown.
  toolbars.setVisible('edit', false);
  toolbars.setItems('timing', []);
  toolbars.setVisible('output', true);
  await flushPromises();
  expect(wrapper.findAll('[role="toolbar"]').map((bar) => bar.attributes('data-toolbar'))).toEqual([
    'playback',
    'output',
  ]);
});
