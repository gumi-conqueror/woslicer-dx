import { mount } from '@vue/test-utils';
import { createPinia, disposePinia } from 'pinia';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import AppIcon from '../../src/ui/AppIcon.vue';
import DeviceIcon from '../../src/input/DeviceIcon.vue';
import GamepadIcon from '../../src/input/GamepadIcon.vue';
import KeyCaps from '../../src/input/KeyCaps.vue';
import MouseIcon from '../../src/ui/MouseIcon.vue';
import YuanconIcon from '../../src/input/YuanconIcon.vue';
import { useUiPreferencesStore } from '../../src/ui/preferences';
import { setupI18n } from '../../src/i18n/setup';
import { createBrowserPlatform } from '../../src/platform/browser';
afterEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove('dark');
});

function preferences() {
  return useUiPreferencesStore(createPinia());
}

/** The width and height that the inline style of an element sets. */
function styleSize({ element }: { element: HTMLElement }) {
  return { width: element.style.width, height: element.style.height };
}

describe('UI preferences', () => {
  it('resolves a legacy system theme once and persists a concrete choice', () => {
    localStorage.setItem('woslicer.theme', 'system');
    let dark = true;
    const store = preferences();
    store.initialize({ storage: localStorage, locales: ['ja-JP'], prefersDark: () => dark });
    expect(store.theme).toBe('dark');
    expect(localStorage.getItem('woslicer.theme')).toBe('dark');
    dark = false;
    store.initialize({ storage: localStorage, prefersDark: () => dark });
    expect(store.theme).toBe('dark');
    expect(store.language).toBe('auto');
    expect(store.resolvedLanguage).toBe('ja');
    store.$dispose();
  });

  it('keeps explicit language and theme choices across a fresh store', () => {
    const store = preferences();
    store.initialize({ storage: localStorage, locales: ['zh-TW'], prefersDark: () => false });
    store.setTheme('dark');
    store.setLanguage('ko');
    store.setTheme('system');
    store.setLanguage('unsupported');
    const reopened = preferences();
    reopened.initialize({ storage: localStorage, locales: ['en-US'] });
    expect(reopened.theme).toBe('dark');
    expect(reopened.resolvedLanguage).toBe('ko');
    reopened.language = 'auto';
    expect(reopened.resolvedLanguage).toBe('en');
    expect(localStorage.getItem('woslicer.language')).toBeNull();
    store.$dispose();
    reopened.$dispose();
  });

  it('asks for the language only on a first start, with the detected language as the answer', () => {
    const store = preferences();
    store.initialize({ storage: localStorage, locales: ['ja-JP'], prefersDark: () => false });
    expect(store.languageChoiceNeeded).toBe(true);
    expect(store.resolvedLanguage).toBe('ja');
    store.confirmLanguage('ko');
    expect(store.languageChoiceNeeded).toBe(false);
    expect(localStorage.getItem('woslicer.language')).toBe('ko');
    // Saved preferences mean a later start: no question, even without a saved language.
    localStorage.removeItem('woslicer.language');
    const later = preferences();
    later.initialize({ storage: localStorage, locales: ['ja-JP'] });
    expect(later.languageChoiceNeeded).toBe(false);
    // Without storage the answer could not be kept, so there is no question.
    const unsaved = preferences();
    unsaved.initialize({ storage: null, locales: ['ja-JP'] });
    expect(unsaved.languageChoiceNeeded).toBe(false);
    store.$dispose();
    later.$dispose();
    unsaved.$dispose();
  });

  it('keeps the track list height that the splitter sets', () => {
    const store = preferences();
    store.initialize({ storage: localStorage, locales: ['en'] });
    expect(store.trackListHeight).toBeNull();
    store.setTrackListHeight(150.4);
    const reopened = preferences();
    reopened.initialize({ storage: localStorage, locales: ['en'] });
    expect(reopened.trackListHeight).toBe(150);
    reopened.setTrackListHeight(Number.NaN);
    expect(localStorage.getItem('woslicer.trackListHeight')).toBeNull();
    store.$dispose();
    reopened.$dispose();
  });

  it('keeps the open side panels for a new start', () => {
    const store = preferences();
    store.initialize({ storage: localStorage, locales: ['en'] });
    // The first start opens no panel.
    expect(store.openPanels).toEqual([]);
    store.setOpenPanels(['processing', 'source']);
    const reopened = preferences();
    reopened.initialize({ storage: localStorage, locales: ['en'] });
    expect(reopened.openPanels).toEqual(['processing', 'source']);
    reopened.setOpenPanels([]);
    const closed = preferences();
    closed.initialize({ storage: localStorage, locales: ['en'] });
    expect(closed.openPanels).toEqual([]);
    // Panels that this version does not have, and repeated panels, are dropped.
    localStorage.setItem('woslicer.panels', '["cuts","spectrum","cuts","output"]');
    const later = preferences();
    later.initialize({ storage: localStorage, locales: ['en'] });
    expect(later.openPanels).toEqual(['cuts', 'output']);
    localStorage.setItem('woslicer.panels', '{"cuts":true}');
    const damaged = preferences();
    damaged.initialize({ storage: localStorage, locales: ['en'] });
    expect(damaged.openPanels).toEqual([]);
    for (const item of [store, reopened, closed, later, damaged]) item.$dispose();
  });

  it('works with unavailable storage and unsupported preferred locales', () => {
    const storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = {
      getItem() {
        throw new Error('unavailable');
      },
      setItem() {
        throw new Error('unavailable');
      },
      removeItem() {
        throw new Error('unavailable');
      },
    };
    const store = preferences();
    expect(() =>
      store.initialize({ storage, locales: ['fr-FR', 'ko-KR'], prefersDark: () => false }),
    ).not.toThrow();
    expect(store.resolvedLanguage).toBe('ko');
    store.language = 'en';
    expect(store.resolvedLanguage).toBe('en');
    store.$dispose();
  });

  it('applies the classic theme as a light theme with its own class and keeps it', () => {
    const instance = createPinia();
    const setup = setupI18n(instance, { storage: localStorage, locales: ['en'] });
    const setTheme = vi.fn(() => Promise.resolve());
    const stopAppearance = setup.syncAppearance({ setTheme, setAppIcon: () => Promise.resolve() });
    useUiPreferencesStore(instance).setTheme('classic');
    const root = document.documentElement;
    expect(root.classList.contains('classic')).toBe(true);
    expect(root.classList.contains('dark')).toBe(false);
    expect(root.style.colorScheme).toBe('light');
    expect(setTheme).toHaveBeenLastCalledWith('light', 'square');
    const reopened = preferences();
    reopened.initialize({ storage: localStorage, prefersDark: () => true });
    expect(reopened.theme).toBe('classic');
    stopAppearance();
    setup.stop();
    disposePinia(instance);
    reopened.$dispose();
    root.classList.remove('classic');
  });

  it('shows the retro icon with the classic theme until the user chooses an icon', () => {
    const instance = createPinia();
    const setup = setupI18n(instance, {
      storage: localStorage,
      locales: ['en'],
      prefersDark: () => true,
    });
    const stopAppearance = setup.syncAppearance(createBrowserPlatform());
    const store = useUiPreferencesStore(instance);
    const tabIcons = () =>
      Array.from(document.head.querySelectorAll('link[rel="icon"]'), (link) =>
        link.getAttribute('href'),
      );
    const standard = tabIcons();
    expect(standard).toHaveLength(2);
    expect(standard.some((href) => href?.includes('/retro/'))).toBe(false);
    store.setTheme('classic');
    expect(tabIcons()).toEqual([
      expect.stringContaining('/retro/icon-16.png'),
      expect.stringContaining('/retro/icon-24.png'),
      expect.stringContaining('/retro/icon-32.png'),
    ]);
    const retro = tabIcons();
    store.setAppIcon('standard');
    expect(tabIcons()).toEqual(standard);
    store.setTheme('light');
    store.setAppIcon('retro');
    store.setAppIcon('modern');
    expect(tabIcons()).toEqual(retro);
    const reopened = preferences();
    reopened.initialize({ storage: localStorage });
    expect(reopened.appIcon).toBe('retro');
    store.setAppIcon('auto');
    expect(tabIcons()).toEqual(standard);
    expect(localStorage.getItem('woslicer.appIcon')).toBeNull();
    stopAppearance();
    setup.stop();
    disposePinia(instance);
    reopened.$dispose();
  });

  it('draws the interface icons that have retro frames with the frames of the retro icon', async () => {
    const instance = createPinia();
    const store = useUiPreferencesStore(instance);
    const icon = (name: 'play' | 'chevron') =>
      mount(AppIcon, { props: { name }, global: { plugins: [instance] } });
    const play = icon('play');
    const chevron = icon('chevron');
    const frames = () => [
      play.find('img').attributes('src'),
      ...play.findAll('source').map((source) => source.attributes('srcset')),
    ];
    expect(play.find('svg').exists()).toBe(true);
    store.setTheme('classic');
    await nextTick();
    expect(play.find('svg').exists()).toBe(false);
    expect(frames()).toEqual([
      expect.stringContaining('/retro-icons/play-16.png'),
      expect.stringContaining('/retro-icons/play-32.png'),
      expect.stringContaining('/retro-icons/play-24.png'),
    ]);
    // An icon without retro frames keeps its line drawing.
    expect(chevron.find('svg').exists()).toBe(true);
    store.setAppIcon('standard');
    await nextTick();
    expect(play.find('svg').exists()).toBe(true);
    play.unmount();
    chevron.unmount();
    disposePinia(instance);
  });

  it('draws the input devices that have retro pictures with the frames of their pictures', async () => {
    const instance = createPinia();
    const store = useUiPreferencesStore(instance);
    const device = (name: 'keyboard' | 'yuancon') =>
      mount(DeviceIcon, { props: { device: name }, global: { plugins: [instance] } });
    const yuancon = device('yuancon');
    const keyboard = device('keyboard');
    expect(yuancon.find('.yuancon-icon').exists()).toBe(true);
    store.setTheme('classic');
    await nextTick();
    // The YuanCon picture is 32 x 16 CSS pixels.
    expect(styleSize(yuancon.get('picture'))).toEqual({ width: '32px', height: '16px' });
    expect([
      yuancon.get('img').attributes('src'),
      ...yuancon.findAll('source').map((source) => source.attributes('srcset')),
    ]).toEqual([
      expect.stringContaining('/retro-devices/yuancon-32x16.png'),
      expect.stringContaining('/retro-devices/yuancon-64x32.png'),
      expect.stringContaining('/retro-devices/yuancon-48x24.png'),
    ]);
    // The keyboard picture shows the keyboard with its mouse in 32 x 16 CSS pixels.
    expect(styleSize(keyboard.get('picture'))).toEqual({ width: '32px', height: '16px' });
    expect(keyboard.get('img').attributes('src')).toContain('/retro-devices/keyboard-32x16.png');
    yuancon.unmount();
    keyboard.unmount();
    disposePinia(instance);
  });

  it('draws the controller icons with their retro frames while the retro icons are on', async () => {
    const instance = createPinia();
    const store = useUiPreferencesStore(instance);
    const icon = mount(GamepadIcon, {
      props: { control: 'ls-up-hard' },
      global: { plugins: [instance] },
    });
    expect(icon.find('svg').exists()).toBe(true);
    store.setTheme('classic');
    await nextTick();
    expect(icon.find('svg').exists()).toBe(false);
    // The retro icon keeps the name of the control. It is 24 CSS pixels.
    expect(icon.attributes()).toMatchObject({ role: 'img', 'aria-label': 'LS ⇈' });
    expect(styleSize(icon.get('picture'))).toEqual({ width: '24px', height: '24px' });
    expect([
      icon.get('img').attributes('src'),
      ...icon.findAll('source').map((source) => source.attributes('srcset')),
    ]).toEqual([
      expect.stringContaining('/retro-controls/ls-up-hard-24.png'),
      expect.stringContaining('/retro-controls/ls-up-hard-48.png'),
      expect.stringContaining('/retro-controls/ls-up-hard-36.png'),
    ]);
    store.setAppIcon('standard');
    await nextTick();
    expect(icon.find('svg').exists()).toBe(true);
    icon.unmount();
    disposePinia(instance);
  });

  it('draws the mouse gestures with their retro frames while the retro icons are on', async () => {
    const instance = createPinia();
    const setup = setupI18n(instance, { storage: null, locales: ['en'] });
    const store = useUiPreferencesStore(instance);
    const mouse = mount(MouseIcon, {
      props: { button: 'left', action: 'double' },
      global: { plugins: [instance, setup.i18n] },
    });
    expect(mouse.find('svg').exists()).toBe(true);
    store.setTheme('classic');
    await nextTick();
    expect(mouse.find('svg').exists()).toBe(false);
    // The retro icon keeps the name of the gesture. It is 32 x 24 CSS pixels.
    expect(mouse.attributes()).toMatchObject({
      role: 'img',
      'aria-label': 'Left button double-click',
    });
    expect(styleSize(mouse.get('picture'))).toEqual({ width: '32px', height: '24px' });
    expect([
      mouse.get('img').attributes('src'),
      ...mouse.findAll('source').map((source) => source.attributes('srcset')),
    ]).toEqual([
      expect.stringContaining('/retro-mouse/left-double-32x24.png'),
      expect.stringContaining('/retro-mouse/left-double-64x48.png'),
      expect.stringContaining('/retro-mouse/left-double-48x36.png'),
    ]);
    store.setAppIcon('standard');
    await nextTick();
    expect(mouse.find('svg').exists()).toBe(true);
    mouse.unmount();
    setup.stop();
    disposePinia(instance);
  });

  it('draws the mouse wheel with its one retro icon while the retro icons are on', () => {
    const instance = createPinia();
    const setup = setupI18n(instance, { storage: null, locales: ['en'] });
    useUiPreferencesStore(instance).setTheme('classic');
    const wheel = mount(MouseIcon, {
      props: { button: 'wheel' },
      global: { plugins: [instance, setup.i18n] },
    });
    // The wheel has one icon for all its gestures, so its name has no action.
    expect(wheel.get('img').attributes('src')).toContain('/retro-mouse/wheel-32x24.png');
    wheel.unmount();
    setup.stop();
    disposePinia(instance);
  });

  it('draws the key caps in the retro style with their labels while the retro icons are on', async () => {
    const instance = createPinia();
    const store = useUiPreferencesStore(instance);
    const keys = mount(KeyCaps, {
      props: { keys: ['Ctrl', 'Z'] },
      global: { plugins: [instance] },
    });
    expect(keys.classes()).not.toContain('retro');
    store.setTheme('classic');
    await nextTick();
    // The keys keep their labels on the beige key caps.
    expect(keys.classes()).toContain('retro');
    expect(keys.findAll('kbd').map((key) => key.text())).toEqual(['Ctrl', 'Z']);
    store.setAppIcon('standard');
    await nextTick();
    expect(keys.classes()).not.toContain('retro');
    keys.unmount();
    disposePinia(instance);
  });

  it('draws the YuanCon with its retro turntable icons and picture layers', async () => {
    const instance = createPinia();
    const store = useUiPreferencesStore(instance);
    const turn = mount(YuanconIcon, {
      props: { control: 'positive' },
      global: { plugins: [instance] },
    });
    const live = mount(YuanconIcon, {
      props: { numbered: true, keys: 0b101, direction: -1 },
      global: { plugins: [instance] },
    });
    expect(turn.find('svg').exists()).toBe(true);
    store.setTheme('classic');
    await nextTick();
    // A turntable direction is a turntable icon of 24 CSS pixels.
    expect(turn.attributes('aria-hidden')).toBe('true');
    expect(styleSize(turn.get('picture'))).toEqual({ width: '24px', height: '24px' });
    expect(turn.get('img').attributes('src')).toContain('/retro-yuancon/positive-24.png');
    // The live picture stacks the controller, the held keys 1 and 3, and the reverse arrow.
    expect(live.findAll('img').map((image) => image.attributes('src'))).toEqual([
      expect.stringContaining('/retro-yuancon/yuancon-136x64.png'),
      expect.stringContaining('/retro-yuancon/yuancon-key0-136x64.png'),
      expect.stringContaining('/retro-yuancon/yuancon-key2-136x64.png'),
      expect.stringContaining('/retro-yuancon/yuancon-negative-136x64.png'),
    ]);
    await live.setProps({ keys: 0, direction: 0 });
    expect(live.findAll('img')).toHaveLength(1);
    store.setAppIcon('standard');
    await nextTick();
    expect(turn.find('svg').exists()).toBe(true);
    expect(live.find('svg').exists()).toBe(true);
    turn.unmount();
    live.unmount();
    disposePinia(instance);
  });

  it('reports native theme failures and does not resend theme on language changes', async () => {
    const instance = createPinia();
    const setup = setupI18n(instance, { storage: null, locales: ['en'] });
    const failure = new Error('host unavailable');
    const setTheme = vi.fn(() => Promise.reject(failure));
    const onError = vi.fn();
    setup.syncAppearance({ setTheme, setAppIcon: () => Promise.resolve() }, onError);
    useUiPreferencesStore(instance).language = 'ko';
    await Promise.resolve();
    expect(setTheme).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(failure);
    setup.stop();
    disposePinia(instance);
  });

  it('synchronizes composition translations, Element locale, and document appearance', () => {
    const instance = createPinia();
    const setup = setupI18n(instance, {
      storage: null,
      locales: ['ja-JP'],
      prefersDark: () => true,
    });
    const stopAppearance = setup.syncAppearance();
    const store = useUiPreferencesStore(instance);
    expect(setup.i18n.global.t('chrome.bmhNewDivision')).toBe('新規分割');
    expect(setup.elementLocale.value.name).toBe('ja');
    expect(document.documentElement.lang).toBe('ja');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    store.language = 'zh';
    store.theme = 'light';
    expect(setup.i18n.global.t('chrome.offsetDisplay', { ms: 30 })).toContain('30');
    expect(setup.elementLocale.value.name).toBe('zh-cn');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    stopAppearance();
    setup.stop();
    disposePinia(instance);
  });
});
