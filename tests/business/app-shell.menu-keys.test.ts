import { enableAutoUnmount, mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import ApplicationMenu from '../../src/app/components/ApplicationMenu.vue';
import { mountPlugins } from '../support/app';

enableAutoUnmount(afterEach);

describe('classic menu navigation', () => {
  it('opens with Alt then letters, skips disabled items, restores focus and preserves other Alt combinations', async () => {
    const field = document.createElement('input');
    document.body.append(field);
    onTestFinished(() => field.remove());
    field.focus();
    const wrapper = mount(ApplicationMenu, {
      attachTo: document.body,
      global: { plugins: mountPlugins().plugins },
    });
    const key = async (name: string, options: KeyboardEventInit = {}, type = 'keydown') => {
      const event = new KeyboardEvent(type, {
        key: name,
        bubbles: true,
        cancelable: true,
        ...options,
      });
      (document.activeElement ?? window).dispatchEvent(event);
      await nextTick();
      return event;
    };
    await key('Alt');
    await key('Alt', {}, 'keyup');
    expect(document.activeElement?.textContent).toBe('Project');
    await key('e');
    // Empty history and selection leave only Paste enabled in Edit.
    expect(document.activeElement?.getAttribute('data-command')).toBe('paste-selection');
    await key('Escape');
    await key('Escape');
    expect(document.activeElement).toBe(field);
    await key('v', { altKey: true });
    await key('i');
    expect(wrapper.emitted('command')).toEqual([['zoom-in']]);
    await key('Alt');
    expect((await key('Enter', { altKey: true })).defaultPrevented).toBe(false);
    await key('Alt', {}, 'keyup');
    expect(document.activeElement).toBe(field);
    expect((await key('p', { altKey: true, ctrlKey: true })).defaultPrevented).toBe(false);
    await wrapper.setProps({ disabled: true });
    expect((await key('h', { altKey: true })).defaultPrevented).toBe(false);
  });
});
