<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { ElPopover } from 'element-plus';
import { useI18n } from 'vue-i18n';
import { commandEnabled, type AppCommand } from '../commands/commands';
import {
  SEPARATOR,
  normalizeItems,
  toolbarCommand,
  toolbarControl,
  type Toolbar,
  type ToolbarDisplay,
} from '../commands/toolbars';
import { useEditorStore } from '../slicing/editor-store';
import { keyOwnedByControl } from '../ui/focus';
import AppIcon from '../ui/AppIcon.vue';
import ToolbarButton from './ToolbarButton.vue';
import ToolbarValue from './ToolbarValue.vue';

/**
 * One toolbar: a row of commands and value controls. The items that do not fit on the row
 * move to the list of the » button at its end. A movable toolbar has a grip at its start; the
 * toolbar area moves the toolbar with it.
 */
const props = defineProps<{ bar: Toolbar; display: ToolbarDisplay; movable: boolean }>();
/** `arg`: the number of history steps for undo and redo, or the time of a press. */
const emit = defineEmits<{ command: [id: AppCommand, arg?: number] }>();
const { t } = useI18n();
const editor = useEditorStore();
const root = useTemplateRef<HTMLElement>('root');
const row = useTemplateRef<HTMLElement>('row');
/** The index of the first item that is not on the first line of the row. */
const fitting = ref(props.bar.items.length);
/** The items of the » list, without a separator at the start. */
const hidden = computed(() => normalizeItems(props.bar.items.slice(fitting.value)));
/**
 * The row wraps its items and shows only its first line. An item that does not continue the
 * line to the right of the item before it starts the next line: it does not fit, and it and
 * the items after it go to the » list. Items of different heights are centered on a line, so
 * their tops are not the same.
 */
function measure(): void {
  const items = Array.from(row.value?.children ?? []).filter(
    (item): item is HTMLElement => item instanceof HTMLElement,
  );
  const first = items.findIndex(
    (item, index) =>
      index > 0 && item.offsetLeft < items[index - 1].offsetLeft + items[index - 1].offsetWidth,
  );
  fitting.value = first < 0 ? props.bar.items.length : first;
}
// The row and each item are observed: an item gets wider without a change of the row, for
// example in another language.
let observer: ResizeObserver | undefined;
function observe(): void {
  observer?.disconnect();
  if (!row.value) return;
  observer?.observe(row.value);
  for (const item of row.value.children) observer?.observe(item);
  measure();
}
onMounted(() => {
  if (typeof ResizeObserver !== 'undefined') observer = new ResizeObserver(measure);
  observe();
});
onBeforeUnmount(() => observer?.disconnect());
watch(
  () => [props.bar.items, props.display],
  async () => {
    await nextTick();
    observe();
  },
);
const relay = (id: AppCommand, arg?: number) => emit('command', id, arg);

/**
 * The buttons of a toolbar are one stop of the Tab key: the command button that had the focus
 * last, or else the first available one. The arrow keys, Home and End move between the
 * buttons. Fields, lists and sliders keep these keys, and each of them is a stop of its own.
 */
const focused = ref<AppCommand>();
const stop = computed(() => {
  const available = props.bar.items
    .slice(0, fitting.value)
    .filter((entry): entry is AppCommand => toolbarCommand(entry) && commandEnabled(entry, editor));
  return focused.value && available.includes(focused.value) ? focused.value : available[0];
});
function remember(event: FocusEvent): void {
  const item =
    event.target instanceof Element
      ? event.target.closest('[data-item]')?.getAttribute('data-item')
      : undefined;
  if (toolbarCommand(item)) focused.value = item;
}
function rove(event: KeyboardEvent): void {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (keyOwnedByControl(event.target, event.key)) return;
  const buttons = Array.from(
    root.value?.querySelectorAll<HTMLButtonElement>(
      '.toolbar-row > :not(.is-outside) button:not(:disabled), .toolbar-more',
    ) ?? [],
  );
  const index = buttons.findIndex((button) => button === event.target);
  const target =
    index < 0
      ? undefined
      : event.key === 'ArrowLeft'
        ? index - 1
        : event.key === 'ArrowRight'
          ? index + 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? buttons.length - 1
              : undefined;
  if (target === undefined) return;
  event.preventDefault();
  buttons[Math.max(0, Math.min(buttons.length - 1, target))]?.focus();
}
</script>

<template>
  <div
    ref="root"
    class="toolbar"
    role="toolbar"
    :aria-label="t(`toolbar.${bar.id}`)"
    :data-toolbar="bar.id"
    @focusin="remember"
    @keydown="rove"
  >
    <button
      v-if="movable"
      type="button"
      class="toolbar-grip"
      :aria-label="t('toolbar.move')"
      :title="t('tips.moveToolbar')"
    >
      <AppIcon name="grip" />
    </button>
    <div
      ref="row"
      class="toolbar-row"
    >
      <template
        v-for="(entry, index) in bar.items"
        :key="entry === SEPARATOR ? `separator-${index}` : entry"
      >
        <span
          v-if="entry === SEPARATOR"
          class="toolbar-separator"
          :class="{ 'is-outside': index >= fitting }"
          :inert="index >= fitting"
          role="separator"
          aria-orientation="vertical"
        />
        <ToolbarValue
          v-else-if="toolbarControl(entry)"
          :class="{ 'is-outside': index >= fitting }"
          :inert="index >= fitting"
          :data-item="entry"
          :control="entry"
        />
        <ToolbarButton
          v-else
          :class="{ 'is-outside': index >= fitting }"
          :inert="index >= fitting"
          :data-item="entry"
          :command="entry"
          :display="display"
          :tab-index="entry === stop ? 0 : -1"
          @command="relay"
        />
      </template>
    </div>
    <ElPopover
      v-if="hidden.length"
      trigger="click"
      placement="bottom-end"
      width="auto"
      popper-class="toolbar-popup"
    >
      <template #reference>
        <button
          type="button"
          class="toolbar-button toolbar-more"
          :tabindex="stop === undefined ? 0 : -1"
          :aria-label="t('toolbar.overflow')"
          :title="t('toolbar.overflow')"
        >
          »
        </button>
      </template>
      <div
        class="toolbar-popup-items"
        role="toolbar"
        :aria-label="t(`toolbar.${bar.id}`)"
      >
        <template
          v-for="(entry, index) in hidden"
          :key="entry === SEPARATOR ? `separator-${index}` : entry"
        >
          <span
            v-if="entry === SEPARATOR"
            class="toolbar-separator"
            role="separator"
            aria-orientation="vertical"
          />
          <ToolbarValue
            v-else-if="toolbarControl(entry)"
            :control="entry"
          />
          <ToolbarButton
            v-else
            :command="entry"
            :display="display"
            @command="relay"
          />
        </template>
      </div>
    </ElPopover>
  </div>
</template>
