<script setup lang="ts">
import { computed, ref } from 'vue';
import { ElButton, ElDialog } from 'element-plus';
import { useI18n } from 'vue-i18n';
import {
  boundCommands,
  formatChords,
  gamepadControls,
  keyboardChords,
  shortcutLabel,
} from '../../input/bindings';
import { gamepadLabel, UI_NAVIGATION } from '../../input/gamepad';
import {
  COMMAND_GROUPS,
  commandGroup,
  commandLabel,
  RECORDING_SEEK_SECONDS,
} from '../../commands/commands';
import { APPLICATION_MENU } from '../../commands/menu';
import GamepadIcon from '../../input/GamepadIcon.vue';
import KeyCaps from '../../input/KeyCaps.vue';
import MouseIcon from '../../ui/MouseIcon.vue';
import { HINT_AREAS } from '../hint-areas';
import UninstallGuide from './UninstallGuide.vue';
import RecordingControls from '../../input/RecordingControls.vue';
import { recordingRows } from '../../input/recording-rows';
const open = defineModel<boolean>({ required: true });
const { t } = useI18n();
/** The guides: the device of each and the label of its button. */
const GUIDES = {
  keyboard: 'input.keyboard',
  gamepad: 'input.xbox',
  yuancon: 'input.yuancon',
} as const;
// This choice belongs to the guide. Actual input activity must never change it.
const guideDevice = ref<keyof typeof GUIDES>('keyboard');
// The guide stays mounted, so it reads the bindings again when the settings change them.
const editing = computed(() =>
  boundCommands('edit').map((command) => ({
    command,
    group: commandGroup(command),
    keyboard: keyboardChords(command),
    gamepad: gamepadControls(command),
  })),
);
const sections = computed(() =>
  COMMAND_GROUPS.map((group) => ({
    group,
    rows: editing.value.filter(
      (row) =>
        row.group === group &&
        (guideDevice.value === 'keyboard'
          ? row.keyboard.length
          : guideDevice.value === 'gamepad' && row.gamepad.length),
    ),
  })).filter((section) => section.rows.length),
);
const recording = computed(() => recordingRows(guideDevice.value));
</script>
<template>
  <ElDialog
    v-model="open"
    :title="t('menu.guide')"
    width="min(840px, 95vw)"
    append-to-body
    destroy-on-close
  >
    <div
      class="help-content"
      data-gamepad-scroll
    >
      <!-- LB and RB switch the guides, as they switch the tabs of other dialogs. -->
      <div
        class="guide-switch"
        role="group"
        :aria-label="t('input.guideChoice')"
        data-gamepad-tabs
      >
        <span>{{ t('input.guideChoice') }}</span>
        <ElButton
          v-for="(label, device) in GUIDES"
          :key="device"
          :aria-pressed="guideDevice === device"
          :type="guideDevice === device ? 'primary' : 'default'"
          @click="guideDevice = device"
          >{{ t(label) }}</ElButton
        >
      </div>
      <h3>{{ t('help.workflow') }}</h3>
      <p>{{ t('help.workflowBody') }}</p>
      <p>{{ t('help.audioFormats') }}</p>
      <h3>{{ t('help.workspace') }}</h3>
      <p>{{ t('help.workspaceBody') }}</p>
      <template v-if="guideDevice === 'keyboard'">
        <h3>{{ t('help.mouse') }}</h3>
        <section
          v-for="(area, name) in HINT_AREAS"
          :key="name"
        >
          <h4>{{ t(area.title) }}</h4>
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
          </dl>
        </section>
        <h3>{{ t('help.keyboard') }}</h3>
        <p>{{ t('help.keyboardScope') }}</p>
        <p>{{ t('input.altNavigation') }}</p>
        <div class="menu-keys">
          <span
            v-for="menu in APPLICATION_MENU"
            :key="menu.label"
            >{{ t(menu.label) }} <KeyCaps :keys="['Alt', menu.mnemonic.toUpperCase()]"
          /></span>
        </div>
        <h4>{{ t('input.wheel') }}</h4>
        <p>{{ t('input.wheelKeyboard', { key: formatChords(keyboardChords('open-wheel')) }) }}</p>
      </template>
      <template v-else-if="guideDevice === 'gamepad'">
        <h3>{{ t('input.xbox') }}</h3>
        <p>{{ t('input.gamepadScope') }}</p>
        <h4>{{ t('input.navigation') }}</h4>
        <p>{{ t('input.dialogNavigation') }}</p>
        <dl>
          <template
            v-for="item in UI_NAVIGATION"
            :key="item.action"
            ><dt>{{ t(item.label) }}</dt>
            <dd>
              <GamepadIcon
                v-for="control in item.controls"
                :key="control"
                :control="control"
              /></dd
          ></template>
        </dl>
        <h4>{{ t('input.wheel') }}</h4>
        <p>
          {{
            t('input.wheelGamepad', {
              control: gamepadControls('open-wheel').map(gamepadLabel).join(' / '),
            })
          }}
        </p>
      </template>
      <section
        v-for="section in sections"
        :key="section.group"
      >
        <h4>{{ t(`help.groups.${section.group}`) }}</h4>
        <dl>
          <template
            v-for="row in section.rows"
            :key="row.command"
          >
            <dt>{{ t(commandLabel(row.command)) }}</dt>
            <dd>
              <template v-if="guideDevice === 'gamepad'"
                ><GamepadIcon
                  v-for="control in row.gamepad"
                  :key="control"
                  :control="control"
              /></template>
              <KeyCaps
                v-else
                :chords="row.keyboard"
              />
            </dd>
          </template>
        </dl>
      </section>
      <!-- Recording mode: its own section after the editing controls, in the same rows. -->
      <section class="recording-guide">
        <h3>{{ t('recording.mode') }}</h3>
        <p>{{ t('recording.description', { seconds: RECORDING_SEEK_SECONDS }) }}</p>
        <dl>
          <template
            v-for="row in recording"
            :key="row.command"
          >
            <dt>{{ t(commandLabel(row.command)) }}</dt>
            <dd>
              <RecordingControls
                :row="row"
                :device="guideDevice"
              />
            </dd>
          </template>
        </dl>
        <p>{{ t('recording.keysHint') }}</p>
        <p v-if="guideDevice === 'gamepad'">{{ t('recording.stickHint') }}</p>
        <p v-if="guideDevice === 'yuancon'">{{ t('recording.yuanconHint') }}</p>
      </section>
      <h3 v-if="guideDevice === 'keyboard'">{{ t('chrome.calibrationTitle') }}</h3>
      <p v-if="guideDevice === 'keyboard'">
        {{ t('help.calibrationBody', { keys: shortcutLabel('place-marker') }) }}
      </p>
      <UninstallGuide />
    </div>
  </ElDialog>
</template>
<style scoped>
.help-content {
  max-height: 65vh;
  overflow-y: auto;
  padding-right: 12px;
  line-height: 1.65;
}
.guide-switch {
  position: sticky;
  top: 0;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 0;
  background: var(--el-bg-color);
  border-bottom: 1px solid var(--el-border-color);
}
.guide-switch .el-button {
  margin: 0;
}
.menu-keys {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
}
h3 {
  margin: 18px 0 6px;
  color: var(--el-text-color-primary);
}
h3:first-child {
  margin-top: 0;
}
h4 {
  margin: 16px 0 6px;
  color: var(--el-color-primary);
}
p {
  margin: 0 0 12px;
}
dl {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  margin: 0;
}
dt,
dd {
  margin: 0;
  padding: 5px 8px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
dd {
  text-align: right;
}
dl + p {
  margin-top: 12px;
}
</style>
