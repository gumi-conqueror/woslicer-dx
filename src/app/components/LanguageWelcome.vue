<script setup lang="ts">
import { ref } from 'vue';
import { ElButton, ElDialog, ElRadio, ElRadioGroup } from 'element-plus';
import AppIcon from '../../ui/AppIcon.vue';
import { DOC_LANG, LANGUAGES, LANGUAGE_LABELS, type Language } from '../../core/language';
import { useUiPreferencesStore } from '../../ui/preferences';

/**
 * The first start, with no saved preferences, asks for the language; the detected
 * language is selected. The text is English in every language and written here, not in
 * the translations, so it cannot drift. Escape keeps the selection, as OK does.
 */
const preferences = useUiPreferencesStore();
const choice = ref<Language>(preferences.resolvedLanguage);
function confirm(): void {
  preferences.confirmLanguage(choice.value);
}
</script>

<template>
  <ElDialog
    :model-value="preferences.languageChoiceNeeded"
    class="language-welcome"
    title="Language"
    width="300px"
    align-center
    append-to-body
    :show-close="false"
    :close-on-click-modal="false"
    @close="confirm"
  >
    <ElRadioGroup
      v-model="choice"
      class="language-choices"
      aria-label="Language"
    >
      <ElRadio
        v-for="language in LANGUAGES"
        :key="language"
        :value="language"
        :lang="DOC_LANG[language]"
        >{{ LANGUAGE_LABELS[language] }}</ElRadio
      >
    </ElRadioGroup>
    <p class="language-note">Change it later with <AppIcon name="globe" /> at the top right.</p>
    <template #footer>
      <ElButton
        type="primary"
        class="language-welcome-ok"
        @click="confirm"
        >OK</ElButton
      >
    </template>
  </ElDialog>
</template>

<style scoped>
.language-choices {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
}
.language-note {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 14px 0 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.language-note .app-icon {
  width: 14px;
  height: 14px;
}
</style>
