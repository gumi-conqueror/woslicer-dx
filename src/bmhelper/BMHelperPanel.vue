<script setup lang="ts">
import { computed, reactive, ref, shallowRef, watch } from 'vue';
import { errorMessage } from '../core/messages';
import { formatId } from '../core/formats/numbering';
import { useI18n } from 'vue-i18n';
import {
  ElAlert,
  ElButton,
  ElCheckbox,
  ElCheckboxGroup,
  ElDialog,
  ElForm,
  ElFormItem,
  ElInput,
  ElOption,
  ElSelect,
} from 'element-plus';
import type { OpenedFile } from '../platform/contracts';
import NumberField from '../ui/NumberField.vue';
import { useWorkspace } from '../workspace/workspace';
import {
  SORT_TYPES,
  bmsSequenceClipboard,
  cutPositionsClipboard,
  defaultDivisionSetting,
  wavDefinitionText,
} from '../core/bmhelper';
import type { SmfTrackInfo } from '../core/formats/smf';
import { useEditorActions } from '../slicing/editor-actions';
import { useBmhelperStore } from './store';
import PianoRoll from './PianoRoll.vue';

const actions = useEditorActions();
const { t } = useI18n();
const store = useBmhelperStore();
const divisionName = ref('');
watch(
  () => store.selectedDivision,
  (division) => {
    divisionName.value = division?.name ?? '';
  },
  { immediate: true },
);
// The workspace service is injected once by the app shell and stays stable
// across panel remounts, so in-flight dialog actions keep one platform identity.
const platform = useWorkspace().platform;
// Shared async state: every action funnels through one busy flag and one error message.
const busy = ref(false);
const error = ref('');
const warning = ref('');
// Both dialogs stay in this panel by decision: settingsOpen serves MIDI import and
// new divisions alike, definitionsOpen shows the definition text; pending holds the
// imported file until the settings dialog is confirmed or closed.
const settingsOpen = ref(false);
const definitionsOpen = ref(false);
const pending = shallowRef<OpenedFile | null>(null);
const tracks = ref<SmfTrackInfo[]>([]);
const track = ref(0);
const channels = ref<number[]>(Array.from({ length: 16 }, (_, index) => index));
const filename = ref('');
const startNumber = ref('01');
// Definition text for the selected division, shown in the definitions dialog.
const definitionText = computed(() =>
  store.selectedDivision ? wavDefinitionText(store.selectedDivision, filename.value) : '',
);
// Definition numbers of the selected division as two-digit base-36 texts.
const selectedDefinitionNumbers = computed(() =>
  (store.selectedDivision?.definitions ?? []).map((definition) => formatId(definition.zz)),
);
// Numeric dialog fields iterated in the settings grid, each with its step size.
// All are beat-level except velocityThreshold, which counts notes.
const numericSettings = [
  { field: 'headMargin', key: 'bmhHeadMargin', step: 0.125 },
  { field: 'minInterval', key: 'bmhMinInterval', step: 0.125 },
  { field: 'gateThreshold', key: 'bmhGateThreshold', step: 0.125 },
  { field: 'velocityThreshold', key: 'bmhVelThreshold', step: 1 },
  { field: 'mlThreshold', key: 'bmhMlThreshold', step: 0.125 },
] as const;
// Shared action wrapper: re-entrancy guard, error capture, busy release in finally.
// `failure` is the status text that names the action when it fails.
type Failure =
  | 'bmhOpenFailed'
  | 'bmhSaveFailed'
  | 'bmhDivisionFailed'
  | 'bmhEditFailed'
  | 'bmhCopyFailed'
  | 'exportFailed';
async function run(failure: Failure, action: () => void | Promise<void>): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  warning.value = '';
  try {
    await action();
  } catch (cause: unknown) {
    error.value = t(`status.${failure}`, { message: errorMessage(cause) });
  } finally {
    busy.value = false;
  }
}
// Reference TPQN used only to turn the original dialog's tick defaults into
// the beat-level values shown in the settings dialog (create() re-multiplies
// with the project's own quantize). Unrelated to the BMH clipboard's 48 units
// per quarter or the 0..1295 ZZ id range.
const DEFAULT_SETTINGS_TPQN = 480;
// The original defaults for the next division, expressed in beats.
function dialogDefaults() {
  const defaults = defaultDivisionSetting(
    `division ${(store.project?.divisions.length ?? 0) + 1}`,
    DEFAULT_SETTINGS_TPQN,
  );
  return {
    ...defaults,
    headMargin: defaults.headMargin / DEFAULT_SETTINGS_TPQN,
    minInterval: defaults.minInterval / DEFAULT_SETTINGS_TPQN,
    gateThreshold: defaults.gateThreshold / DEFAULT_SETTINGS_TPQN,
    mlThreshold: defaults.mlThreshold / DEFAULT_SETTINGS_TPQN,
    startDefinition: formatId(defaults.startDefinition),
  };
}
// Settings dialog draft. Its fields use three units: headMargin, minInterval,
// gateThreshold and mlThreshold are beat-level values, velocityThreshold is a
// plain note count, and startDefinition is base-36 number text. Beat values
// convert to ticks at the project quantize in create().
const settings = reactive(dialogDefaults());
// Both openers of the settings dialog reset the draft first.
function resetSettings(): void {
  Object.assign(settings, dialogDefaults());
}
// Import flow: pick a MIDI file, inspect its tracks, then open the settings dialog.
async function openMidi(): Promise<void> {
  await run('bmhOpenFailed', async () => {
    const file = await platform.openFile('midi');
    if (!file) return;
    const inspection = store.inspectMidi(file.bytes);
    pending.value = file;
    tracks.value = inspection.tracks;
    track.value = inspection.tracks.find((value) => value.noteCount > 0)?.index ?? 0;
    channels.value = Array.from({ length: 16 }, (_, index) => index);
    resetSettings();
    settingsOpen.value = true;
  });
}
// New-division flow: the same settings dialog without a pending MIDI file.
function newDivision(): void {
  pending.value = null;
  resetSettings();
  settingsOpen.value = true;
}
// Start definition text: one or two base-36 characters, parsed to a number.
function parseStart(value: string): number {
  if (!/^[0-9a-z]{1,2}$/i.test(value.trim())) throw new Error('invalid-start');
  return parseInt(value.trim(), 36);
}
// Confirm the settings dialog: validate fields in order, import the pending MIDI
// if present, then add the division; Math.trunc floors each beat-level value to
// whole ticks at the project quantize (velocityThreshold stays a plain count).
async function create(): Promise<void> {
  await run('bmhDivisionFailed', () => {
    const start = parseStart(settings.startDefinition);
    const name = settings.name.trim() || 'division';
    if (pending.value && !channels.value.length) throw new Error('no-notes');
    for (const { field } of numericSettings)
      if (!Number.isFinite(settings[field]) || settings[field] < 0)
        throw new Error('invalid-setting');
    if (pending.value)
      store.importMidi(
        pending.value.bytes,
        pending.value.name,
        track.value,
        new Set(channels.value),
      );
    const quantize = store.project?.source.quantize;
    if (!quantize) throw new Error('no-project');
    store.addDivision({
      ...settings,
      name,
      startDefinition: start,
      headMargin: Math.trunc(settings.headMargin * quantize),
      minInterval: Math.trunc(settings.minInterval * quantize),
      gateThreshold: Math.trunc(settings.gateThreshold * quantize),
      mlThreshold: Math.trunc(settings.mlThreshold * quantize),
      velocityThreshold: Math.trunc(settings.velocityThreshold),
    });
    settingsOpen.value = false;
    pending.value = null;
  });
}
// Project IO: open a saved .bmh file into the store.
async function openProject(): Promise<void> {
  await run('bmhOpenFailed', async () => {
    const file = await platform.openFile('bmh');
    if (file) store.openProject(file.bytes, file.name);
  });
}
// Cancelled saves leave the stored byte baseline unchanged.
async function saveProject(): Promise<void> {
  await run('bmhSaveFailed', async () => {
    await store.saveBmhProject((bytes, changes) => {
      if (changes.length)
        warning.value = t('status.bmhNameConverted', {
          names: changes
            .map(
              (change) => `${JSON.stringify(change.original)} → ${JSON.stringify(change.exported)}`,
            )
            .join('; '),
        });
      return platform.saveFile('bmh', `${store.name || 'project'}.bmh`, bytes);
    });
  });
}
// Export the selected division recording as a .mid file.
async function exportMidi(): Promise<void> {
  await run('exportFailed', async () => {
    await platform.saveFile(
      'midi',
      `${store.selectedDivision?.name ?? 'recording'}.mid`,
      store.exportMidiBytes(),
    );
  });
}
// Clipboard variants: cut positions, BMS sequence, or the definition text.
// The division/source guard runs for all three kinds, as before.
async function copy(kind: 'cuts' | 'bms' | 'definitions'): Promise<void> {
  await run('bmhCopyFailed', async () => {
    const division = store.selectedDivision;
    const source = store.project?.source;
    if (!division || !source) return;
    if (kind === 'cuts') await platform.writeClipboard(cutPositionsClipboard(division));
    else if (kind === 'bms') await platform.writeClipboard(bmsSequenceClipboard(division, source));
    else await platform.writeClipboard(definitionText.value);
  });
}
// Definitions dialog: seed the file-name draft with the current project name.
function showDefinitions(): void {
  filename.value = store.name;
  definitionsOpen.value = true;
}
</script>

<template>
  <section
    class="bmhelper"
    :aria-label="t('chrome.tabBmhelper')"
  >
    <!-- panel actions: open MIDI, open/save project, new division -->
    <div class="actions project-actions">
      <ElButton
        :disabled="busy"
        :title="t('tips.bmhOpen')"
        @click="openMidi"
        >{{ t('chrome.bmhOpen') }}</ElButton
      >
      <ElButton
        :disabled="busy"
        :title="t('tips.bmhOpenProject')"
        @click="openProject"
        >{{ t('chrome.bmhOpenProject') }}</ElButton
      >
      <ElButton
        :disabled="busy || !store.project"
        :title="t('tips.bmhSaveProject')"
        @click="saveProject"
        >{{ t('chrome.bmhSaveProject') }}</ElButton
      >
      <ElButton
        :disabled="busy || !store.project"
        :title="t('tips.bmhNewDivision')"
        @click="newDivision"
        >{{ t('chrome.bmhNewDivision') }}</ElButton
      >
    </div>
    <ElAlert
      v-if="error"
      :title="error"
      type="error"
      :closable="false"
      role="alert"
    />
    <ElAlert
      v-if="warning"
      :title="warning"
      type="warning"
      :closable="false"
      role="alert"
    />
    <!-- source summary and division selector -->
    <template v-if="store.project">
      <p>
        {{ t('chrome.bmhSourceLabel') }}: {{ store.name }} · {{ store.project.source.notes.length }}
        <span v-if="store.dirty">*</span>
      </p>
      <div class="actions division-actions">
        <ElSelect
          :model-value="store.selectedIndex"
          :aria-label="t('chrome.bmhNameLabel')"
          :title="t('tips.bmhDivision')"
          @change="store.selectDivision"
        >
          <ElOption
            v-for="(division, index) in store.project.divisions"
            :key="index"
            :label="division.name"
            :value="index"
          />
        </ElSelect>
        <ElButton
          :disabled="!store.selectedDivision || busy"
          :title="t('tips.bmhDelete')"
          @click="store.deleteDivision()"
          >{{ t('chrome.bmhDelete') }}</ElButton
        >
      </div>
      <!-- selected division: piano roll, export/apply/copy actions, transpose and start number -->
      <template v-if="store.selectedDivision">
        <label class="division-name">
          {{ t('chrome.bmhNameLabel') }}
          <ElInput
            v-model="divisionName"
            :aria-label="t('chrome.bmhNameLabel')"
            :disabled="busy"
            @change="(name: string) => run('bmhEditFailed', () => store.renameDivision(name))"
          />
        </label>
        <PianoRoll
          :notes="store.selectedDivision.recording"
          :quantize="store.selectedDivision.quantize"
        />
        <div class="actions recording-actions">
          <ElButton
            :disabled="busy"
            :title="t('tips.bmhExportMidi')"
            @click="exportMidi"
            >{{ t('chrome.bmhExportMidi') }}</ElButton
          >
          <ElButton
            :disabled="busy"
            :title="t('tips.bmhApply')"
            @click="actions.applyBmhelperCuts(store.cutTicks())"
            >{{ t('chrome.bmhApply') }}</ElButton
          >
          <ElButton
            :disabled="busy"
            :title="t('tips.bmhCopyCuts')"
            @click="copy('cuts')"
            >{{ t('chrome.bmhCopyCuts') }}</ElButton
          >
          <ElButton
            :disabled="busy"
            :title="t('tips.bmhCopyBms')"
            @click="copy('bms')"
            >{{ t('chrome.bmhCopyBms') }}</ElButton
          >
          <ElButton
            :title="t('tips.bmhDefs')"
            @click="showDefinitions"
            >{{ t('chrome.bmhCopyDefs') }}</ElButton
          >
        </div>
        <div class="actions transpose-actions">
          <ElButton
            aria-label="−1"
            :title="t('tips.bmhDown')"
            @click="store.transpose(-1)"
            >−1</ElButton
          >
          <ElButton
            aria-label="+1"
            :title="t('tips.bmhUp')"
            @click="store.transpose(1)"
            >+1</ElButton
          >
          <ElInput
            v-model="startNumber"
            maxlength="2"
            :aria-label="t('chrome.bmhStartNumber')"
            class="start-number"
          />
          <ElButton
            :title="t('tips.bmhStart')"
            @click="run('bmhEditFailed', () => store.setStart(parseStart(startNumber)))"
            >{{ t('chrome.bmhStartNumber') }}</ElButton
          >
          <span class="definitions">{{ selectedDefinitionNumbers.join(' · ') }}</span>
        </div>
      </template>
    </template>
    <!-- division settings dialog: track/channel picking while a MIDI import is pending, plain defaults for a new division -->
    <ElDialog
      v-model="settingsOpen"
      :title="t('chrome.bmhNewDivision')"
      width="min(620px, 95vw)"
      :close-on-click-modal="false"
      append-to-body
      destroy-on-close
      @closed="pending = null"
    >
      <ElForm
        label-position="top"
        @submit.prevent="create"
      >
        <template v-if="pending">
          <ElFormItem
            label="MIDI"
            :title="t('tips.bmhMidiTrack')"
            ><ElSelect v-model="track"
              ><ElOption
                v-for="item in tracks"
                :key="item.index"
                :value="item.index"
                :label="`${item.index + 1}: ${item.name} (${item.noteCount})`"
                :disabled="!item.noteCount" /></ElSelect
          ></ElFormItem>
          <ElCheckboxGroup
            v-model="channels"
            aria-label="MIDI channels"
            :title="t('tips.bmhChannels')"
            ><ElCheckbox
              v-for="channel in 16"
              :key="channel"
              :value="channel - 1"
              >{{ channel }}</ElCheckbox
            ></ElCheckboxGroup
          >
        </template>
        <ElFormItem :label="t('chrome.bmhNameLabel')"
          ><ElInput v-model="settings.name"
        /></ElFormItem>
        <ElCheckbox
          v-model="settings.srcCopy"
          :title="t('tips.bmhSrcCopy')"
          >{{ t('chrome.bmhSrcCopy') }}</ElCheckbox
        >
        <div class="settings-grid">
          <ElFormItem
            v-for="item in numericSettings"
            :key="item.field"
            :label="t(`chrome.${item.key}`)"
            :title="t(`tips.${item.key}`)"
            ><NumberField
              v-model="settings[item.field]"
              :min="0"
              :step="item.step"
          /></ElFormItem>
          <ElFormItem
            :label="t('chrome.bmhSortLabel')"
            :title="t('tips.bmhSort')"
            ><ElSelect v-model="settings.sortType"
              ><ElOption
                v-for="sort in SORT_TYPES"
                :key="sort"
                :value="sort"
                :label="sort === 'none' ? t('chrome.bmhSortNone') : sort" /></ElSelect
          ></ElFormItem>
          <ElFormItem
            :label="t('chrome.bmhStartDefinitionLabel')"
            :title="t('tips.bmhStartDefinition')"
            ><ElInput
              v-model="settings.startDefinition"
              maxlength="2"
          /></ElFormItem>
        </div>
        <ElCheckbox
          v-model="settings.zzDefinition"
          :title="t('tips.bmhZz')"
          >{{ t('chrome.bmhZzDefinition') }}</ElCheckbox
        >
        <ElCheckbox
          v-model="settings.mlDefinition"
          :title="t('tips.bmhMl')"
          >{{ t('chrome.bmhMlDefinition') }}</ElCheckbox
        >
        <ElAlert
          v-if="error"
          :title="error"
          type="error"
          :closable="false"
        />
      </ElForm>
      <template #footer
        ><ElButton @click="settingsOpen = false">{{ t('chrome.closeCancel') }}</ElButton
        ><ElButton
          type="primary"
          :loading="busy"
          @click="create"
          >{{ t('chrome.bmhOk') }}</ElButton
        ></template
      >
    </ElDialog>
    <!-- definitions dialog: file-name draft and read-only definition text -->
    <ElDialog
      v-model="definitionsOpen"
      :title="t('chrome.bmhDefsTitle')"
      width="min(620px, 95vw)"
      append-to-body
    >
      <ElFormItem :label="t('chrome.bmhFileNameLabel')"><ElInput v-model="filename" /></ElFormItem>
      <ElInput
        :model-value="definitionText"
        type="textarea"
        :rows="12"
        readonly
      />
      <template #footer
        ><ElButton @click="definitionsOpen = false">{{ t('chrome.close') }}</ElButton
        ><ElButton
          :loading="busy"
          @click="copy('definitions')"
          >{{ t('chrome.copy') }}</ElButton
        ></template
      >
    </ElDialog>
  </section>
</template>
<style scoped>
/* Panel layout: one grid column with even gaps. */
.bmhelper {
  display: grid;
  gap: 12px;
  padding: 12px;
  min-width: 0;
}

/* Action rows: wrapping flex rows; resets Element Plus adjacent-button margins
   and fixes the division select width. */
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.actions :deep(.el-select) {
  width: 240px;
}

/* Start-number input and inline definition text on the transpose row. */
.start-number {
  width: 72px;
}

.definitions {
  overflow-wrap: anywhere;
  font-family: var(--wos-font-mono);
}

/* Settings dialog: two-column grid of numeric and select fields. */
.settings-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
</style>
