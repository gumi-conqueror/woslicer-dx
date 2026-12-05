<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { commandLabel } from '../../commands/commands';
import { HINT_AREAS, useHintArea, type MouseHint } from '../hint-areas';
import { chordKeys, keyboardChords } from '../../input/bindings';
import { useInputState } from '../../input/state';
import GamepadHints from '../../input/GamepadHints.vue';
import KeyCaps from '../../input/KeyCaps.vue';
import MouseIcon from '../../ui/MouseIcon.vue';

/**
 * Input hints in the status bar. With a controller, the common controller
 * buttons; otherwise the mouse and keyboard actions of the area under the
 * pointer. The status bar shortens these hints first when the window is narrow.
 * A click on the hints opens the controls panel, which shows all of them.
 */
const emit = defineEmits<{ open: [] }>();
const input = useInputState();
const { t } = useI18n();
const { current: area } = useHintArea();
/** Each hint: held keys, an optional mouse gesture, and the action. */
const items = computed(() => {
  if (!area.value) return [];
  const { mouse, commands } = HINT_AREAS[area.value];
  return [
    ...mouse.map((hint: MouseHint) => ({
      keys: hint.keys ?? [],
      mouse: hint.mouse,
      label: t(hint.label),
    })),
    ...commands.flatMap((command) => {
      const chord = keyboardChords(command)[0];
      return chord
        ? [{ keys: chordKeys(chord), mouse: undefined, label: t(commandLabel(command)) }]
        : [];
    }),
  ];
});
</script>
<template>
  <button
    v-if="input.device === 'gamepad' || items.length"
    class="status-hints"
    type="button"
    :title="t('hints.showAll')"
    @click="emit('open')"
  >
    <GamepadHints v-if="input.device === 'gamepad'" />
    <span
      v-else
      class="area-hints"
      role="note"
      :aria-label="t('hints.area')"
    >
      <span
        v-for="(item, index) in items"
        :key="index"
        class="hint"
        ><KeyCaps
          v-if="item.keys.length"
          :keys="item.keys"
        /><MouseIcon
          v-if="item.mouse"
          v-bind="item.mouse"
        />{{ item.label }}</span
      >
    </span>
  </button>
</template>
<style scoped>
/* One line that the status bar cuts off at its end when space runs out. */
.status-hints {
  flex: 0 1000 auto;
  min-width: 0;
  padding: 0;
  overflow: hidden;
  border: 0;
  color: inherit;
  font: inherit;
  font-size: 11px;
  white-space: nowrap;
  text-align: start;
  text-overflow: ellipsis;
  background: transparent;
}
.status-hints:hover {
  color: var(--el-text-color-primary);
}
.area-hints .hint {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  vertical-align: middle;
}
.area-hints .hint + .hint {
  margin-left: 14px;
}
</style>
