<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { recordingKeys } from './bindings';
import type { GuideDevice, RecordingRow } from './recording-rows';
import GamepadIcon from './GamepadIcon.vue';
import KeyCaps from './KeyCaps.vue';
import YuanconIcon from './YuanconIcon.vue';

/**
 * The controls of one recording command on one device, for the rows of the help and of the
 * controls panel. The taps list the recording keys 1–7 with the controls of each key; the YuanCon
 * shows its keys with their numbers.
 */
defineProps<{ row: RecordingRow; device: GuideDevice }>();
const { t } = useI18n();
const keys = computed(() => recordingKeys());
</script>
<template>
  <YuanconIcon
    v-if="row.command === 'recording-tap' && device === 'yuancon'"
    class="numbered-controller"
    numbered
  />
  <template v-else-if="row.command === 'recording-tap'">
    <span
      v-for="item in keys"
      :key="item.key"
      class="key-binding"
      ><span>{{ item.key }}:</span
      ><KeyCaps
        v-if="device === 'keyboard'"
        :chords="item.keyboard" /><template v-else
        ><GamepadIcon
          v-for="control in item.gamepad"
          :key="control"
          :control="control" /></template
    ></span>
  </template>
  <KeyCaps
    v-else-if="device === 'keyboard'"
    :chords="row.keyboard"
  />
  <template v-else-if="device === 'gamepad'"
    ><GamepadIcon
      v-for="control in row.gamepad"
      :key="control"
      :control="control"
  /></template>
  <template v-else
    ><span
      v-for="control in row.yuancon"
      :key="control"
      class="yuancon-binding"
      ><YuanconIcon :control="control" />{{ t(`recording.${control}`) }}</span
    ></template
  >
</template>
<style scoped>
/* The rows align their controls at the right, so the items keep their space at the left. */
.key-binding,
.yuancon-binding {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: 8px;
  vertical-align: middle;
}
.yuancon-binding {
  gap: 8px;
}
.numbered-controller {
  width: 136px;
  height: 64px;
  vertical-align: middle;
}
</style>
