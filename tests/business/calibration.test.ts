import { enableAutoUnmount, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, expect, it, onTestFinished } from 'vitest';
import { nextTick } from 'vue';
import CalibrationBar from '../../src/calibration/CalibrationBar.vue';
import { setupI18n } from '../../src/i18n/setup';
import { keyOwnedByControl } from '../../src/ui/focus';
import { audioFile, createTestApp } from '../support/app';

enableAutoUnmount(afterEach);
afterEach(() => localStorage.clear());

function button(wrapper: VueWrapper, text: string) {
  const found = wrapper.findAll('button').find((item) => item.text() === text);
  if (!found) throw new Error(`Missing button ${text}`);
  return found;
}

it('keeps the tap offset on this device when the project closes and the app starts again', async () => {
  const first = createTestApp();
  await first.workspace.loadAudio(audioFile('offset.wav'));
  first.calibration.offsetMs = 32;
  await first.workspace.reset();
  expect(first.calibration.offsetMs).toBe(32);
  await nextTick();
  // A new app start reads the stored offset.
  expect(createTestApp().calibration.offsetMs).toBe(32);
});

it('taps on the pad, shows the taps and applies their median from the calibration bar', async () => {
  const app = createTestApp();
  const localization = setupI18n(app.pinia, { storage: null, locales: ['en'] });
  onTestFinished(() => localization.stop());
  await app.workspace.loadAudio(audioFile('bar.wav'));
  await app.run('calibrate');
  const wrapper = mount(CalibrationBar, { global: { plugins: [app.pinia, localization.i18n] } });
  // A press with the main button is a tap, at the time of the press.
  await wrapper.get('.calibration-pad').trigger('pointerdown', { button: 0 });
  await wrapper.get('.calibration-pad').trigger('pointerdown', { button: 2 });
  expect(wrapper.emitted('command')).toEqual([['place-marker', expect.any(Number)]]);
  expect(wrapper.text()).toContain('Taps 0');
  expect(button(wrapper, 'Apply').attributes('disabled')).toBeDefined();
  for (const deviation of [25, 5, 75]) app.calibration.record(deviation);
  await nextTick();
  // The mean of 5, 25 and 75 is 35 ms; the spread is the square root of
  // (100 + 900 + 1600) / 3 = 29.4 ms.
  expect(wrapper.text()).toContain('Taps 3 · median 25.0 ms · mean 35.0 ms · ±29.4 ms');
  await button(wrapper, 'Play the audio too').trigger('click');
  expect(app.calibration.withAudio).toBe(true);
  expect(button(wrapper, 'Play the audio too').attributes('aria-pressed')).toBe('true');
  await button(wrapper, 'Apply').trigger('click');
  expect(app.calibration.offsetMs).toBe(25);
  expect(app.calibration.active).toBe(false);
  expect(app.editor.status.segments[0]?.key).toBe('tapOffsetApplied');
});

it('clears the taps with Start over and ends calibration with Close', async () => {
  const app = createTestApp();
  const localization = setupI18n(app.pinia, { storage: null, locales: ['en'] });
  onTestFinished(() => localization.stop());
  await app.workspace.loadAudio(audioFile('close.wav'));
  await app.run('calibrate');
  app.calibration.offsetMs = 12;
  const wrapper = mount(CalibrationBar, { global: { plugins: [app.pinia, localization.i18n] } });
  app.calibration.record(40);
  await nextTick();
  await button(wrapper, 'Start over').trigger('click');
  expect(app.calibration.deviations).toEqual([]);
  expect(app.calibration.active).toBe(true);
  await button(wrapper, 'Close').trigger('click');
  expect(app.calibration.active).toBe(false);
  expect(app.calibration.offsetMs).toBe(12);
});

it('takes the focus from the menu that started calibration, so that Enter taps', async () => {
  const app = createTestApp();
  const localization = setupI18n(app.pinia, { storage: null, locales: ['en'] });
  onTestFinished(() => localization.stop());
  await app.workspace.loadAudio(audioFile('focus.wav'));
  // A menu gives the focus back to its button before its command runs.
  const menu = document.createElement('button');
  document.body.append(menu);
  onTestFinished(() => menu.remove());
  menu.focus();
  await app.run('calibrate');
  const wrapper = mount(CalibrationBar, {
    attachTo: document.body,
    global: { plugins: [app.pinia, localization.i18n] },
  });
  expect(document.activeElement).toBe(wrapper.element);
  expect(keyOwnedByControl(document.activeElement, 'Enter')).toBe(false);
  // After a mouse click on the pad or on a button of the bar, the focus goes back to the bar.
  for (const target of [
    wrapper.get<HTMLButtonElement>('.calibration-pad'),
    button(wrapper, 'Play the audio too'),
  ]) {
    target.element.focus();
    await target.trigger('click', { detail: 1 });
    expect(document.activeElement).toBe(wrapper.element);
  }
});
