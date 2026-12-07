import { afterEach, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import ElementPlus from 'element-plus';
import { createI18n } from 'vue-i18n';
import { defineComponent, h } from 'vue';
import en from '../../src/i18n/en.json';
import ja from '../../src/i18n/ja.json';
import OutputPanel from '../../src/export/OutputPanel.vue';
import ProcessingPanel from '../../src/slicing/ProcessingPanel.vue';
import TitleTip from '../../src/ui/TitleTip.vue';
import { createTestApp } from '../support/app';

enableAutoUnmount(afterEach);
afterEach(() => {
  vi.useRealTimers();
});

/** The Output and Slice processing panels with the tooltip layer of the app, in English. */
function setup() {
  vi.useFakeTimers();
  const f = createTestApp();
  const i18n = createI18n({ legacy: false, locale: 'en', messages: { en, ja } });
  const wrapper = mount(
    defineComponent({ render: () => [h(OutputPanel), h(ProcessingPanel), h(TitleTip)] }),
    {
      attachTo: document.body,
      global: { plugins: [f.pinia, ElementPlus, i18n], provide: f.provide },
    },
  );
  const tip = () => {
    const element = document.querySelector<HTMLElement>('.title-tip');
    if (!element) throw new Error('Missing tooltip layer');
    return element;
  };
  return { wrapper, i18n, t: i18n.global.t, tip };
}
/** The mouse pointer goes onto `target`. */
function pointTo(target: Element) {
  target.dispatchEvent(
    new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse', clientX: 40 }),
  );
}

it('shows the title of a control in the tooltip of the app while the pointer rests on it', async () => {
  const { wrapper, t, tip } = setup();
  const save = wrapper.findAll('button').find((button) => button.text() === t('chrome.saveWos'));
  if (!save) throw new Error('Missing export button');
  const title = save.attributes('title') ?? '';
  expect(title).toContain(t('tips.saveWos'));

  pointTo(save.get('span').element);
  // The browser shows no tooltip of its own: the control has an empty title while the pointer is
  // on it.
  expect(save.attributes('title')).toBe('');
  await vi.advanceTimersByTimeAsync(499);
  expect(tip().style.display).toBe('none');
  await vi.advanceTimersByTimeAsync(1);
  expect(tip().style.display).toBe('');
  expect(tip().textContent.trim()).toBe(title);

  // A click hides the tooltip. It does not come back while the pointer stays on the control.
  save.element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  await flushPromises();
  expect(tip().style.display).toBe('none');
  await vi.advanceTimersByTimeAsync(1000);
  expect(tip().style.display).toBe('none');
  expect(save.attributes('title')).toBe('');

  // The control gets its title back when the pointer leaves it.
  pointTo(wrapper.get('.output-actions').element);
  await flushPromises();
  expect(save.attributes('title')).toBe(title);
  expect(tip().style.display).toBe('none');
});

it('shows the nearest title and the new text of a title that changes', async () => {
  const { wrapper, i18n, t, tip } = setup();
  const gateTip = t('tips.gate');
  const gate = wrapper.get('[data-processor="gate"]');
  const checkbox = gate.get('.el-checkbox');
  expect(gate.attributes('title')).toBe(gateTip);

  pointTo(gate.get('.el-form-item__label').element);
  await vi.advanceTimersByTimeAsync(500);
  expect(tip().textContent.trim()).toBe(gateTip);
  // The number box in the group has the tooltip of the group. The browser gets only the empty
  // title, so it shows no tooltip of its own for the box, such as the message of an invalid
  // number.
  pointTo(gate.get('.el-input-number input').element);
  expect(gate.attributes('title')).toBe('');
  expect(tip().textContent.trim()).toBe(gateTip);

  // The check box in the title of the group has its own title. The group gets its title back, and
  // the check box keeps the tooltip while the pointer moves over its parts.
  pointTo(checkbox.element);
  expect(gate.attributes('title')).toBe(gateTip);
  pointTo(checkbox.get('.el-checkbox__label').element);
  await vi.advanceTimersByTimeAsync(500);
  const english = t('tips.gateEnabled');
  expect(tip().textContent.trim()).toBe(english);

  // A new language changes the title while the pointer is on the check box.
  i18n.global.locale.value = 'ja';
  await flushPromises();
  const japanese = t('tips.gateEnabled');
  expect(japanese).not.toBe(english);
  expect(tip().textContent.trim()).toBe(japanese);
  expect(checkbox.attributes('title')).toBe('');
  pointTo(wrapper.get('.output-actions').element);
  await flushPromises();
  expect(checkbox.attributes('title')).toBe(japanese);
  expect(gate.attributes('title')).toBe(t('tips.gate'));
});
