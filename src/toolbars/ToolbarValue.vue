<script setup lang="ts">
import { computed, useTemplateRef, watch } from 'vue';
import { ElOption, ElSelect } from 'element-plus';
import { useI18n } from 'vue-i18n';
import { inputLayer } from '../commands/commands';
import { TOOLBAR_CONTROLS, controlSteps, type ToolbarControl } from '../commands/toolbars';
import { GRID_DENSITIES } from '../core/gridlines';
import { PLAYBACK_RATES, formatRate } from '../core/rate';
import {
  ampToDb,
  dbToAmp,
  dbToSlider,
  formatDb,
  sliderToDb,
  VOLUME_SLIDER_RANGE_DB,
} from '../core/volume';
import { CUE_MODES, FIELD_RANGES, inRange, type CueMode } from '../project/schema';
import { useEditorStore } from '../slicing/editor-store';
import { usePlayback } from '../playback';
import VolumeSlider from '../playback/VolumeSlider.vue';
import { shortcutLabel } from '../input/bindings';
import { useInputState } from '../input/state';
import NumberField from '../ui/NumberField.vue';

/**
 * A value control on a toolbar: a number field, a list or a volume slider. Every change is
 * one document edit, so it can be undone, except for the view settings grid and speed.
 */
const props = defineProps<{ control: ToolbarControl }>();
const { t } = useI18n();
const editor = useEditorStore();
const playback = usePlayback();
const input = useInputState();

const label = computed(() => t(TOOLBAR_CONTROLS[props.control].label));
/** A tooltip with the keys of the commands that step the value down and up. */
function tip(key: string): string {
  const layer = inputLayer(input.recording, editor);
  const keys = controlSteps(props.control)
    .map((command) => shortcutLabel(command, layer))
    .filter(Boolean);
  return keys.length ? `${t(key)} (${keys.join(' / ')})` : t(key);
}

// Number fields commit valid values through document transactions, so they can be undone.
const bpm = computed({
  get: () => editor.doc.bpm,
  set(value: number | undefined) {
    if (typeof value === 'number') editor.setDocumentOptions({ bpm: value });
  },
});
const shift = computed({
  get: () => editor.doc.shift,
  set(value: number | undefined) {
    if (typeof value === 'number') editor.setDocumentOptions({ shift: value });
  },
});
const clipStart = computed({
  get: () => editor.clipStartNumber,
  set(value: number | undefined) {
    if (
      value !== undefined &&
      Number.isInteger(value) &&
      inRange(value, FIELD_RANGES.clipStartNumber)
    )
      editor.setOutputOptions({ clipStartNumber: value });
  },
});
// The grid density is a view setting with fixed choices.
function setGrid(value: unknown): void {
  if (typeof value === 'number' && GRID_DENSITIES.includes(value)) editor.grid = value;
}
// List values are checked before they reach playback or the store.
function setRate(value: unknown): void {
  if (typeof value === 'number') playback.setRate(value);
}
const CUE_LABELS: Record<CueMode, string> = {
  off: 'chrome.cueOff',
  cowbell: 'chrome.cueCowbell',
  triangle: 'chrome.cueTriangle',
  metronome: 'chrome.cueMetronome',
};
function setCue(value: unknown): void {
  const mode = CUE_MODES.find((item) => item === value);
  if (mode) editor.cueMode = mode;
}

// The store keeps linear amplitudes; sliders show a 0..100 position over a -60..0 dB fader.
const volume = computed(() => dbToSlider(ampToDb(editor.volume)));
const cueVolume = computed(() => dbToSlider(ampToDb(editor.cueVolume)));
/** One wheel notch moves a volume slider by 1 dB. */
const WHEEL_STEP = dbToSlider(-VOLUME_SLIDER_RANGE_DB + 1);
const formatVolume = (position: number) => formatDb(sliderToDb(position), 1);
// A drag previews the level; release, or a wheel that rests, commits one document edit. An
// edit from elsewhere, such as undo, ends the preview.
const slider = useTemplateRef<InstanceType<typeof VolumeSlider>>('slider');
watch(
  () => [editor.docRevision, editor.documentGeneration, editor.source],
  () => {
    slider.value?.reset();
  },
  { flush: 'sync' },
);
</script>

<template>
  <!-- Each label text stays next to its control; the folded closing tags are formatter-mandated. -->
  <label
    v-if="control === 'bpm'"
    class="toolbar-value"
    :title="t('tips.bpm')"
    >{{ label
    }}<NumberField
      v-model="bpm"
      class="value-number"
      :aria-label="label"
      :min="0.01"
      :step="0.1"
      :controls="false"
      size="small"
  /></label>
  <label
    v-else-if="control === 'shift'"
    class="toolbar-value"
    :title="t('tips.shift')"
    >{{ label
    }}<NumberField
      v-model="shift"
      class="value-number"
      :aria-label="label"
      :step="1"
      :controls="false"
      size="small"
  /></label>
  <label
    v-else-if="control === 'grid'"
    class="toolbar-value"
    :title="tip('tips.grid')"
    >{{ label
    }}<ElSelect
      class="value-grid"
      :model-value="editor.grid"
      :aria-label="label"
      size="small"
      @update:model-value="setGrid"
      ><ElOption
        v-for="density in GRID_DENSITIES"
        :key="density"
        :value="density"
        :label="String(density)" /></ElSelect
  ></label>
  <span
    v-else-if="control === 'volume'"
    class="toolbar-value"
  >
    <VolumeSlider
      ref="slider"
      :value="volume"
      :wheel-step="WHEEL_STEP"
      :format-tooltip="formatVolume"
      :label="label"
      :tip="t('tips.volume')"
      @preview="
        (position) =>
          editor.setVolumePreview(position === null ? null : dbToAmp(sliderToDb(position)))
      "
      @commit="(position) => editor.setVolume(dbToAmp(sliderToDb(position)))"
    />
  </span>
  <label
    v-else-if="control === 'rate'"
    class="toolbar-value"
    :title="tip('chrome.titleRate')"
    >{{ label
    }}<ElSelect
      class="value-rate"
      :model-value="editor.playbackRate"
      :aria-label="t('chrome.titleRate')"
      size="small"
      @update:model-value="setRate"
      ><ElOption
        v-for="rate in PLAYBACK_RATES"
        :key="rate"
        :value="rate"
        :label="formatRate(rate)" /></ElSelect
  ></label>
  <!-- The cue sound and its volume: the volume applies to the chosen sound. -->
  <span
    v-else-if="control === 'cue'"
    class="toolbar-value"
    role="group"
    :aria-label="label"
  >
    <label :title="t('tips.cue')"
      >{{ label
      }}<ElSelect
        class="value-cue"
        :model-value="editor.cueMode"
        :aria-label="label"
        size="small"
        @update:model-value="setCue"
        ><ElOption
          v-for="mode in CUE_MODES"
          :key="mode"
          :value="mode"
          :label="t(CUE_LABELS[mode])" /></ElSelect
    ></label>
    <VolumeSlider
      ref="slider"
      :value="cueVolume"
      :wheel-step="WHEEL_STEP"
      :format-tooltip="formatVolume"
      :label="t('chrome.titleCueVolume')"
      :tip="t('tips.cueVolume')"
      @preview="
        (position) =>
          editor.setCueVolumePreview(position === null ? null : dbToAmp(sliderToDb(position)))
      "
      @commit="(position) => editor.setCueVolume(dbToAmp(sliderToDb(position)))"
    />
  </span>
  <label
    v-else-if="control === 'clip-start'"
    class="toolbar-value"
    :title="tip('tips.clipStart')"
    >{{ label
    }}<NumberField
      v-model="clipStart"
      class="value-number"
      :aria-label="label"
      :min="FIELD_RANGES.clipStartNumber.min"
      :max="FIELD_RANGES.clipStartNumber.max"
      :precision="0"
      size="small"
  /></label>
</template>

<style scoped>
.toolbar-value {
  display: inline-flex;
  align-items: center;
  flex: none;
  gap: 6px;
  font-size: 12px;
  white-space: nowrap;
}
.toolbar-value label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.value-number {
  width: 84px;
}
.value-grid {
  width: 72px;
}
.value-rate {
  width: 90px;
}
.value-cue {
  width: 120px;
}
/* Volume sliders have one fixed width. */
.volume-slider {
  width: 90px;
  flex: 0 0 90px;
  margin: 0 6px;
}
/* Touch screens: fields of 36 pixels. styles.css has the items of their lists. */
@media (pointer: coarse) {
  .toolbar-value {
    --el-component-size-small: 36px;
  }
  .toolbar-value :deep(.el-select__wrapper) {
    min-height: 36px;
  }
}
</style>
