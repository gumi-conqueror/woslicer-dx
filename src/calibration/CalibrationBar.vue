<script setup lang="ts">
import { computed, onMounted, useTemplateRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElButton } from 'element-plus';
import type { AppCommand } from '../commands/commands';
import { shortcutLabel } from '../input/bindings';
import { useEditorStore } from '../slicing/editor-store';
import { useCalibrationStore } from './store';

/**
 * The controls of tap calibration while it is on. Taps from the keys, the controller and the
 * toolbar reach the commands as during playback. The bar holds the focus, so that Enter and
 * Space do not go to a button, such as the menu that started calibration.
 */
const emit = defineEmits<{ command: [id: AppCommand, time?: number] }>();
const { t } = useI18n();
const calibration = useCalibrationStore();
const editor = useEditorStore();
const bar = useTemplateRef<HTMLElement>('bar');
onMounted(() => bar.value?.focus({ preventScroll: true }));
const result = computed(() => {
  const { count, medianMs, meanMs, spreadMs } = calibration.summary;
  return count
    ? t('chrome.tapsLive', {
        count,
        median: medianMs.toFixed(1),
        mean: meanMs.toFixed(1),
        spread: spreadMs.toFixed(1),
      })
    : `${t('chrome.taps')} 0`;
});
/** A press on the pad is a tap, as a key is: a finger on a touch screen, or the mouse. */
function tap(event: PointerEvent): void {
  if (event.button !== 0) return;
  event.preventDefault();
  emit('command', 'place-marker', event.timeStamp);
}
/** After a mouse click, the focus goes back to the bar, so that Enter and Space tap again. */
function release(event: MouseEvent): void {
  if (event.detail > 0) bar.value?.focus({ preventScroll: true });
}
function toggleAudio(event: MouseEvent): void {
  calibration.withAudio = !calibration.withAudio;
  release(event);
}
function restart(event: MouseEvent): void {
  calibration.restart();
  release(event);
}
function apply(): void {
  if (calibration.apply()) editor.setStatus('tapOffsetApplied', { offset: calibration.offsetMs });
}
</script>

<template>
  <section
    ref="bar"
    class="calibration-bar"
    tabindex="-1"
    :aria-label="t('chrome.calibrationTitle')"
  >
    <p class="calibration-hint">
      <strong>{{ t('chrome.calibrationTitle') }}</strong>
      {{ t('chrome.calibrationHint', { keys: shortcutLabel('place-marker') }) }}
    </p>
    <div class="calibration-controls">
      <!-- Keys tap without the focus on the pad, so it is not a stop of the Tab key. -->
      <button
        type="button"
        class="calibration-pad"
        tabindex="-1"
        @pointerdown="tap"
        @click="release"
      >
        {{ t('chrome.calibrationPad') }}
      </button>
      <p
        class="calibration-result"
        role="status"
        aria-live="polite"
      >
        <span>{{ result }}</span>
        <span>{{ t('chrome.offsetDisplay', { ms: calibration.offsetMs }) }}</span>
      </p>
      <ElButton
        :aria-pressed="calibration.withAudio"
        :type="calibration.withAudio ? 'primary' : 'default'"
        plain
        :title="t('tips.calibrationWithAudio')"
        @click="toggleAudio"
        >{{ t('chrome.calibrationWithAudio') }}</ElButton
      >
      <ElButton
        :disabled="!calibration.summary.count"
        :title="t('tips.calibrationRestart')"
        @click="restart"
        >{{ t('chrome.restart') }}</ElButton
      >
      <ElButton
        type="primary"
        :disabled="!calibration.summary.count"
        :title="t('tips.calibrationApply')"
        @click="apply"
        >{{ t('chrome.apply') }}</ElButton
      >
      <ElButton @click="calibration.stop()">{{ t('chrome.close') }}</ElButton>
    </div>
  </section>
</template>

<style scoped>
.calibration-bar {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 6px 8px;
  border-bottom: 1px solid var(--el-border-color);
  background: var(--el-fill-color-light);
  font-size: 12px;
}
.calibration-hint {
  margin: 0;
}
.calibration-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.calibration-controls .el-button + .el-button {
  margin-left: 0;
}
/* A large area for taps. It does not scroll the page, and it shows each press. */
.calibration-pad {
  flex: 1 1 160px;
  min-height: 48px;
  border: 1px dashed var(--el-border-color);
  border-radius: var(--el-border-radius-base);
  background: var(--el-bg-color);
  color: var(--el-text-color-regular);
  font-size: 13px;
  touch-action: none;
  user-select: none;
}
.calibration-pad:active {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}
.calibration-result {
  display: flex;
  flex-direction: column;
  margin: 0;
  font-variant-numeric: tabular-nums;
}
</style>
