<script setup lang="ts">
import { computed, shallowRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { commandOnPlatform, type AppCommand } from '../commands/commands';
import { HIDE_TOOLBAR_ITEM, TOOLBAR_MENU } from '../commands/menu';
import {
  SEPARATOR,
  normalizeItems,
  toolbarControl,
  toolbarId,
  toolbarItem,
  useToolbarLayout,
  type ToolbarId,
  type ToolbarItem,
} from '../commands/toolbars';
import { useEditorStore } from '../slicing/editor-store';
import CommandMenu from '../input/CommandMenu.vue';
import ToolbarBand from './ToolbarBand.vue';

/**
 * The toolbar area under the menu bar. It shows the visible toolbars in the order of the
 * stored layout; a toolbar goes to the next row when the row is full. Buttons emit their
 * commands, which the app shell runs.
 */
const props = defineProps<{ desktop?: boolean }>();
const emit = defineEmits<{ command: [id: AppCommand, steps?: number] }>();
const { t } = useI18n();
const editor = useEditorStore();
const toolbars = useToolbarLayout();
/** The open toolbar menu: its position, and the toolbar item under the pointer, if any. */
const menu = shallowRef<{ x: number; y: number; bar?: ToolbarId; item?: ToolbarItem } | null>(null);
/**
 * A right click opens the toolbar menu. On an item, the menu can also take the item off its
 * toolbar. A text field keeps the menu of the browser, which has copy and paste.
 */
function openMenu(event: MouseEvent): void {
  const target = event.target instanceof Element ? event.target : null;
  if (target?.closest('input, textarea')) return;
  event.preventDefault();
  const bar = target?.closest('[data-toolbar]')?.getAttribute('data-toolbar');
  const item = target?.closest('[data-item]')?.getAttribute('data-item');
  menu.value = {
    x: event.clientX,
    y: event.clientY,
    ...(toolbarId(bar) && toolbarItem(item) ? { bar, item } : {}),
  };
}
function hideItem(): void {
  if (menu.value?.bar && menu.value.item) toolbars.hideItem(menu.value.bar, menu.value.item);
}
/** The visible toolbars with the items of this platform; an empty toolbar is not shown. */
const bars = computed(() =>
  toolbars.layout.bars
    .filter((bar) => bar.visible)
    .map((bar) => ({
      ...bar,
      items: normalizeItems(
        bar.items.filter(
          (item) =>
            item === SEPARATOR ||
            toolbarControl(item) ||
            commandOnPlatform(item, props.desktop ? 'desktop' : 'web'),
        ),
      ),
    }))
    .filter((bar) => bar.items.length > 0),
);
</script>

<template>
  <div
    v-if="bars.length"
    class="toolbar-area"
    @contextmenu="openMenu"
  >
    <ToolbarBand
      v-for="bar in bars"
      :key="bar.id"
      :bar="bar"
      :display="toolbars.layout.display"
      @command="(id, steps) => emit('command', id, steps)"
    />
    <!-- A new right click opens a new menu at the new position. -->
    <CommandMenu
      v-if="menu"
      :key="`${menu.x},${menu.y}`"
      :commands="TOOLBAR_MENU"
      :action="menu.item ? HIDE_TOOLBAR_ITEM : undefined"
      :x="menu.x"
      :y="menu.y"
      :state="editor"
      :label="t('toolbar.menu')"
      @run="(id) => emit('command', id)"
      @action="hideItem"
      @close="menu = null"
    />
  </div>
</template>

<style>
/* Toolbar parts are also in the » lists, outside the toolbar area, so these rules are global. */
.toolbar-area {
  display: flex;
  flex-wrap: wrap;
  flex-shrink: 0;
  align-items: center;
  gap: 2px 12px;
  padding: 3px 8px;
  border-bottom: 1px solid var(--el-border-color);
  background: var(--wos-chrome);
}
/* A toolbar is as wide as its items, and at most as wide as the area. */
.toolbar {
  display: flex;
  flex: 0 1 auto;
  align-items: center;
  min-width: 0;
  max-width: 100%;
}
/* The row shows its first line only; the items on the next lines go to the » list. */
.toolbar-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  min-width: 0;
  height: 30px;
  overflow: hidden;
}
.toolbar-row > * {
  flex: none;
  align-self: center;
}
.toolbar-row > .is-outside {
  visibility: hidden;
}
.toolbar-popup-items {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  max-width: 360px;
}
.toolbar-separator {
  width: 1px;
  height: 18px;
  margin: 0 4px;
  background: var(--el-border-color);
}
.toolbar-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 26px;
  height: 26px;
  padding: 0 6px;
  border: 1px solid transparent;
  border-radius: var(--el-border-radius-base);
  color: var(--el-text-color-primary);
  background: transparent;
  font: inherit;
  font-size: 12px;
  white-space: nowrap;
}
.toolbar-button:hover:not(:disabled) {
  background: var(--el-fill-color);
}
.toolbar-button[aria-pressed='true'] {
  border-color: var(--el-color-primary-light-5);
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}
.toolbar-button.is-recording {
  color: var(--el-color-danger);
}
.toolbar-button:disabled {
  color: var(--el-text-color-disabled);
}
.toolbar-button:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: -2px;
}
.toolbar-button .app-icon {
  width: 16px;
  height: 16px;
}
/* The arrow of a button with a list is narrow, and it is attached to its button. */
.toolbar-arrow {
  min-width: 14px;
  padding: 0 1px;
}
.toolbar-arrow .app-icon {
  width: 10px;
  height: 10px;
}
.toolbar-more {
  min-width: 16px;
  padding: 0 3px;
  flex: none;
}
</style>
