import { computed, ref, watch } from 'vue';
import { defineStore } from 'pinia';
import { usePreferredDark } from '@vueuse/core';
import { detectLanguage, isLanguage, type Language } from '../core/language';
import type { ColorMode, WindowCorners } from '../platform/contracts';

/** Interface themes. Classic is a light theme with beveled, square controls. */
export const THEMES = ['dark', 'light', 'classic'] as const;
export type Theme = (typeof THEMES)[number];
export function isTheme(value: unknown): value is Theme {
  return THEMES.some((theme) => theme === value);
}
/** The light or dark mode that native window parts and form controls follow. */
export function colorMode(theme: Theme): ColorMode {
  return theme === 'dark' ? 'dark' : 'light';
}
/** Classic windows have square corners. */
export function windowCorners(theme: Theme): WindowCorners {
  return theme === 'classic' ? 'square' : 'round';
}
export type LanguageChoice = Language | 'auto';
export interface PreferenceOptions {
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  locales?: readonly string[];
  prefersDark?: () => boolean;
}

export const useUiPreferencesStore = defineStore('ui-preferences', () => {
  const systemDark = usePreferredDark();
  const theme = ref<Theme>('dark');
  const language = ref<LanguageChoice>('auto');
  /** The first start: nothing is saved yet, so the app asks for the language. */
  const languageChoiceNeeded = ref(false);
  /** The height of the track list in CSS pixels, set with its splitter; `null` is automatic. */
  const trackListHeight = ref<number | null>(null);
  const locales = ref<readonly string[]>([]);
  const resolvedLanguage = computed(() =>
    language.value === 'auto' ? detectLanguage(locales.value) : language.value,
  );
  let initialized = false;
  let storage: PreferenceOptions['storage'] = null;
  function persist(): void {
    try {
      storage?.setItem('woslicer.theme', theme.value);
      if (language.value === 'auto') storage?.removeItem('woslicer.language');
      else storage?.setItem('woslicer.language', language.value);
      if (trackListHeight.value === null) storage?.removeItem('woslicer.trackListHeight');
      else storage?.setItem('woslicer.trackListHeight', String(trackListHeight.value));
    } catch {
      /* Private browsing may deny persistence; in-memory choices still work. */
    }
  }
  watch(
    [theme, language, trackListHeight],
    () => {
      if (initialized) persist();
    },
    { flush: 'sync' },
  );
  function initialize(options: PreferenceOptions = {}): void {
    if (initialized) return;
    try {
      storage = options.storage === undefined ? globalThis.localStorage : options.storage;
    } catch {
      storage = null;
    }
    locales.value =
      options.locales ?? (typeof navigator === 'undefined' ? [] : navigator.languages);
    let savedTheme: string | null = null;
    let savedLanguage: string | null = null;
    let savedHeight: string | null = null;
    let readable = false;
    try {
      savedTheme = storage?.getItem('woslicer.theme') ?? null;
      savedLanguage = storage?.getItem('woslicer.language') ?? null;
      savedHeight = storage?.getItem('woslicer.trackListHeight') ?? null;
      readable = !!storage;
    } catch {
      /* unavailable */
    }
    const dark = options.prefersDark ?? (() => systemDark.value);
    theme.value = isTheme(savedTheme) ? savedTheme : dark() ? 'dark' : 'light';
    language.value = isLanguage(savedLanguage) ? savedLanguage : 'auto';
    setTrackListHeight(Number(savedHeight));
    // Without storage the answer could not be kept, so the app does not ask.
    languageChoiceNeeded.value = readable && savedTheme === null && savedLanguage === null;
    initialized = true;
    persist();
  }
  function setTheme(value: unknown): void {
    if (isTheme(value)) theme.value = value;
  }
  function setLanguage(value: unknown): void {
    if (value === 'auto' || isLanguage(value)) language.value = value;
  }
  /** The answer of the first start: the chosen language, kept like any other choice. */
  function confirmLanguage(value: Language): void {
    setLanguage(value);
    languageChoiceNeeded.value = false;
  }
  /** A stored or chosen height; anything but a positive number means automatic. */
  function setTrackListHeight(value: number): void {
    trackListHeight.value = Number.isFinite(value) && value > 0 ? Math.round(value) : null;
  }
  return {
    theme,
    language,
    languageChoiceNeeded,
    trackListHeight,
    resolvedLanguage,
    initialize,
    setTheme,
    setLanguage,
    confirmLanguage,
    setTrackListHeight,
  };
});
