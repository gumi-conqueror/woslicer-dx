<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, useTemplateRef } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  commandChecked,
  commandEnabled,
  commandLabel,
  type AppCommand,
  type CommandState,
} from '../commands/commands';
import type { MenuAction, MenuItem } from '../commands/menu';
import MnemonicLabel from '../ui/MnemonicLabel.vue';
import { useCommandUi } from './state';
import { shortcutLabel } from './bindings';

/**
 * A context menu of commands at a pointer position. `null` entries are
 * separators. Labels, availability and shortcuts come from the command registry
 * and the bindings, as in the menu bar. The access key of an item runs it. An
 * action that is not a command, such as one for the item under the pointer, comes first.
 */
const props = defineProps<{
  commands: readonly (MenuItem | null)[];
  action?: MenuAction;
  x: number;
  y: number;
  state: CommandState;
  label: string;
}>();
const emit = defineEmits<{ run: [command: AppCommand]; action: []; close: [] }>();
const { t } = useI18n();
const ui = useCommandUi();
const menu = useTemplateRef<HTMLElement>('menu');
const position = ref({ left: props.x, top: props.y });

function items(): HTMLButtonElement[] {
  return Array.from(
    menu.value?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)') ?? [],
  );
}
function choose(command: AppCommand): void {
  emit('close');
  emit('run', command);
}
// The parent reads the item of the action before the menu closes.
function chooseAction(): void {
  emit('action');
  emit('close');
}
function move(step: number): void {
  const choices = items();
  const index = choices.findIndex((item) => item === document.activeElement);
  choices[(index + step + choices.length) % choices.length]?.focus();
}
// While the menu is open it owns the keyboard, so editor shortcuts do not run behind it.
function keydown(event: KeyboardEvent): void {
  if (event.key === 'Enter' || event.key === ' ') {
    if (
      !(document.activeElement instanceof HTMLButtonElement) ||
      !items().includes(document.activeElement)
    )
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
    document.activeElement.click();
    return;
  }
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.key === 'ArrowDown') move(1);
  else if (event.key === 'ArrowUp') move(-1);
  else if (event.key === 'Home') items()[0]?.focus();
  else if (event.key === 'End') items().at(-1)?.focus();
  else if (event.key === 'Escape' || event.key === 'Tab') emit('close');
  else if (!event.ctrlKey && !event.metaKey) {
    const key = event.key.toLowerCase();
    const item = props.commands.find((entry) => entry?.mnemonic === key);
    if (props.action?.mnemonic === key) chooseAction();
    else if (item && commandEnabled(item.id, props.state)) choose(item.id);
  }
}
function outside(event: Event): void {
  if (event.target instanceof Node && menu.value?.contains(event.target)) return;
  emit('close');
}
function close(): void {
  emit('close');
}
onMounted(async () => {
  await nextTick();
  // Keep the whole menu inside the window.
  const box = menu.value?.getBoundingClientRect();
  if (box)
    position.value = {
      left: Math.max(0, Math.min(props.x, window.innerWidth - box.width)),
      top: Math.max(0, Math.min(props.y, window.innerHeight - box.height)),
    };
  items()[0]?.focus();
  window.addEventListener('keydown', keydown, true);
  window.addEventListener('pointerdown', outside, true);
  window.addEventListener('contextmenu', outside, true);
  window.addEventListener('blur', close);
  window.addEventListener('resize', close);
});
onUnmounted(() => {
  window.removeEventListener('keydown', keydown, true);
  window.removeEventListener('pointerdown', outside, true);
  window.removeEventListener('contextmenu', outside, true);
  window.removeEventListener('blur', close);
  window.removeEventListener('resize', close);
});
</script>
<template>
  <Teleport to="body">
    <div
      ref="menu"
      class="menu-popup command-menu"
      role="menu"
      :aria-label="label"
      :style="{ left: `${position.left}px`, top: `${position.top}px` }"
      @contextmenu.prevent
    >
      <template v-if="action">
        <button
          type="button"
          role="menuitem"
          tabindex="-1"
          :aria-label="t(action.label)"
          @click="chooseAction"
        >
          <span class="menu-item-label"
            ><span
              class="menu-check"
              aria-hidden="true" /><MnemonicLabel
              :label="t(action.label)"
              :mnemonic="action.mnemonic"
          /></span>
        </button>
        <hr role="separator" />
      </template>
      <template
        v-for="(item, index) in commands"
        :key="item?.id ?? `separator-${index}`"
      >
        <hr
          v-if="item === null"
          role="separator"
        />
        <button
          v-else
          type="button"
          :role="commandChecked(item.id, state, ui) === null ? 'menuitem' : 'menuitemcheckbox'"
          :aria-checked="commandChecked(item.id, state, ui) ?? undefined"
          tabindex="-1"
          :data-command="item.id"
          :aria-label="t(commandLabel(item.id))"
          :disabled="!commandEnabled(item.id, state)"
          @click="choose(item.id)"
        >
          <span class="menu-item-label"
            ><span
              class="menu-check"
              :class="{ on: commandChecked(item.id, state, ui) }"
              aria-hidden="true" /><MnemonicLabel
              :label="t(commandLabel(item.id))"
              :mnemonic="item.mnemonic"
          /></span>
          <kbd>{{ shortcutLabel(item.id) }}</kbd>
        </button>
      </template>
    </div>
  </Teleport>
</template>
<style scoped>
/* styles.css has the look of the popup and its items. */
.command-menu {
  position: fixed;
  z-index: 2500;
  min-width: 220px;
  max-width: calc(100vw - 16px);
}
.command-menu button {
  min-height: 28px;
}
@media (pointer: coarse) {
  .command-menu button {
    min-height: 40px;
  }
}
</style>
