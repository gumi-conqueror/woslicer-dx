<script setup lang="ts">
import {
  ElAlert,
  ElButton,
  ElDescriptions,
  ElDescriptionsItem,
  ElDialog,
  ElTag,
} from 'element-plus';
import { shallowRef } from 'vue';
import { useI18n } from 'vue-i18n';
import type { ChromeKey } from '../../core/messages';
import type { BuildIdentity } from '../../platform/contracts';
import { getPlatform } from '../../platform';
import { creditLinks, type AboutLink } from '../../platform/about-links';
import { openTauriAboutLink } from '../../platform/tauri';
import decoderNotices from '@gumi-conqueror/audio-decode/THIRD_PARTY_NOTICES.txt?raw';
defineProps<{ modelValue: boolean; identity: BuildIdentity | null }>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>();
// Build identity comes from the parent; closing flows through update:modelValue.
const { t } = useI18n();
const linkError = shallowRef(false);
const credits = {
  woslicer: { label: 'woslicer II/III — wosderge', description: 'aboutWoslicerCredit' },
  bmhelper: { label: 'Be-Music Helper — exclusion', description: 'aboutBmhelperCredit' },
  waveformPlaylist: {
    label: 'waveform-playlist — Naomi',
    description: 'aboutWaveformPlaylistCredit',
  },
  audioDecode: { label: 'audio-decode / Symphonia', description: 'aboutAudioDecodeCredit' },
} satisfies Record<keyof typeof creditLinks, { label: string; description: ChromeKey }>;

function openLink(event: MouseEvent, link: AboutLink): void {
  if (getPlatform().kind !== 'tauri') return;
  event.preventDefault();
  linkError.value = false;
  void openTauriAboutLink(link).catch(() => {
    linkError.value = true;
  });
}
</script>
<template>
  <ElDialog
    :model-value="modelValue"
    :title="t('menu.about')"
    width="min(560px, 95vw)"
    append-to-body
    @update:model-value="emit('update:modelValue', $event)"
  >
    <!-- build identity: name/version, dirty tag, commit and build time -->
    <template v-if="identity">
      <h2>{{ identity.name }} <small>v{{ identity.version }}</small></h2>
      <ElTag
        v-if="identity.dirty"
        type="warning"
        >{{ t('chrome.aboutDirtyLabel') }}</ElTag
      >
      <ElDescriptions
        :column="1"
        border
        class="build-details"
      >
        <ElDescriptionsItem :label="t('chrome.aboutCommitLabel')"
          ><code>{{ identity.commit }}</code></ElDescriptionsItem
        >
        <ElDescriptionsItem :label="t('chrome.aboutDateLabel')"
          ><time :datetime="identity.builtAt">{{ identity.builtAt }}</time></ElDescriptionsItem
        >
      </ElDescriptions>
      <p>
        <a
          v-if="identity.repositoryUrl"
          :href="identity.repositoryUrl"
          target="_blank"
          rel="noopener noreferrer"
          @click="openLink($event, 'project')"
          >{{ t('chrome.aboutProjectLink') }}</a
        >
        <span v-else>{{ t('chrome.aboutProjectUnavailable') }}</span>
      </p>
    </template>
    <h3>{{ t('chrome.aboutCredits') }}</h3>
    <ul class="credits">
      <li
        v-for="(credit, id) in credits"
        :key="id"
      >
        <a
          :href="creditLinks[id]"
          target="_blank"
          rel="noopener noreferrer"
          @click="openLink($event, id)"
          >{{ credit.label }}</a
        ><br />{{ t(`chrome.${credit.description}`) }}
      </li>
    </ul>
    <details class="decoder-licenses">
      <summary>{{ t('chrome.decoderLicenses') }}</summary>
      <pre
        tabindex="0"
        data-gamepad-scroll
        >{{ decoderNotices }}</pre>
    </details>
    <p class="link-note">{{ t('chrome.aboutExternalLinks') }}</p>
    <ElAlert
      v-if="linkError"
      :title="t('chrome.aboutLinkFailed')"
      type="error"
      :closable="false"
    />
    <!-- footer close button -->
    <template #footer
      ><ElButton @click="emit('update:modelValue', false)">{{
        t('chrome.close')
      }}</ElButton></template
    >
  </ElDialog>
</template>
<style scoped>
/* Spacing between the heading and the details table. */
.build-details {
  margin-top: 16px;
}

/* The commit and the build time are in the monospace font, as the license texts are. Long
   values wrap instead of overflowing the dialog. */
code,
time {
  overflow-wrap: anywhere;
}
time {
  font-family: var(--wos-font-mono);
}

/* Tightened heading; the version suffix stays unbolded. */
h2 {
  margin-top: 0;
}
small {
  font-weight: normal;
}
.credits {
  padding-left: 20px;
}
.credits li + li {
  margin-top: 12px;
}
a {
  color: var(--el-color-primary);
  text-decoration: underline;
}
.link-note {
  color: var(--el-text-color-secondary);
}
/* The license texts are plain text in lines of up to 80 characters. At 11px in the monospace
   font, such a line fits the width of the dialog. */
.decoder-licenses pre {
  max-height: 180px;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 11px;
}
</style>
