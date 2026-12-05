import { enableAutoUnmount, mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import ApplicationMenu from '../../src/app/components/ApplicationMenu.vue';
import { useUiPreferencesStore } from '../../src/ui/preferences';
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
    // The access keys show without Alt.
    expect(wrapper.findAll('.menu-trigger u').map((letter) => letter.text())).toEqual([
      'P',
      'E',
      'k',
      'V',
      'T',
      'H',
    ]);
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

  it('shows the access key of a Chinese label in parentheses, before the ellipsis', async () => {
    const { pinia, plugins } = mountPlugins();
    useUiPreferencesStore(pinia).setLanguage('zh');
    const wrapper = mount(ApplicationMenu, { global: { plugins } });
    await nextTick();
    expect(wrapper.find('.menu-trigger').text()).toBe('工程(P)');
    expect(wrapper.find('[data-command="open-audio"] .menu-item-label').text()).toBe(
      '打开音频(A)…',
    );
  });
});
