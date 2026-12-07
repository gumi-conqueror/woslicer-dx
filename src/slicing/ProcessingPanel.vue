<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { FIELD_RANGES } from '../project/schema';
import NumberField from '../ui/NumberField.vue';
import { useEditorStore } from './editor-store';

/**
 * The slice processing of the current track: one group for each processor. The check box in
 * the title of a group switches the processor on or off. A processor that is off keeps its
 * values, and its fields are gray. Preview and export use these settings. The tooltip of a
 * group tells what the processor does; its check box has a tooltip of its own.
 */
const { t } = useI18n();
const editor = useEditorStore();
const fadeEnabled = computed({
  get: () => editor.fadeoutEnabled,
  set: (value: boolean) => editor.setFadeoutEnabled(value),
});
const fade = computed({
  get: () => editor.doc.fadeoutMs,
  set: (value: number | undefined) => {
    if (value !== undefined) editor.setDocumentOptions({ fadeoutMs: value });
  },
});
const gateEnabled = computed({
  get: () => editor.noisegateEnabled,
  set: (value: boolean) => editor.setNoisegateEnabled(value),
});
const gate = computed({
  get: () => editor.doc.noisegateDb,
  set: (value: number | undefined) => {
    if (value !== undefined) editor.setDocumentOptions({ noisegateDb: value });
  },
});
</script>

<template>
  <section
    class="processing-panel"
    :aria-label="t('chrome.tabProcessing')"
    data-testid="processing-panel"
  >
    <fieldset
      class="processor"
      :class="{ 'is-off': !fadeEnabled }"
      :title="t('tips.fade')"
      data-processor="fade"
    >
      <legend>
        <el-checkbox
          v-model="fadeEnabled"
          :title="t('tips.fadeEnabled')"
          >{{ t('chrome.fadeCheckbox') }}</el-checkbox
        >
      </legend>
      <el-form
        label-position="left"
        label-width="auto"
        size="small"
      >
        <el-form-item :label="t('chrome.fadeLength')"
          ><NumberField
            v-model="fade"
            :min="FIELD_RANGES.fadeoutMs.min"
            :max="FIELD_RANGES.fadeoutMs.max"
            :precision="0"
            :disabled="!fadeEnabled"
            :aria-label="t('chrome.fadeLength')"
        /></el-form-item>
      </el-form>
    </fieldset>
    <fieldset
      class="processor"
      :class="{ 'is-off': !gateEnabled }"
      :title="t('tips.gate')"
      data-processor="gate"
    >
      <legend>
        <el-checkbox
          v-model="gateEnabled"
          :title="t('tips.gateEnabled')"
          >{{ t('chrome.gateCheckbox') }}</el-checkbox
        >
      </legend>
      <el-form
        label-position="left"
        label-width="auto"
        size="small"
      >
        <el-form-item :label="t('chrome.gateLevel')"
          ><NumberField
            v-model="gate"
            :min="FIELD_RANGES.noisegateDb.min"
            :max="FIELD_RANGES.noisegateDb.max"
            :step="1"
            :disabled="!gateEnabled"
            :aria-label="t('chrome.gateLevel')"
        /></el-form-item>
      </el-form>
    </fieldset>
  </section>
</template>

<style scoped>
.processing-panel {
  display: grid;
  gap: 12px;
}
/* A group of one processor: its switch is in the title on the border. */
.processor {
  min-width: 0;
  margin: 0;
  padding: 4px 12px 0;
  border: 1px solid var(--el-border-color);
  border-radius: var(--el-border-radius-base);
}
.processor legend {
  padding: 0 4px;
}
.processor :deep(.el-form-item) {
  margin-bottom: 12px;
}
.processor.is-off :deep(.el-form-item__label) {
  color: var(--el-text-color-disabled);
}
</style>
