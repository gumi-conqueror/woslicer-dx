<script setup lang="ts">
import { computed } from 'vue';
import { ElButton, ElDescriptions, ElDescriptionsItem, ElEmpty } from 'element-plus';
import { useI18n } from 'vue-i18n';
import { useEditorStore } from '../../slicing/editor-store';
import { useWorkspace } from '../../workspace/workspace';
import NoAudioPicture from '../../ui/NoAudioPicture.vue';
import { useUiPreferencesStore } from '../../ui/preferences';
const editor = useEditorStore();
const workspace = useWorkspace();
const preferences = useUiPreferencesStore();
// The retro icons have a picture for the empty states; the 32 pixels are the size of its frames.
const retro = computed(() => preferences.resolvedAppIcon === 'retro');
// The file of a track that is off; null while the track is on or has no file.
const off = computed(() => (editor.track.enabled ? null : editor.track.media));
// Resolved missing-media descriptor; null while a source is loaded.
const missing = computed(() => (editor.source ? null : editor.track.media));
const { t } = useI18n();
const sourceFormat = computed(() => {
  const format = editor.source?.sourceFormat;
  if (!format) return '';
  switch (format.kind) {
    case 'pcm':
      return t('chrome.srcPcm', { bits: format.bits });
    case 'float':
      return t('chrome.srcFloat', { bits: format.bits });
    case 'encoded':
      return format.codec;
  }
});
// Length in seconds at fixed precision; "0" while no source is loaded.
const duration = computed(() =>
  editor.source ? (editor.source.length / editor.source.sampleRate).toFixed(3) : '0',
);
</script>
<template>
  <section
    :aria-label="t('chrome.tabSource')"
    class="source-info"
  >
    <!-- loaded source: file details table -->
    <ElDescriptions
      v-if="editor.source"
      :column="1"
      border
      size="small"
    >
      <ElDescriptionsItem :label="t('chrome.fileLabel')"
        ><span class="source-name">{{ editor.source.name }}</span></ElDescriptionsItem
      >
      <ElDescriptionsItem :label="t('chrome.formatLabel')"
        >{{ editor.source.sampleRate }} Hz ·
        {{
          t('chrome.srcFormat', { format: sourceFormat, channels: editor.source.channels })
        }}</ElDescriptionsItem
      >
      <ElDescriptionsItem :label="t('chrome.processingFormatLabel')"
        >Float32 / PCM 16-bit</ElDescriptionsItem
      >
      <ElDescriptionsItem :label="t('chrome.lengthLabel')">{{
        t('chrome.framesCount', { count: editor.source.length.toLocaleString() })
      }}</ElDescriptionsItem>
      <ElDescriptionsItem :label="t('chrome.durationLabel')">{{ duration }} s</ElDescriptionsItem>
    </ElDescriptions>
    <!-- a track that is off: switch-on entry -->
    <ElEmpty
      v-else-if="off"
      :description="t('chrome.trackOff', { name: off.name })"
      :image-size="retro ? 32 : 64"
    >
      <template
        v-if="retro"
        #image
        ><NoAudioPicture
      /></template>
      <ElButton
        type="primary"
        @click="workspace.switchTrack(editor.track.trackId, true)"
        >{{ t('chrome.switchTrackOn') }}</ElButton
      >
    </ElEmpty>
    <!-- missing media: relink entry -->
    <ElEmpty
      v-else-if="missing"
      :description="t('chrome.mediaMissing', { name: missing.name })"
      :image-size="retro ? 32 : 64"
    >
      <template
        v-if="retro"
        #image
        ><NoAudioPicture
      /></template>
      <ElButton
        type="primary"
        @click="workspace.relinkAudio"
        >{{ t('menu.relinkAudio') }}</ElButton
      >
    </ElEmpty>
    <!-- no media yet: drop-or-open hint -->
    <ElEmpty
      v-else
      :description="t('chrome.hintDropOrOpen')"
      :image-size="retro ? 32 : 64"
    >
      <template
        v-if="retro"
        #image
        ><NoAudioPicture
      /></template>
    </ElEmpty>
  </section>
</template>
<style scoped>
/* File names wrap instead of stretching the descriptions table. */
.source-name {
  overflow-wrap: anywhere;
}
</style>
