<script setup lang="ts">
import { computed, ref } from 'vue';
import { errorMessage } from '../../core/messages';
import { ElButton, ElDialog } from 'element-plus';
import { useI18n } from 'vue-i18n';
import { getPlatform } from '../../platform';
import { reportUrl } from '../../platform/about-links';
import { openTauriAboutLink } from '../../platform/tauri';
import { useUiPreferencesStore } from '../../ui/preferences';
import type { BuildIdentity } from '../../platform/contracts';
import { appDataFolders, openDataFolder, type AppDataFolder } from '../../platform/app-data';
import { useInputState } from '../../input/state';
import { useBindingOverrides } from '../../input/binding-overrides';
import { useWheelLayout } from '../../input/wheel-layout';
import { DEFAULT_WHEELS } from '../../input/wheel';
import { useEditorStore } from '../../slicing/editor-store';
import { decodedAudioBytes } from '../../audio/audio-client';
import UninstallGuide from './UninstallGuide.vue';
const open = defineModel<boolean>({ required: true });
const props = defineProps<{ identity: BuildIdentity | null }>();
const { t } = useI18n();
const platform = getPlatform();
const input = useInputState();
const bindings = useBindingOverrides();
const wheels = useWheelLayout();
const editor = useEditorStore();
const preferences = useUiPreferencesStore();
/** Builds without a repository have no report form, so they show no report button. */
const repositoryUrl = computed(() => props.identity?.repositoryUrl ?? null);
const folders = ref<AppDataFolder[]>([]);
const diagnostics = ref('');
const message = ref('');
async function run(action: () => Promise<void>): Promise<void> {
  message.value = '';
  try {
    await action();
  } catch (error: unknown) {
    message.value = errorMessage(error);
  }
}
const mib = (bytes: number) => Math.round((bytes / 2 ** 20) * 10) / 10;
/** The used script heap, where the browser reports it: Chromium and WebView2 do. */
function scriptHeapBytes(): number | null {
  const memory: unknown = Reflect.get(performance, 'memory');
  return typeof memory === 'object' &&
    memory !== null &&
    'usedJSHeapSize' in memory &&
    typeof memory.usedJSHeapSize === 'number'
    ? memory.usedJSHeapSize
    : null;
}
/** Every track keeps its decoded audio in memory; this is what each one holds. */
function memoryUse() {
  const tracks = editor.document.tracks.flatMap((track, index) => {
    const session = editor.sessions.get(track.trackId);
    return session?.source && session.peaks
      ? [{ track: index + 1, bytes: decodedAudioBytes(session.source, session.peaks) }]
      : [];
  });
  const heap = scriptHeapBytes();
  return {
    decodedAudioMiB: mib(tracks.reduce((sum, track) => sum + track.bytes, 0)),
    tracks: tracks.map(({ track, bytes }) => ({ track, MiB: mib(bytes) })),
    scriptHeapMiB: heap === null ? null : mib(heap),
  };
}
async function refresh(): Promise<void> {
  diagnostics.value = JSON.stringify(
    {
      build: props.identity,
      platform: platform.kind,
      userAgent: navigator.userAgent,
      viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
      input: input.device,
      // Changed bindings explain input reports that do not match the guide.
      customBindings: Object.keys(bindings.overrides).length > 0,
      customWheels: wheels.wheels !== DEFAULT_WHEELS,
      gamepads: Array.from(navigator.getGamepads?.() ?? [])
        .filter((pad) => pad?.connected)
        .map((pad) => pad && { id: pad.id, mapping: pad.mapping }),
      memory: memoryUse(),
    },
    null,
    2,
  );
  folders.value = await appDataFolders();
}
async function copy(): Promise<void> {
  await platform.writeClipboard(diagnostics.value);
  message.value = t('support.copied');
}
/**
 * Copies the diagnostics, then opens the report form of the current language. The address
 * carries no user data; the user pastes the diagnostics into the form.
 */
async function report(): Promise<void> {
  const repository = repositoryUrl.value;
  if (repository === null) return;
  await platform.writeClipboard(diagnostics.value);
  const language = preferences.resolvedLanguage;
  if (platform.kind === 'tauri') await openTauriAboutLink(`report-${language}`);
  else window.open(reportUrl(repository, language), '_blank', 'noopener,noreferrer');
  message.value = t('support.reported');
}
</script>
<template>
  <ElDialog
    v-model="open"
    :title="t('menu.troubleshoot')"
    width="min(840px, 95vw)"
    append-to-body
    destroy-on-close
    @open="run(refresh)"
  >
    <div
      class="support-content"
      data-gamepad-scroll
    >
      <p>{{ t('support.intro') }}</p>
      <div class="support-actions">
        <ElButton @click="run(refresh)">{{ t('support.refresh') }}</ElButton
        ><ElButton @click="run(copy)">{{ t('support.copy') }}</ElButton
        ><ElButton
          v-if="repositoryUrl"
          type="primary"
          @click="run(report)"
          >{{ t('support.report') }}</ElButton
        >
      </div>
      <p role="status">{{ message }}</p>
      <pre tabindex="0">{{ diagnostics }}</pre>
      <template v-if="platform.kind === 'tauri'">
        <h3>{{ t('menu.openDataFolder') }}</h3>
        <div
          v-for="folder in folders"
          :key="folder.kind"
          class="data-folder"
        >
          <ElButton @click="run(() => openDataFolder(folder.kind))">{{
            t(`support.folder${folder.kind}`)
          }}</ElButton
          ><code>{{ folder.path }}</code>
        </div>
      </template>
      <h3>{{ t('support.audio') }}</h3>
      <p>{{ t('support.audioBody') }}</p>
      <h3>{{ t('input.gamepad') }}</h3>
      <p>{{ t('support.gamepadBody') }}</p>
      <h3>{{ t('support.recovery') }}</h3>
      <p>{{ t(platform.kind === 'tauri' ? 'support.recoveryDesktop' : 'support.recoveryWeb') }}</p>
      <UninstallGuide />
    </div>
  </ElDialog>
</template>
<style scoped>
.support-content {
  max-height: 65vh;
  overflow-y: auto;
  line-height: 1.65;
  padding-right: 12px;
}
.support-actions {
  display: flex;
  gap: 8px;
}
pre {
  padding: 12px;
  font-size: 11px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  background: var(--el-fill-color-light);
}
.data-folder {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 8px 0;
}
code {
  overflow-wrap: anywhere;
}
h3 {
  margin: 18px 0 6px;
  color: var(--el-text-color-primary);
}
p {
  margin: 0 0 10px;
}
</style>
