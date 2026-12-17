import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import ElementPlus, { ElCheckbox, ElDropdown, ElOption, ElSegmented, ElSelect } from 'element-plus';
import { createI18n } from 'vue-i18n';
import en from '../../src/i18n/en.json';
import ToolbarArea from '../../src/toolbars/ToolbarArea.vue';
import ToolbarSettingsPanel from '../../src/toolbars/ToolbarSettingsPanel.vue';
import { DEFAULT_TOOLBARS, toolbarCommand, useToolbarLayout } from '../../src/commands/toolbars';
import { audioFile, createTestApp } from '../support/app';

afterEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
});
// Registered last, so it runs first: the components unmount before the page is cleared.
enableAutoUnmount(afterEach);

function options(f: ReturnType<typeof createTestApp>) {
  return {
    plugins: [f.pinia, ElementPlus, createI18n({ legacy: false, locale: 'en', messages: { en } })],
    provide: f.provide,
  };
}
function setup(attachTo?: HTMLElement) {
  const f = createTestApp();
  const wrapper = mount(ToolbarArea, {
    attrs: { onCommand: f.run },
    global: options(f),
    attachTo,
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

it('names the keys of the step commands in the tooltip of a value control', () => {
  const { wrapper } = setup();
  // Q makes the grid coarser and W finer.
  expect(wrapper.get('[data-item="grid"]').attributes('title')).toMatch(
    /^Grid cells per measure\. .+ \(Q \/ W\)$/,
  );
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
  // Icons only: each command of the default toolbars has an icon, and its name as the
  // accessible label. A command without an icon shows its name.
  toolbars.setVisible('output', true);
  const output = DEFAULT_TOOLBARS.bars.find((bar) => bar.id === 'output')?.items ?? [];
  toolbars.setItems('output', [...output, 'open-audio']);
  await flushPromises();
  for (const bar of DEFAULT_TOOLBARS.bars)
    for (const item of bar.items.filter(toolbarCommand)) {
      expect(button(item).find('.app-icon').exists(), item).toBe(true);
      expect(label(item).exists(), item).toBe(false);
    }
  expect(button('stop').attributes('aria-label')).toBe('Stop');
  expect(button('place-marker').attributes('aria-label')).toBe('Add marker');
  expect(label('open-audio').text()).toBe('Open audio…');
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

it('opens the toolbar menu with a right click and takes the item under the pointer off', async () => {
  const { f, wrapper, button, toolbars } = setup();
  const menu = () => document.querySelector('[role="menu"][aria-label="Toolbar menu"]');
  const entry = (label: string) =>
    Array.from(menu()?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]') ?? []).find(
      (item) => item.getAttribute('aria-label') === label,
    );
  await button('toggle-snap').trigger('contextmenu', { clientX: 40, clientY: 30 });
  await flushPromises();
  // The menu shows which toolbars are visible.
  expect(entry('Edit toolbar')?.getAttribute('aria-checked')).toBe('true');
  expect(entry('Output toolbar')?.getAttribute('aria-checked')).toBe('false');
  entry('Hide from toolbar')?.click();
  await flushPromises();
  expect(menu()).toBeNull();
  expect(wrapper.find('[data-command="toggle-snap"]').exists()).toBe(false);
  expect(toolbars.layout.bars[0]?.items.slice(-3)).toEqual(['quantize-selection', '|', 'grid']);
  // Outside the items, the menu has no entry for an item. Its commands show toolbars.
  await wrapper.trigger('contextmenu', { clientX: 5, clientY: 5 });
  await flushPromises();
  expect(entry('Hide from toolbar')).toBeUndefined();
  entry('Output toolbar')?.click();
  await flushPromises();
  expect(wrapper.find('[data-toolbar="output"]').exists()).toBe(true);
  // A text field keeps the menu of the browser, which has copy and paste.
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
  wrapper.get('.toolbar-value input').element.dispatchEvent(event);
  await flushPromises();
  expect(event.defaultPrevented).toBe(false);
  expect(menu()).toBeNull();
  await f.run('reset-toolbars');
  expect(toolbars.layout).toBe(DEFAULT_TOOLBARS);
});

it('changes the items of a toolbar, their order and their groups in the settings', async () => {
  const f = createTestApp();
  const wrapper = mount(ToolbarSettingsPanel, { global: options(f) });
  const toolbars = useToolbarLayout(f.pinia);
  const items = () => toolbars.layout.bars.find((bar) => bar.id === 'timing')?.items;
  const rows = () => wrapper.findAll('.toolbar-rows li');
  const offered = () => wrapper.findAllComponents(ElOption).map((option) => option.props('value'));
  const [chooser, add] = wrapper.findAllComponents(ElSelect);
  chooser?.vm.$emit('update:modelValue', 'timing');
  await flushPromises();
  expect(rows().map((row) => row.attributes('data-item'))).toEqual(['bpm', 'shift']);
  // The list of new items leaves out the items of the toolbar. A new item comes last.
  expect(offered()).toContain('grid');
  expect(offered()).not.toContain('bpm');
  add?.vm.$emit('update:modelValue', 'grid');
  await flushPromises();
  expect(items()).toEqual(['bpm', 'shift', 'grid']);
  expect(offered()).not.toContain('grid');
  // A line before an item starts a group. A moved item takes its line with it.
  rows()[2]?.findComponent(ElCheckbox).vm.$emit('update:modelValue', true);
  await flushPromises();
  expect(items()).toEqual(['bpm', 'shift', '|', 'grid']);
  await rows()[2]?.findAll('button')[0]?.trigger('click');
  expect(items()).toEqual(['bpm', '|', 'grid', 'shift']);
  // The first item has no line before it.
  await rows()[0]?.findAll('button')[2]?.trigger('click');
  expect(items()).toEqual(['grid', 'shift']);
  expect(rows()[0]?.findComponent(ElCheckbox).exists()).toBe(false);
  // The settings also hide a toolbar and choose what the buttons show.
  wrapper
    .findAllComponents(ElCheckbox)
    .find((checkbox) => checkbox.text() === 'Show this toolbar')
    ?.vm.$emit('update:modelValue', false);
  wrapper.findComponent(ElSegmented).vm.$emit('update:modelValue', 'text');
  await flushPromises();
  expect(toolbars.visible('timing')).toBe(false);
  expect(toolbars.layout.display).toBe('text');
});

it('moves the focus between the buttons of a toolbar with the arrow keys', async () => {
  const { f, wrapper, button } = setup(document.body);
  await f.workspace.loadAudio(audioFile());
  f.actions.setMarker(24);
  f.editor.setSelectedTicks([24]);
  await flushPromises();
  const stops = () =>
    wrapper
      .get('[data-toolbar="edit"]')
      .findAll('button[tabindex="0"]')
      .map((item) => item.attributes('data-command'));
  const press = async (key: string) => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );
    await flushPromises();
  };
  // The buttons of a toolbar are one stop of the Tab key: the first available button.
  expect(stops()).toEqual(['undo']);
  (button('undo').element as HTMLElement).focus();
  await press('ArrowRight');
  // The arrow of the Undo list comes next. The unavailable Redo is left out.
  expect(document.activeElement?.classList.contains('toolbar-arrow')).toBe(true);
  await press('ArrowRight');
  expect(document.activeElement).toBe(button('place-marker').element);
  // The last focused button is the stop of the Tab key now.
  expect(stops()).toEqual(['place-marker']);
  await press('End');
  expect(document.activeElement).toBe(button('toggle-snap').element);
  await press('Home');
  expect(document.activeElement).toBe(button('undo').element);
  // A field keeps the arrow keys for its text.
  const field = wrapper.get('[data-item="bpm"] input').element as HTMLElement;
  field.focus();
  await press('ArrowLeft');
  expect(document.activeElement).toBe(field);
});

it('moves an unlocked toolbar with the arrow keys on its grip and by dragging its grip', async () => {
  const capture = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'setPointerCapture');
  Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', {
    configurable: true,
    value: vi.fn(),
  });
  onTestFinished(() => {
    if (capture) Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', capture);
    else Reflect.deleteProperty(HTMLElement.prototype, 'setPointerCapture');
  });
  const { f, wrapper, toolbars } = setup(document.body);
  const order = () =>
    wrapper.findAll('[role="toolbar"]').map((bar) => bar.attributes('data-toolbar'));
  const grip = (id: string) => wrapper.get(`[data-toolbar="${id}"] .toolbar-grip`);
  // Locked toolbars have no grips.
  expect(wrapper.find('.toolbar-grip').exists()).toBe(false);
  await f.run('lock-toolbars');
  await flushPromises();
  expect(toolbars.layout.locked).toBe(false);
  (grip('edit').element as HTMLElement).focus();
  await grip('edit').trigger('keydown', { key: 'ArrowRight' });
  await flushPromises();
  expect(order()).toEqual(['timing', 'edit', 'playback']);
  expect(document.activeElement).toBe(grip('edit').element);
  // The dragged toolbar lands before or after the toolbar nearest to the pointer.
  const boxes: Record<string, readonly [number, number, number, number]> = {
    timing: [0, 0, 200, 30],
    edit: [212, 0, 800, 30],
    playback: [0, 32, 500, 62],
  };
  for (const band of wrapper.findAll('.toolbar')) {
    const [left, top, right, bottom] = boxes[band.attributes('data-toolbar') ?? ''] ?? [0, 0, 0, 0];
    band.element.getBoundingClientRect = () => new DOMRect(left, top, right - left, bottom - top);
  }
  await grip('playback').trigger('pointerdown', {
    pointerId: 1,
    button: 0,
    clientX: 5,
    clientY: 45,
  });
  await wrapper.trigger('pointermove', { pointerId: 1, clientX: 50, clientY: 10 });
  expect(wrapper.get('[data-toolbar="timing"]').classes()).toContain('drop-before');
  expect(wrapper.get('[data-toolbar="playback"]').classes()).toContain('is-dragged');
  // Escape ends the drag without a move.
  await wrapper.trigger('keydown', { key: 'Escape' });
  expect(wrapper.find('.drop-before').exists()).toBe(false);
  await wrapper.trigger('pointerup', { pointerId: 1, clientX: 50, clientY: 10 });
  expect(order()).toEqual(['timing', 'edit', 'playback']);
  await grip('playback').trigger('pointerdown', {
    pointerId: 2,
    button: 0,
    clientX: 5,
    clientY: 45,
  });
  await wrapper.trigger('pointermove', { pointerId: 2, clientX: 50, clientY: 10 });
  await wrapper.trigger('pointerup', { pointerId: 2, clientX: 50, clientY: 10 });
  expect(order()).toEqual(['playback', 'timing', 'edit']);
});

it('adds a marker when Add marker goes down, with the time of the press', async () => {
  const f = createTestApp();
  const run = vi.fn(f.run);
  const wrapper = mount(ToolbarArea, { attrs: { onCommand: run }, global: options(f) });
  await f.workspace.loadAudio(audioFile());
  f.editor.setCursorTick(24);
  await flushPromises();
  const add = wrapper.get('button[data-command="place-marker"]');
  // A finger or the left mouse button adds the marker when it goes down.
  await add.trigger('pointerdown', { pointerType: 'touch', button: 0 });
  expect(run).toHaveBeenCalledTimes(1);
  expect(run).toHaveBeenLastCalledWith('place-marker', expect.any(Number));
  await flushPromises();
  expect(f.editor.ticks).toEqual([24]);
  // The click after the press does nothing, and the right mouse button adds nothing.
  await add.trigger('click', { detail: 1 });
  await add.trigger('pointerdown', { pointerType: 'mouse', button: 2 });
  expect(run).toHaveBeenCalledTimes(1);
  // A click from a key adds the marker, without a time.
  await add.trigger('click', { detail: 0 });
  expect(run).toHaveBeenCalledTimes(2);
  expect(run).toHaveBeenLastCalledWith('place-marker', undefined);
});
