<script setup lang="ts">
import { computed } from 'vue';
import { ElDropdown, ElDropdownItem, ElDropdownMenu } from 'element-plus';
import { useI18n } from 'vue-i18n';
import {
  commandChecked,
  commandEnabled,
  commandLabel,
  commandText,
  inputLayer,
  type AppCommand,
} from '../commands/commands';
import { TOOLBAR_MENUS, TOOLBAR_TEXT, type ToolbarDisplay } from '../commands/toolbars';
import { useEditorStore } from '../slicing/editor-store';
import { useCommandUi, useInputState } from '../input/state';
import { withShortcut } from '../input/bindings';
import AppIcon from '../ui/AppIcon.vue';

/** The names of the AppIcon pictures that toolbar commands use. */
type IconName =
  | 'undo'
  | 'redo'
  | 'scissors'
  | 'copy'
  | 'clipboard'
  | 'marquee'
  | 'deselect'
  | 'marker'
  | 'remove'
  | 'quantize'
  | 'earlier'
  | 'later'
  | 'link'
  | 'unlink'
  | 'relink'
  | 'shared'
  | 'magnet'
  | 'record'
  | 'play'
  | 'pause'
  | 'stop'
  | 'follow'
  | 'output'
  | 'hex';

/**
 * A command on a toolbar: a button, or a toggle button for a command that switches something
 * on or off. Undo, redo and some other commands have a list beside the button. Labels,
 * availability and the on state come from the command registry, as in the menus. On a
 * toolbar row, `tabIndex` makes the button the stop of the Tab key, or not; the arrow
 * of its list is never a stop there.
 */
const props = defineProps<{ command: AppCommand; display: ToolbarDisplay; tabIndex?: number }>();
/** `arg`: the number of history steps for undo and redo, or the time of a press. */
const emit = defineEmits<{ command: [id: AppCommand, arg?: number] }>();
const { t } = useI18n();
const editor = useEditorStore();
const input = useInputState();
const ui = useCommandUi();

/**
 * The icon of a command, if it has one. Play shows Pause while playing. Each command of the
 * default toolbars has an icon, so that they show icons only.
 */
const ICONS: Partial<Record<AppCommand, IconName>> = {
  undo: 'undo',
  redo: 'redo',
  'cut-selection': 'scissors',
  'copy-selection': 'copy',
  'paste-selection': 'clipboard',
  'select-all': 'marquee',
  'clear-selection': 'deselect',
  'place-marker': 'marker',
  'delete-selection': 'remove',
  'quantize-selection': 'quantize',
  'move-selection-earlier-grid': 'earlier',
  'move-selection-later-grid': 'later',
  'link-markers-all-tracks': 'link',
  'unlink-markers': 'unlink',
  'relink-markers': 'relink',
  'toggle-shared-markers': 'shared',
  'toggle-snap': 'magnet',
  'toggle-recording': 'record',
  'play-pause': 'play',
  stop: 'stop',
  'toggle-follow-playhead': 'follow',
  'export-all': 'output',
  'toggle-ff': 'hex',
};
/** Longer tooltips that tell what a button does; the others give the menu label. */
const TIPS: Partial<Record<AppCommand, string>> = {
  'toggle-recording': 'recording.modeHint',
  'play-pause': 'tips.play',
  stop: 'tips.stop',
  'quantize-selection': 'tips.quantize',
  'relink-markers': 'tips.relink',
  'toggle-shared-markers': 'tips.sharedMarkers',
  'toggle-snap': 'tips.snap',
  'toggle-follow-playhead': 'tips.follow',
  'toggle-ff': 'tips.ffNumbering',
};
/** A list of undo history steps shows the latest steps only. */
const HISTORY_LIST_LENGTH = 20;

const enabled = computed(() => commandEnabled(props.command, editor));
const checked = computed(() => commandChecked(props.command, editor, ui));
const icon = computed(() =>
  props.command === 'play-pause' && editor.playing ? 'pause' : ICONS[props.command],
);
const showIcon = computed(() => icon.value !== undefined && props.display !== 'text');
const showText = computed(() => !showIcon.value || props.display !== 'icons');
const text = computed(() => t(TOOLBAR_TEXT[props.command] ?? commandLabel(props.command)));
const tip = computed(() => {
  const key = TIPS[props.command];
  const label = key ? t(key) : commandText(props.command, editor, t);
  return withShortcut(label, props.command, inputLayer(input.recording, editor));
});
const menu = computed(() => TOOLBAR_MENUS[props.command]);
const steps = computed(() =>
  (props.command === 'redo' ? editor.redoSteps : editor.undoSteps).slice(0, HISTORY_LIST_LENGTH),
);
const menuLabel = computed(() =>
  menu.value !== 'history'
    ? t('toolbar.moreCommands')
    : t(props.command === 'redo' ? 'toolbar.redoSteps' : 'toolbar.undoSteps'),
);
/**
 * Commands that act when the button goes down, with the time of the press. During playback,
 * Add marker puts the marker where the playhead was at the press, as a key does. A finger
 * lifts some time after it lands, so a click would be late.
 */
const PRESS_COMMANDS: ReadonlySet<AppCommand> = new Set(['place-marker']);
/** The press ran the command, so the click after it does nothing. */
let pressed = false;
function press(event: PointerEvent): void {
  // A second finger is not the primary pointer, and it gets no click: it counts too.
  if (!PRESS_COMMANDS.has(props.command) || !enabled.value || event.button !== 0) return;
  pressed = true;
  emit('command', props.command, event.timeStamp);
}
/** A mouse click leaves the focus where it was, so that the keys keep editing the timeline. */
function release(event: MouseEvent): void {
  if (event.detail > 0 && event.currentTarget instanceof HTMLElement) event.currentTarget.blur();
}
/** A click from a key (detail 0) always runs the command. */
function run(event: MouseEvent): void {
  const done = pressed && event.detail > 0;
  pressed = false;
  if (!done) emit('command', props.command);
  release(event);
}
/** A list entry: a number of history steps, or another command. */
function choose(entry: unknown): void {
  if (typeof entry === 'number') emit('command', props.command, entry);
  else if (typeof entry === 'string' && menu.value !== 'history')
    for (const command of menu.value ?? []) if (command === entry) emit('command', command);
}
</script>

<template>
  <span
    class="toolbar-command"
    :class="{ 'has-menu': menu }"
  >
    <button
      type="button"
      class="toolbar-button"
      :class="{ 'is-recording': command === 'toggle-recording' && checked }"
      :disabled="!enabled"
      :tabindex="tabIndex"
      :aria-pressed="checked ?? undefined"
      :aria-label="showText ? undefined : text"
      :title="tip"
      :data-command="command"
      @pointerdown="press"
      @click="run"
    >
      <AppIcon
        v-if="showIcon && icon"
        :name="icon"
      /><span
        v-if="showText"
        class="toolbar-text"
        >{{ text }}</span
      >
    </button>
    <ElDropdown
      v-if="menu"
      trigger="click"
      :tabindex="tabIndex === undefined ? 0 : -1"
      :disabled="menu === 'history' ? !enabled : false"
      @command="choose"
    >
      <button
        type="button"
        class="toolbar-button toolbar-arrow"
        :disabled="menu === 'history' && !enabled"
        :aria-label="menuLabel"
        :title="menuLabel"
        @click="release"
      >
        <AppIcon name="chevron" />
      </button>
      <template #dropdown>
        <ElDropdownMenu v-if="menu === 'history'">
          <ElDropdownItem
            v-for="(step, index) in steps"
            :key="index"
            :command="index + 1"
            >{{ t(`history.${step}`) }}</ElDropdownItem
          >
        </ElDropdownMenu>
        <ElDropdownMenu v-else>
          <ElDropdownItem
            v-for="item in menu"
            :key="item"
            :command="item"
            :disabled="!commandEnabled(item, editor)"
            >{{ commandText(item, editor, t) }}</ElDropdownItem
          >
        </ElDropdownMenu>
      </template>
    </ElDropdown>
  </span>
</template>

<style scoped>
.toolbar-command {
  display: inline-flex;
  align-items: center;
  flex: none;
}
</style>
