<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useTemplateRef } from 'vue';
import AppIcon from '../../ui/AppIcon.vue';
import { DOC_LANG, LANGUAGES, LANGUAGE_LABELS, type Language } from '../../core/language';
import { useUiPreferencesStore } from '../../ui/preferences';

/**
 * The language switch in the title bar: a globe button that opens a small menu of the
 * languages, each in its own name. The label stays English in every language so that
 * anyone can find it again. It is written here, not in the translations, so it cannot drift.
 */
const LABEL = 'Language';
const preferences = useUiPreferencesStore();
const open = ref(false);
const root = useTemplateRef<HTMLElement>('root');
const button = useTemplateRef<HTMLButtonElement>('button');
function items(): HTMLButtonElement[] {
  return [...(root.value?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [])];
}
async function show(): Promise<void> {
  open.value = true;
  await nextTick();
  const choices = items();
  (choices.find((item) => item.getAttribute('aria-checked') === 'true') ?? choices[0])?.focus();
  window.addEventListener('pointerdown', outside, true);
  window.addEventListener('blur', blur);
}
function hide(restoreFocus = true): void {
  if (!open.value) return;
  open.value = false;
  window.removeEventListener('pointerdown', outside, true);
  window.removeEventListener('blur', blur);
  if (restoreFocus) button.value?.focus();
}
function blur(): void {
  hide(false);
}
function outside(event: PointerEvent): void {
  if (!(event.target instanceof Node) || !root.value?.contains(event.target)) hide(false);
}
function toggle(): void {
  if (open.value) hide();
  else void show();
}
function choose(language: Language): void {
  preferences.setLanguage(language);
  hide();
}
// While the menu is open it owns the keyboard, so editor shortcuts do not run behind it.
function keydown(event: KeyboardEvent): void {
  event.stopPropagation();
  const choices = items();
  const index = choices.findIndex((item) => item === document.activeElement);
  const focus = (next: number) => choices[(next + choices.length) % choices.length]?.focus();
  if (event.key === 'ArrowDown') focus(index + 1);
  else if (event.key === 'ArrowUp') focus(index - 1);
  else if (event.key === 'Home') focus(0);
  else if (event.key === 'End') focus(choices.length - 1);
  else if (event.key === 'Escape') hide();
  else if (event.key === 'Tab') hide(false);
  else return;
  if (event.key !== 'Tab') event.preventDefault();
}
onBeforeUnmount(() => hide(false));
</script>

<template>
  <div
    ref="root"
    class="language-switch"
  >
    <button
      ref="button"
      type="button"
      class="language-button"
      aria-haspopup="menu"
      :aria-expanded="open"
      :aria-label="LABEL"
      :title="LABEL"
      @click="toggle"
    >
      <AppIcon name="globe" />
    </button>
    <div
      v-if="open"
      class="menu-popup language-menu"
      role="menu"
      :aria-label="LABEL"
      @keydown="keydown"
    >
      <button
        v-for="language in LANGUAGES"
        :key="language"
        type="button"
        role="menuitemradio"
        tabindex="-1"
        :lang="DOC_LANG[language]"
        :aria-checked="preferences.resolvedLanguage === language"
        @click="choose(language)"
      >
        <span
          class="menu-check"
          :class="{ on: preferences.resolvedLanguage === language }"
          aria-hidden="true"
        />{{ LANGUAGE_LABELS[language] }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.language-switch {
  position: relative;
  display: flex;
  align-self: stretch;
}
.language-button {
  display: grid;
  place-items: center;
  width: 40px;
  padding: 0;
  border: 0;
  color: var(--el-text-color-primary);
  background: transparent;
}
.language-button:hover,
.language-button[aria-expanded='true'] {
  background: var(--el-fill-color);
}
.language-button:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: -2px;
}
.language-button .app-icon {
  width: 17px;
  height: 17px;
}
.language-menu {
  position: absolute;
  top: calc(100% + 4px);
  right: 4px;
  z-index: 2000;
  min-width: 150px;
  padding: 5px;
  border: 1px solid var(--el-border-color-light);
  border-radius: var(--el-border-radius-base);
  background: var(--el-bg-color-overlay);
  box-shadow: var(--el-box-shadow-light);
}
.language-menu button {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-height: 30px;
  padding: 4px 10px;
  border: 0;
  border-radius: var(--el-border-radius-small);
  color: var(--el-text-color-regular);
  background: transparent;
  font-size: 13px;
  text-align: left;
  white-space: nowrap;
}
.language-menu button:hover,
.language-menu button:focus {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  outline: none;
}
.menu-check {
  flex: 0 0 12px;
  height: 12px;
}
.menu-check.on::before {
  content: '';
  display: block;
  width: 4px;
  height: 8px;
  margin: 0 0 0 4px;
  border: solid currentColor;
  border-width: 0 2px 2px 0;
  rotate: 45deg;
}
</style>
