<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { commandLabel, inputLayer } from '../../commands/commands';
import { boundCommands, gamepadControls, keyboardChords } from '../../input/bindings';
import { useInputState } from '../../input/state';
import { useEditorStore } from '../../slicing/editor-store';
import GamepadIcon from '../../input/GamepadIcon.vue';
import KeyCaps from '../../input/KeyCaps.vue';
import MouseIcon from '../../ui/MouseIcon.vue';
import { HINT_AREAS, useHintArea } from '../hint-areas';

/**
 * The controls panel: all the hints that the status bar has no space for. With a controller, all
 * the controller buttons of the current input layer. Otherwise, all the mouse actions and
 * shortcuts of the last area that the pointer was over; the panel keeps that area while the
 * pointer moves to the panel.
 */
const { t } = useI18n();
const input = useInputState();
const editor = useEditorStore();
const { last } = useHintArea();
const area = computed(() => {
  if (!last.value) return null;
  const { title, mouse, commands } = HINT_AREAS[last.value];
  const shortcuts = commands.flatMap((command) => {
    const chords = keyboardChords(command);
    return chords.length ? [{ command, chords }] : [];
  });
  return { title, mouse, shortcuts };
});
const controller = computed(() => {
  const layer = inputLayer(input.recording, editor);
  return boundCommands(layer).flatMap((command) => {
    const controls = gamepadControls(command, layer);
    return controls.length ? [{ command, controls }] : [];
  });
});
</script>

<template>
  <div class="controls-panel">
    <template v-if="input.device === 'gamepad'">
      <h3>{{ t('input.hints') }}</h3>
      <dl>
        <template
          v-for="row in controller"
          :key="row.command"
          ><dt>{{ t(commandLabel(row.command)) }}</dt>
          <dd>
            <GamepadIcon
              v-for="control in row.controls"
              :key="control"
              :control="control"
            /></dd
        ></template>
        <dt>{{ t('input.menu') }}</dt>
        <dd><GamepadIcon control="menu" /></dd>
      </dl>
    </template>
    <template v-else-if="area">
      <h3>{{ t(area.title) }}</h3>
      <dl>
        <template
          v-for="(hint, index) in area.mouse"
          :key="index"
          ><dt>{{ t(hint.label) }}</dt>
          <dd>
            <KeyCaps
              v-if="'keys' in hint"
              :keys="hint.keys"
            /><MouseIcon
              v-if="'mouse' in hint"
              v-bind="hint.mouse"
            /></dd
        ></template>
        <template
          v-for="row in area.shortcuts"
          :key="row.command"
          ><dt>{{ t(commandLabel(row.command)) }}</dt>
          <dd><KeyCaps :chords="row.chords" /></dd
        ></template>
      </dl>
    </template>
    <p
      v-else
      class="controls-empty"
    >
      {{ t('hints.panelEmpty') }}
    </p>
  </div>
</template>

<style scoped>
.controls-panel {
  font-size: 12px;
}
h3 {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 600;
}
dl {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  margin: 0;
}
dt,
dd {
  margin: 0;
  padding: 4px 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
dd {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: 3px;
  padding-left: 12px;
}
.controls-empty {
  margin: 0;
  color: var(--el-text-color-secondary);
}
</style>
