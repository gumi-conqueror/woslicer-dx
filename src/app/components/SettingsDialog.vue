<script setup lang="ts">
import { ref } from 'vue';
import {
  ElDialog,
  ElForm,
  ElFormItem,
  ElOption,
  ElSegmented,
  ElSelect,
  ElTabPane,
  ElTabs,
} from 'element-plus';
import { useI18n } from 'vue-i18n';
import { DOC_LANG, LANGUAGES, LANGUAGE_LABELS } from '../../core/language';
import { useUiPreferencesStore } from '../../ui/preferences';
import BindingList from '../../input/BindingList.vue';
import WheelSettingsPanel from '../../input/WheelSettingsPanel.vue';

/** Appearance, key and controller bindings, and command wheels. Changes apply at once. */
const open = defineModel<boolean>({ required: true });
const { t } = useI18n();
const preferences = useUiPreferencesStore();
const tab = ref<'appearance' | 'keyboard' | 'gamepad' | 'wheel'>('appearance');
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
          <ElFormItem :label="t('chrome.titleLanguage')">
            <ElSelect
              class="settings-language"
              :model-value="preferences.language"
              :aria-label="t('chrome.titleLanguage')"
              @update:model-value="preferences.setLanguage"
            >
              <ElOption
                value="auto"
                :label="t('chrome.languageAuto')"
              />
              <ElOption
                v-for="language in LANGUAGES"
                :key="language"
                :value="language"
                :label="LANGUAGE_LABELS[language]"
              >
                <span :lang="DOC_LANG[language]">{{ LANGUAGE_LABELS[language] }}</span>
              </ElOption>
            </ElSelect>
          </ElFormItem>
        </ElForm>
      </ElTabPane>
      <ElTabPane
        :label="t('input.keyboard')"
        name="keyboard"
      >
        <p>{{ t('chrome.inputSettingsHint') }}</p>
        <div
          class="settings-scroll"
          data-gamepad-scroll
        >
          <BindingList device="keyboard" />
        </div>
      </ElTabPane>
      <ElTabPane
        :label="t('input.xbox')"
        name="gamepad"
      >
        <p>{{ t('chrome.inputSettingsHint') }}</p>
        <div
          class="settings-scroll"
          data-gamepad-scroll
        >
          <BindingList device="gamepad" />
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
/* Fixed width so language names do not resize the form. */
.settings-language {
  width: 180px;
}
</style>
