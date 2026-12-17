import { mount } from '@vue/test-utils';
import { afterEach, expect, it, onTestFinished } from 'vitest';
import { createPinia } from 'pinia';
import { nextTick } from 'vue';
import {
  BINDINGS,
  bindingId,
  chordKeys,
  gamepadBinding,
  gamepadControls,
  keyBinding,
  recordingKeys,
  shortcutLabel,
  applyBindingOverrides,
} from '../../src/input/bindings';
import {
  parseOverrides,
  reservedKey,
  useBindingOverrides,
} from '../../src/input/binding-overrides';
import { createGamepadReader } from '../../src/input/gamepad';
import { setupI18n } from '../../src/i18n/setup';
import HelpDialog from '../../src/app/components/HelpDialog.vue';

afterEach(() => {
  localStorage.clear();
  applyBindingOverrides({});
});
const row = (id: string) => {
  const found = BINDINGS.find((binding) => bindingId(binding) === id);
  if (!found) throw new Error(id);
  return found;
};
const press = (key: string) => new KeyboardEvent('keydown', { key });
/** A controller poll with these buttons held. */
function pad(buttons: number[] = []) {
  return {
    index: 0,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, (_, index) => ({
      pressed: buttons.includes(index),
      touched: false,
      value: buttons.includes(index) ? 1 : 0,
    })),
  };
}
const Y = 3,
  LB = 4,
  LT = 6,
  MENU = 9;

it('moves a key to its new command, keeps it on this device and restores defaults', async () => {
  const overrides = useBindingOverrides(createPinia());
  overrides.assign(row('edit/undo'), 'keyboard', { key: 'z' });
  expect(keyBinding(press('z'), 'edit')?.command).toBe('undo');
  // The key left its previous command.
  expect(shortcutLabel('toggle-marker')).toBe('');
  expect(shortcutLabel('undo')).toBe('Z');
  overrides.assign(row('edit/undo'), 'gamepad', 'x');
  expect(gamepadBinding('x', 'edit')?.command).toBe('undo');
  await nextTick();
  // A new app start reads the stored bindings.
  const reopened = useBindingOverrides(createPinia());
  expect(keyBinding(press('z'), 'edit')?.command).toBe('undo');
  reopened.restore(row('edit/undo'), 'keyboard');
  expect(shortcutLabel('undo')).toBe('Ctrl+Z');
  // Toggle marker stays without Z until its own default is restored.
  expect(shortcutLabel('toggle-marker')).toBe('');
  reopened.restoreAll();
  await nextTick();
  expect(shortcutLabel('toggle-marker')).toBe('Z');
  expect(gamepadBinding('x', 'edit')?.command).toBe('toggle-marker');
  expect(localStorage.getItem('woslicer.bindings')).toBeNull();
});

it('shows a changed editing key in the open guide at once', async () => {
  const pinia = createPinia();
  const localization = setupI18n(pinia, { storage: null, locales: ['en'] });
  onTestFinished(() => localization.stop());
  const guide = mount(HelpDialog, {
    props: { modelValue: true },
    global: {
      plugins: [pinia, localization.i18n],
      stubs: { ElDialog: { template: '<div><slot /></div>' } },
    },
  });
  onTestFinished(() => guide.unmount());
  /** The key caps that the guide shows for a command; undefined when it has no row. */
  const keys = (label: string) => {
    const term = guide.findAll('dt').find((item) => item.text() === label)?.element;
    return (
      term &&
      [...(term.nextElementSibling?.querySelectorAll('kbd') ?? [])].map((key) => key.textContent)
    );
  };
  expect(keys('Undo')).toEqual(['Ctrl', 'Z']);
  useBindingOverrides(pinia).assign(row('edit/undo'), 'keyboard', { key: 'z' });
  await nextTick();
  expect(keys('Undo')).toEqual(['Z']);
  // Z left Toggle marker, which has no other key, so the guide no longer lists it.
  expect(keys('Toggle marker at cursor')).toBeUndefined();
});

it('binds recording keys by position and clears a binding', () => {
  const overrides = useBindingOverrides(createPinia());
  overrides.assign(row('recording/recording-tap/1'), 'keyboard', { code: 'KeyJ' });
  const tap = keyBinding(new KeyboardEvent('keydown', { key: 'j', code: 'KeyJ' }), 'recording');
  expect(tap?.args?.keys).toEqual([1]);
  // The recording guide shows the new key.
  expect(recordingKeys()[0]).toMatchObject({ key: '1' });
  expect(recordingKeys()[0]?.keyboard.map(chordKeys)).toEqual([['J']]);
  overrides.clear(row('recording/recording-tap/1'), 'keyboard');
  expect(keyBinding(new KeyboardEvent('keydown', { key: 'j', code: 'KeyJ' }), 'recording')).toBe(
    undefined,
  );
});

it('records a chord for an editing command and the control alone for a recording command', () => {
  const overrides = useBindingOverrides(createPinia());
  const read = createGamepadReader();
  overrides.capture = { row: row('edit/undo'), device: 'gamepad' };
  // LT alone waits for the button that makes the chord.
  expect(overrides.captureGamepad(read(pad([LT]), 0, true))).toBe(true);
  expect(overrides.capture).not.toBeNull();
  overrides.captureGamepad(read(pad([LT, Y]), 20, true));
  expect(overrides.capture).toBeNull();
  expect(gamepadBinding('lt+y', 'edit')?.command).toBe('undo');
  // The chord left its previous command; Y alone still previews.
  expect(gamepadControls('preview-previous')).toEqual([]);
  expect(gamepadBinding('y', 'edit')?.command).toBe('preview');
  read(pad(), 40, true);
  // Recording mode makes no chords, so its rows take the button alone.
  overrides.capture = { row: row('recording/rate-up'), device: 'gamepad' };
  overrides.captureGamepad(read(pad([LT]), 60, true));
  overrides.captureGamepad(read(pad([LT, LB]), 80, true));
  expect(gamepadBinding('lb', 'recording')?.command).toBe('rate-up');
  read(pad(), 100, true);
  // Menu cancels and keeps the binding.
  overrides.capture = { row: row('edit/undo'), device: 'gamepad' };
  overrides.captureGamepad(read(pad([MENU]), 120, true));
  expect(overrides.capture).toBeNull();
  expect(gamepadControls('undo')).toEqual(['lt+y']);
  // Without a recording, the controller drives the app.
  expect(overrides.captureGamepad(read(pad([Y]), 140, true))).toBe(false);
});

it('reads only valid stored bindings and reserves menu keys', () => {
  expect(
    parseOverrides({
      version: 2,
      overrides: {
        'edit/undo': { keyboard: [{ key: 'u' }, { bad: 1 }], gamepad: ['lt+x', 'turbo', 'lt'] },
        // Recording mode makes no chords, and Menu is reserved.
        'recording/rate-up': { gamepad: ['lt+lb', 'menu', 'lb'] },
        'edit/gone': { keyboard: [{ key: 'q' }] },
      },
    }),
  ).toEqual({
    'edit/undo': { keyboard: [{ key: 'u' }], gamepad: ['lt+x'] },
    'recording/rate-up': { gamepad: ['lb'] },
  });
  // The bindings of version 1 were made for the controller layout without chords.
  expect(parseOverrides({ version: 1, overrides: { 'edit/undo': { gamepad: ['x'] } } })).toEqual(
    {},
  );
  expect(reservedKey({ key: 'Tab' }, ['p'])).toBe(true);
  expect(reservedKey({ key: 'p', alt: true }, ['p'])).toBe(true);
  expect(reservedKey({ key: 'p', alt: true, primary: true }, ['p'])).toBe(false);
  expect(reservedKey({ key: 'j' }, ['p'])).toBe(false);
});
