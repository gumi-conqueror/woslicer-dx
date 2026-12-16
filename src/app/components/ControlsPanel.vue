<script setup lang="ts">
import { computed } from 'vue';
import { useMediaQuery } from '@vueuse/core';
import { useI18n } from 'vue-i18n';
import { commandLabel, inputLayer } from '../../commands/commands';
import { boundCommands, gamepadControls, keyboardChords } from '../../input/bindings';
import { useInputState } from '../../input/state';
import { useEditorStore } from '../../slicing/editor-store';
import { useCalibrationStore } from '../../calibration/store';
import GamepadIcon from '../../input/GamepadIcon.vue';
import KeyCaps from '../../input/KeyCaps.vue';
import RecordingControls from '../../input/RecordingControls.vue';
import { recordingRows } from '../../input/recording-rows';
import MouseIcon from '../../ui/MouseIcon.vue';
import { HINT_AREAS, TOUCH_GESTURES, useHintArea } from '../hint-areas';

/**
 * The controls panel. In recording mode, the recording controls of the device in use and the tap
 * offset that applies to them. Otherwise, with a controller, all its buttons for editing; else all
 * the mouse actions and shortcuts of the last area that the pointer was over. After a finger, the
 * touch actions of that area take their place. The panel keeps that area while the pointer moves
 * to it.
 */
const { t } = useI18n();
const input = useInputState();
const editor = useEditorStore();
const calibration = useCalibrationStore();
const { last, touch } = useHintArea();
/** A touch screen is the main pointer: the empty panel tells to touch an area. */
const coarse = useMediaQuery('(pointer: coarse)');
const area = computed(() => {
  if (!last.value) return null;
  const hints = HINT_AREAS[last.value];
  const { title, mouse, commands } = hints;
  const shortcuts = commands.flatMap((command) => {
    const chords = keyboardChords(command);
    return chords.length ? [{ command, chords }] : [];
  });
  const fingers = touch.value && 'touch' in hints ? hints.touch : null;
  return { title, mouse, shortcuts, fingers };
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
      <p class="recording-offset">{{ t('chrome.offsetDisplay', { ms: calibration.offsetMs }) }}</p>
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
      <dl v-if="area.fingers">
        <template
          v-for="(hint, index) in area.fingers"
          :key="index"
          ><dt>{{ t(hint.label) }}</dt>
          <dd>
            {{ hint.touch.map((gesture) => t(TOUCH_GESTURES[gesture])).join(' / ') }}
          </dd></template
        >
      </dl>
      <dl v-else>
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
      {{ t(coarse ? 'hints.panelEmptyTouch' : 'hints.panelEmpty') }}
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
.recording-offset {
  margin: 6px 0 0;
  color: var(--el-text-color-secondary);
}
</style>
