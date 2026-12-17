<script setup lang="ts">
import { computed, nextTick, shallowRef, useTemplateRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { commandOnPlatform, commandPlatform, type AppCommand } from '../commands/commands';
import { HIDE_TOOLBAR_ITEM, TOOLBAR_MENU } from '../commands/menu';
import {
  SEPARATOR,
  dropPlace,
  normalizeItems,
  toolbarControl,
  toolbarId,
  toolbarItem,
  useToolbarLayout,
  type ToolbarId,
  type ToolbarItem,
} from '../commands/toolbars';
import { useEditorStore } from '../slicing/editor-store';
import { getPlatform } from '../platform';
import CommandMenu from '../input/CommandMenu.vue';
import ToolbarBand from './ToolbarBand.vue';

/**
 * The toolbar area under the menu bar. It shows the visible toolbars in the order of the
 * stored layout; a toolbar goes to the next row when the row is full. Buttons emit their
 * commands, which the app shell runs. While the toolbars are not locked, the grip of a
 * toolbar moves it.
 */
/** `arg`: the number of history steps for undo and redo, or the time of a press. */
const emit = defineEmits<{ command: [id: AppCommand, arg?: number] }>();
const { t } = useI18n();
const editor = useEditorStore();
const toolbars = useToolbarLayout();
const platform = commandPlatform(getPlatform().kind);
const area = useTemplateRef<HTMLElement>('area');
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
          (item) => item === SEPARATOR || toolbarControl(item) || commandOnPlatform(item, platform),
        ),
      ),
    }))
    .filter((bar) => bar.items.length > 0),
);

/** The toolbar of the grip that an event comes from. */
function gripBar(event: Event): ToolbarId | undefined {
  const id =
    event.target instanceof Element
      ? event.target
          .closest('.toolbar-grip')
          ?.closest('[data-toolbar]')
          ?.getAttribute('data-toolbar')
      : undefined;
  return toolbarId(id) ? id : undefined;
}
/** Moves a toolbar to a position among the other visible toolbars. */
function place(id: ToolbarId, position: number): void {
  const others = bars.value.map((bar) => bar.id).filter((other) => other !== id);
  toolbars.placeBar(id, others[position] ?? null);
}
/** The arrow keys on a grip move its toolbar before the previous or after the next toolbar. */
function gripKey(event: KeyboardEvent): void {
  const id = gripBar(event);
  const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
  if (!id || !step || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  const position = bars.value.findIndex((bar) => bar.id === id) + step;
  if (position < 0 || position >= bars.value.length) return;
  place(id, position);
  // The moved grip keeps the focus.
  void nextTick(() =>
    area.value?.querySelector<HTMLElement>(`[data-toolbar="${id}"] .toolbar-grip`)?.focus(),
  );
}
/**
 * Dragging a grip moves its toolbar. A line shows where it lands: before or after the
 * toolbar nearest to the pointer. Escape, or a lost pointer, leaves the order as it was.
 */
let drag: { id: ToolbarId; pointer: number } | null = null;
const dragging = shallowRef<ToolbarId | null>(null);
/** The toolbar beside which the dragged toolbar would land, and the side. */
const drop = shallowRef<{ id: ToolbarId; after: boolean } | null>(null);
/** Where the pointer would drop the dragged toolbar, as a position among the others. */
function dropAt(event: PointerEvent): { id: ToolbarId; after: boolean; position: number } | null {
  const bands = Array.from(area.value?.querySelectorAll<HTMLElement>(':scope > .toolbar') ?? []);
  const spot = dropPlace(
    bands.map((band) => band.getBoundingClientRect()),
    event.clientX,
    event.clientY,
  );
  const from = bars.value.findIndex((bar) => bar.id === drag?.id);
  const target = spot ? bars.value[spot.index] : undefined;
  if (!spot || !target || from < 0) return null;
  const index = spot.index + (spot.after ? 1 : 0);
  // Just before or after its own place, the toolbar stays where it is.
  if (index === from || index === from + 1) return null;
  return { id: target.id, after: spot.after, position: index > from ? index - 1 : index };
}
function gripDown(event: PointerEvent): void {
  const id = gripBar(event);
  if (event.button !== 0 || drag || !id) return;
  event.preventDefault();
  area.value?.setPointerCapture(event.pointerId);
  drag = { id, pointer: event.pointerId };
  dragging.value = id;
}
function gripMove(event: PointerEvent): void {
  if (drag?.pointer !== event.pointerId) return;
  const spot = dropAt(event);
  drop.value = spot && { id: spot.id, after: spot.after };
}
function gripEnd(event: PointerEvent): void {
  if (drag?.pointer !== event.pointerId) return;
  const spot = event.type === 'pointerup' ? dropAt(event) : null;
  const { id } = drag;
  drag = null;
  dragging.value = null;
  drop.value = null;
  if (spot) place(id, spot.position);
}
function cancelDrag(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || !drag) return;
  event.preventDefault();
  drag = null;
  dragging.value = null;
  drop.value = null;
}
function keydown(event: KeyboardEvent): void {
  cancelDrag(event);
  gripKey(event);
}
</script>

<template>
  <div
    v-if="bars.length"
    ref="area"
    class="toolbar-area"
    :class="{ 'is-moving': dragging }"
    @contextmenu="openMenu"
    @pointerdown="gripDown"
    @pointermove="gripMove"
    @pointerup="gripEnd"
    @pointercancel="gripEnd"
    @lostpointercapture="gripEnd"
    @keydown="keydown"
  >
    <ToolbarBand
      v-for="bar in bars"
      :key="bar.id"
      :class="{
        'is-dragged': dragging === bar.id,
        'drop-before': drop?.id === bar.id && !drop.after,
        'drop-after': drop?.id === bar.id && drop.after,
      }"
      :bar="bar"
      :display="toolbars.layout.display"
      :movable="!toolbars.layout.locked"
      @command="(id, arg) => emit('command', id, arg)"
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
  position: relative;
  display: flex;
  flex: 0 1 auto;
  align-items: center;
  min-width: 0;
  max-width: 100%;
}
/* The grip of an unlocked toolbar; the area keeps the move pointer during a drag. */
.toolbar-grip {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 10px;
  height: 26px;
  margin-right: 2px;
  padding: 0;
  border: 0;
  color: var(--el-text-color-secondary);
  background: transparent;
  cursor: move;
  touch-action: none;
}
.toolbar-grip .app-icon {
  width: 10px;
  height: 20px;
  stroke-width: 3;
}
.toolbar-grip:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: -2px;
}
.toolbar-area.is-moving {
  cursor: move;
}
.toolbar.is-dragged {
  opacity: 0.5;
}
/* The line where a dragged toolbar lands: in the middle of the 12px gap between toolbars. */
.toolbar.drop-before::before,
.toolbar.drop-after::after {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  background: var(--el-color-primary);
  content: '';
  pointer-events: none;
}
.toolbar.drop-before::before {
  left: -7px;
}
.toolbar.drop-after::after {
  right: -7px;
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
/* Touch screens: buttons of 40 pixels, and arrows that a finger can hit. The toolbars measure
   their items, so fewer items fit in a row and the others go to the » list. */
@media (pointer: coarse) {
  .toolbar-row {
    height: 44px;
  }
  .toolbar-button {
    min-width: 40px;
    height: 40px;
  }
  .toolbar-arrow {
    min-width: 24px;
  }
  .toolbar-more {
    min-width: 32px;
  }
  .toolbar-grip {
    width: 16px;
    height: 40px;
  }
  .toolbar-separator {
    height: 26px;
  }
}
</style>
