<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ElButton,
  ElCheckbox,
  ElForm,
  ElFormItem,
  ElOption,
  ElOptionGroup,
  ElSegmented,
  ElSelect,
} from 'element-plus';
import { useI18n } from 'vue-i18n';
import {
  APP_COMMANDS,
  COMMAND_GROUPS,
  commandGroup,
  commandLabel,
  commandOnPlatform,
  commandPlatform,
} from '../commands/commands';
import {
  CONTROLS,
  TOOLBAR_CONTROLS,
  TOOLBAR_DISPLAYS,
  TOOLBAR_IDS,
  rowItems,
  toolbarCommand,
  toolbarControl,
  toolbarItem,
  toolbarRows,
  useToolbarLayout,
  type ToolbarId,
  type ToolbarItem,
  type ToolbarRow,
} from '../commands/toolbars';
import { getPlatform } from '../platform';
import AppIcon from '../ui/AppIcon.vue';

/**
 * The toolbar settings: what the buttons show, and the items of each toolbar in their order.
 * A line before an item separates two groups of items. Changes apply at once.
 */
const { t } = useI18n();
const toolbars = useToolbarLayout();
const platform = commandPlatform(getPlatform().kind);
const DISPLAY_LABELS = {
  icons: 'toolbar.displayIcons',
  'icons-text': 'toolbar.displayIconsText',
  text: 'toolbar.displayText',
} as const;
/** The toolbar that the list shows. */
const chosen = ref<ToolbarId>('edit');
const bar = computed(() => toolbars.layout.bars.find((item) => item.id === chosen.value));
const rows = computed(() => toolbarRows(bar.value?.items ?? []));

function label(item: ToolbarItem): string {
  return t(toolbarControl(item) ? TOOLBAR_CONTROLS[item].label : commandLabel(item));
}
function setDisplay(value: unknown): void {
  const display = TOOLBAR_DISPLAYS.find((mode) => mode === value);
  if (display) toolbars.setDisplay(display);
}
function setBar(value: unknown): void {
  const id = TOOLBAR_IDS.find((item) => item === value);
  if (id) chosen.value = id;
}
function change(next: readonly ToolbarRow[]): void {
  toolbars.setItems(chosen.value, rowItems(next));
}
function setLine(index: number, lineBefore: boolean): void {
  change(rows.value.map((row, position) => (position === index ? { ...row, lineBefore } : row)));
}
/** Moves an item up or down; its line before it moves with it. */
function move(index: number, step: -1 | 1): void {
  const next = [...rows.value];
  const [row] = next.splice(index, 1);
  if (row) next.splice(index + step, 0, row);
  change(next);
}
function remove(index: number): void {
  change(rows.value.filter((_, position) => position !== index));
}
/** The items that the toolbar does not have, in the groups of the help. */
const choices = computed(() =>
  COMMAND_GROUPS.map((group) => ({
    group,
    items: [
      ...CONTROLS.filter((control) => TOOLBAR_CONTROLS[control].group === group),
      ...APP_COMMANDS.filter(
        (command) =>
          toolbarCommand(command) &&
          commandGroup(command) === group &&
          commandOnPlatform(command, platform),
      ),
    ].filter((item) => !rows.value.some((row) => row.item === item)),
  })).filter((choice) => choice.items.length > 0),
);
/** The list that adds an item shows its placeholder again after each choice. */
const NO_CHOICE = '';
function add(value: unknown): void {
  if (toolbarItem(value)) change([...rows.value, { item: value, lineBefore: false }]);
}
</script>

<template>
  <div class="toolbar-settings">
    <p>{{ t('toolbar.settingsHint') }}</p>
    <ElForm
      label-position="left"
      label-width="auto"
    >
      <ElFormItem :label="t('toolbar.display')">
        <ElSegmented
          class="toolbar-display"
          :model-value="toolbars.layout.display"
          :options="
            TOOLBAR_DISPLAYS.map((mode) => ({ value: mode, label: t(DISPLAY_LABELS[mode]) }))
          "
          @update:model-value="setDisplay"
        />
      </ElFormItem>
      <ElFormItem :label="t('toolbar.bar')">
        <div class="toolbar-choice">
          <ElSelect
            class="toolbar-choice-list"
            :model-value="chosen"
            :aria-label="t('toolbar.bar')"
            @update:model-value="setBar"
          >
            <ElOption
              v-for="id in TOOLBAR_IDS"
              :key="id"
              :value="id"
              :label="t(`toolbar.${id}`)"
            />
          </ElSelect>
          <ElCheckbox
            :model-value="bar?.visible ?? false"
            @update:model-value="(value) => toolbars.setVisible(chosen, value === true)"
            >{{ t('toolbar.show') }}</ElCheckbox
          >
        </div>
      </ElFormItem>
    </ElForm>
    <ol
      class="toolbar-rows"
      data-gamepad-scroll
      :aria-label="t(`toolbar.${chosen}`)"
    >
      <li
        v-for="(row, index) in rows"
        :key="row.item"
        :data-item="row.item"
      >
        <span class="toolbar-row-label">{{ label(row.item) }}</span>
        <ElCheckbox
          v-if="index > 0"
          :model-value="row.lineBefore"
          @update:model-value="(value) => setLine(index, value === true)"
          >{{ t('toolbar.group') }}</ElCheckbox
        >
        <span class="toolbar-row-buttons">
          <ElButton
            size="small"
            :disabled="index === 0"
            :aria-label="`${t('toolbar.moveUp')}: ${label(row.item)}`"
            :title="t('toolbar.moveUp')"
            @click="move(index, -1)"
            ><AppIcon name="chevron-up"
          /></ElButton>
          <ElButton
            size="small"
            :disabled="index === rows.length - 1"
            :aria-label="`${t('toolbar.moveDown')}: ${label(row.item)}`"
            :title="t('toolbar.moveDown')"
            @click="move(index, 1)"
            ><AppIcon name="chevron"
          /></ElButton>
          <ElButton
            size="small"
            :aria-label="`${t('toolbar.remove')}: ${label(row.item)}`"
            :title="t('toolbar.remove')"
            @click="remove(index)"
            ><AppIcon name="close"
          /></ElButton>
        </span>
      </li>
    </ol>
    <p v-if="!rows.length">{{ t('toolbar.empty') }}</p>
    <div class="toolbar-settings-actions">
      <ElSelect
        class="toolbar-add"
        :model-value="NO_CHOICE"
        :placeholder="t('toolbar.addItem')"
        :aria-label="t('toolbar.addItem')"
        filterable
        @update:model-value="add"
      >
        <ElOptionGroup
          v-for="choice in choices"
          :key="choice.group"
          :label="t(`help.groups.${choice.group}`)"
        >
          <ElOption
            v-for="item in choice.items"
            :key="item"
            :value="item"
            :label="label(item)"
          />
        </ElOptionGroup>
      </ElSelect>
      <ElButton @click="toolbars.reset()">{{ t('menu.resetToolbars') }}</ElButton>
    </div>
  </div>
</template>

<style scoped>
.toolbar-choice {
  display: flex;
  align-items: center;
  gap: 12px;
}
.toolbar-choice-list {
  width: 180px;
}
.toolbar-rows {
  max-height: 40vh;
  margin: 0;
  padding: 0 8px 0 0;
  overflow-y: auto;
  list-style: none;
}
.toolbar-rows li {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 32px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.toolbar-row-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.toolbar-row-buttons {
  display: inline-flex;
  flex: none;
}
/* The three buttons of a row stay close together. */
.toolbar-row-buttons .el-button + .el-button {
  margin-left: 4px;
}
.toolbar-row-buttons .app-icon {
  width: 14px;
  height: 14px;
}
.toolbar-settings-actions {
  display: flex;
  gap: 12px;
  margin-top: 12px;
}
.toolbar-add {
  width: 260px;
}
</style>
