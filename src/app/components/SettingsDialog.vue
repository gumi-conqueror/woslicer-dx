<script setup lang="ts">
import { ref } from 'vue';
import { ElDialog, ElForm, ElFormItem, ElSegmented, ElTabPane, ElTabs } from 'element-plus';
import { useI18n } from 'vue-i18n';
import { useUiPreferencesStore } from '../../ui/preferences';
import BindingList from '../../input/BindingList.vue';
import WheelSettingsPanel from '../../input/WheelSettingsPanel.vue';
import ToolbarSettingsPanel from '../../toolbars/ToolbarSettingsPanel.vue';

/**
 * Appearance, toolbars, key and controller bindings, and command wheels. Changes apply at
 * once. The language has its own menu in the title bar.
 */
const open = defineModel<boolean>({ required: true });
const { t } = useI18n();
const preferences = useUiPreferencesStore();
type SettingsTab = 'appearance' | 'toolbars' | 'keyboard' | 'gamepad' | 'wheel';
const tab = ref<SettingsTab>('appearance');
/** Opens the dialog at a tab, such as the toolbar tab for the command that customizes toolbars. */
function showTab(name: SettingsTab): void {
  tab.value = name;
  open.value = true;
}
defineExpose({ showTab });
/** The two binding tabs: the device of each list and the label of its tab. */
const BINDING_TABS = { keyboard: 'input.keyboard', gamepad: 'input.xbox' } as const;
</script>
<template>
  <ElDialog
    v-model="open"
    :title="t('chrome.settingsTitle')"
    width="min(820px, 95vw)"
    append-to-body
    destroy-on-close
  >
    <ElTabs v-model="tab">
      <ElTabPane
        :label="t('chrome.settingsAppearance')"
        name="appearance"
      >
        <ElForm
          label-position="left"
          label-width="auto"
        >
          <ElFormItem :label="t('chrome.titleTheme')">
            <ElSegmented
              class="settings-theme"
              :model-value="preferences.theme"
              :options="[
                { label: t('chrome.themeDark'), value: 'dark' },
                { label: t('chrome.themeLight'), value: 'light' },
                { label: t('chrome.themeClassic'), value: 'classic' },
              ]"
              @update:model-value="preferences.setTheme"
            />
          </ElFormItem>
          <ElFormItem :label="t('chrome.titleAppIcon')">
            <ElSegmented
              class="settings-app-icon"
              :model-value="preferences.appIcon"
              :options="[
                { label: t('chrome.appIconAuto'), value: 'auto' },
                { label: t('chrome.appIconStandard'), value: 'standard' },
                { label: t('chrome.appIconRetro'), value: 'retro' },
              ]"
              @update:model-value="preferences.setAppIcon"
            />
          </ElFormItem>
        </ElForm>
      </ElTabPane>
      <ElTabPane
        :label="t('chrome.settingsToolbars')"
        name="toolbars"
      >
        <ToolbarSettingsPanel />
      </ElTabPane>
      <ElTabPane
        v-for="(label, device) in BINDING_TABS"
        :key="device"
        :label="t(label)"
        :name="device"
      >
        <p>{{ t('chrome.inputSettingsHint') }}</p>
        <div
          class="settings-scroll"
          data-gamepad-scroll
        >
          <BindingList :device="device" />
        </div>
      </ElTabPane>
      <ElTabPane
        :label="t('input.wheel')"
        name="wheel"
      >
        <WheelSettingsPanel />
      </ElTabPane>
    </ElTabs>
  </ElDialog>
</template>
<style scoped>
.settings-scroll {
  max-height: 60vh;
  overflow-y: auto;
  padding-right: 8px;
}
</style>
