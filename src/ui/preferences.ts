import { computed, ref, watch } from 'vue';
import { defineStore } from 'pinia';
import { usePreferredDark } from '@vueuse/core';
import { detectLanguage, isLanguage, type Language } from '../core/language';
import { APP_ICONS, type AppIcon, type ColorMode, type WindowCorners } from '../platform/contracts';
import { DEFAULT_OPEN_PANELS, openPanelList, type PanelId } from './panels';
import { preferenceStorage, type PreferenceStore } from './preference-storage';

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
/** The icon of a theme: the classic theme has the retro icon. */
function themeAppIcon(theme: Theme): AppIcon {
  return theme === 'classic' ? 'retro' : 'standard';
}
/** An app icon, or `auto` for the icon of the theme. */
type AppIconChoice = AppIcon | 'auto';
function isAppIconChoice(value: unknown): value is AppIconChoice {
  return value === 'auto' || APP_ICONS.some((icon) => icon === value);
}
export type LanguageChoice = Language | 'auto';
export interface PreferenceOptions {
  storage?: PreferenceStore | null;
  locales?: readonly string[];
  prefersDark?: () => boolean;
}

/** The key of each preference in the preference storage. */
const STORAGE_KEYS = {
  theme: 'woslicer.theme',
  appIcon: 'woslicer.appIcon',
  language: 'woslicer.language',
  trackListHeight: 'woslicer.trackListHeight',
  panels: 'woslicer.panels',
} as const;

export const useUiPreferencesStore = defineStore('ui-preferences', () => {
  const systemDark = usePreferredDark();
  const theme = ref<Theme>('dark');
  const appIcon = ref<AppIconChoice>('auto');
  const language = ref<LanguageChoice>('auto');
  /** The first start: nothing is saved yet, so the app asks for the language. */
  const languageChoiceNeeded = ref(false);
  /** The height of the track list in CSS pixels, set with its splitter; `null` is automatic. */
  const trackListHeight = ref<number | null>(null);
  /** The open side panels, oldest first. */
  const openPanels = ref<readonly PanelId[]>(DEFAULT_OPEN_PANELS);
  const locales = ref<readonly string[]>([]);
  const resolvedLanguage = computed(() =>
    language.value === 'auto' ? detectLanguage(locales.value) : language.value,
  );
  const resolvedAppIcon = computed(() =>
    appIcon.value === 'auto' ? themeAppIcon(theme.value) : appIcon.value,
  );
  let initialized = false;
  let storage = preferenceStorage(null);
  function persist(): void {
    const height = trackListHeight.value;
    storage.write(STORAGE_KEYS.theme, theme.value);
    storage.write(STORAGE_KEYS.appIcon, appIcon.value === 'auto' ? null : appIcon.value);
    storage.write(STORAGE_KEYS.language, language.value === 'auto' ? null : language.value);
    storage.write(STORAGE_KEYS.trackListHeight, height === null ? null : String(height));
    storage.write(STORAGE_KEYS.panels, JSON.stringify(openPanels.value));
  }
  watch(
    [theme, appIcon, language, trackListHeight, openPanels],
    () => {
      if (initialized) persist();
    },
    { flush: 'sync' },
  );
  function initialize(options: PreferenceOptions = {}): void {
    if (initialized) return;
    storage = preferenceStorage(options.storage);
    locales.value =
      options.locales ?? (typeof navigator === 'undefined' ? [] : navigator.languages);
    const savedTheme = storage.read(STORAGE_KEYS.theme);
    const savedAppIcon = storage.read(STORAGE_KEYS.appIcon);
    const savedLanguage = storage.read(STORAGE_KEYS.language);
    const savedHeight = storage.read(STORAGE_KEYS.trackListHeight);
    const dark = options.prefersDark ?? (() => systemDark.value);
    theme.value = isTheme(savedTheme) ? savedTheme : dark() ? 'dark' : 'light';
    appIcon.value = isAppIconChoice(savedAppIcon) ? savedAppIcon : 'auto';
    language.value = isLanguage(savedLanguage) ? savedLanguage : 'auto';
    setTrackListHeight(Number(savedHeight));
    openPanels.value = openPanelList(storage.readJson(STORAGE_KEYS.panels)) ?? DEFAULT_OPEN_PANELS;
    // Without storage the answer could not be kept, so the app does not ask.
    languageChoiceNeeded.value =
      storage.available() && savedTheme === null && savedLanguage === null;
    initialized = true;
    persist();
  }
  function setTheme(value: unknown): void {
    if (isTheme(value)) theme.value = value;
  }
  function setAppIcon(value: unknown): void {
    if (isAppIconChoice(value)) appIcon.value = value;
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
  function setOpenPanels(value: readonly PanelId[]): void {
    openPanels.value = value;
  }
  return {
    theme,
    appIcon,
    language,
    languageChoiceNeeded,
    trackListHeight,
    openPanels,
    resolvedLanguage,
    resolvedAppIcon,
    initialize,
    setTheme,
    setAppIcon,
    setLanguage,
    confirmLanguage,
    setTrackListHeight,
    setOpenPanels,
  };
});
