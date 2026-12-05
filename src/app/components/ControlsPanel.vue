<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { commandLabel, inputLayer } from '../../commands/commands';
import { boundCommands, gamepadControls, keyboardChords } from '../../input/bindings';
import { useInputState } from '../../input/state';
import { useEditorStore } from '../../slicing/editor-store';
import GamepadIcon from '../../input/GamepadIcon.vue';
import KeyCaps from '../../input/KeyCaps.vue';
import RecordingControls from '../../input/RecordingControls.vue';
import { recordingRows } from '../../input/recording-rows';
import MouseIcon from '../../ui/MouseIcon.vue';
import { HINT_AREAS, useHintArea } from '../hint-areas';

/**
 * The controls panel. In recording mode, the recording controls of the device in use. Otherwise,
 * with a controller, all its buttons for editing; else all the mouse actions and shortcuts of the
 * last area that the pointer was over. The panel keeps that area while the pointer moves to it.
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
const recording = computed(() =>
  inputLayer(input.recording, editor) === 'recording' ? recordingRows(input.device) : null,
);
const controller = computed(() =>
  boundCommands('edit').flatMap((command) => {
    const controls = gamepadControls(command);
    return controls.length ? [{ command, controls }] : [];
  }),
);
</script>

<template>
  <div class="controls-panel">
    <template v-if="recording">
      <h3>{{ t('recording.mode') }}</h3>
      <dl>
        <template
          v-for="row in recording"
          :key="row.command"
          ><dt>{{ t(commandLabel(row.command)) }}</dt>
          <dd>
            <RecordingControls
              :row="row"
              :device="input.device"
            /></dd
        ></template>
        <template v-if="input.device === 'gamepad'"
          ><dt>{{ t('input.menu') }}</dt>
          <dd><GamepadIcon control="menu" /></dd
        ></template>
      </dl>
    </template>
    <template v-else-if="input.device === 'gamepad'">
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
/* The controls take at most 60 % of the width and wrap, such as the seven recording keys, so
   the labels keep room to read. */
dl {
  display: grid;
  grid-template-columns: minmax(0, 1fr) fit-content(60%);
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
