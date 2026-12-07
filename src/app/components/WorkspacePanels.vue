<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef } from 'vue';
import { useResizeObserver } from '@vueuse/core';
import { useI18n } from 'vue-i18n';
import MarkerList from '../../slicing/MarkerList.vue';
import ProcessingPanel from '../../slicing/ProcessingPanel.vue';
import DetectionPanel from '../../detection/DetectionPanel.vue';
import OutputPanel from '../../export/OutputPanel.vue';
import BMHelperPanel from '../../bmhelper/BMHelperPanel.vue';
import SourceInfo from './SourceInfo.vue';
import ControlsPanel from './ControlsPanel.vue';
import AppIcon from '../../ui/AppIcon.vue';
import { PANEL_IDS, type PanelId } from '../../ui/panels';
import { useUiPreferencesStore } from '../../ui/preferences';
import type { AppCommand } from '../../commands/commands';

// The commands of the panel buttons go to the app, which runs every command.
const emit = defineEmits<{ command: [id: AppCommand] }>();
const { t } = useI18n();
// The switch, title, tooltip and content of each side panel; src/ui/panels.ts has their
// order. `ownScroll` is for content that scrolls itself, such as a virtual list.
const PANELS = {
  source: {
    title: 'chrome.tabSource',
    tip: 'tips.panelSource',
    icon: 'wave',
    component: SourceInfo,
  },
  cuts: {
    title: 'chrome.tabCuts',
    tip: 'tips.panelCuts',
    icon: 'cuts',
    component: MarkerList,
    ownScroll: true,
  },
  detect: {
    title: 'chrome.bandDetect',
    tip: 'tips.panelDetect',
    icon: 'detect',
    component: DetectionPanel,
  },
  processing: {
    title: 'chrome.tabProcessing',
    tip: 'tips.panelProcessing',
    icon: 'sliders',
    component: ProcessingPanel,
  },
  output: {
    title: 'chrome.tabOutput',
    tip: 'tips.panelOutput',
    icon: 'output',
    component: OutputPanel,
  },
  bmhelper: {
    title: 'chrome.tabBmhelper',
    tip: 'tips.panelBmhelper',
    icon: 'notes',
    component: BMHelperPanel,
  },
  controls: {
    title: 'chrome.tabControls',
    tip: 'tips.panelControls',
    icon: 'help',
    component: ControlsPanel,
  },
} as const satisfies Record<PanelId, object>;
const panels = PANEL_IDS.map((id) => ({ id, ...PANELS[id] }));
// Oldest modules are on the left; new modules open beside the rail on the right. The open
// modules stay open after a new start.
const preferences = useUiPreferencesStore();
const enabled = computed({
  get: () => preferences.openPanels,
  set: (value: readonly PanelId[]) => preferences.setOpenPanels(value),
});
// Keep visited modules mounted so reopening preserves unfinished form input.
const visited = ref<PanelId[]>([...enabled.value]);
const dock = useTemplateRef<HTMLElement>('dock');
const container = computed(() => dock.value?.parentElement);
const renderedPanels = computed(() =>
  panels
    .filter((panel) => visited.value.includes(panel.id))
    .sort((a, b) => enabled.value.indexOf(a.id) - enabled.value.indexOf(b.id)),
);
// Use the workspace's full width, not the dock's current width. CSS owns module sizing: read
// the resolved flex basis, the width of a module before a very narrow window stretches it.
function fitPanels(): void {
  const host = container.value;
  const root = dock.value;
  const module = root?.querySelector<HTMLElement>('.workspace-module');
  const rail = root?.querySelector<HTMLElement>('.panel-switches');
  if (!host || !root || !module || !rail || host.clientWidth <= 0) return;
  const hostStyle = getComputedStyle(host);
  const dockStyle = getComputedStyle(root);
  const moduleWidth = parseFloat(getComputedStyle(module).flexBasis);
  // The rail is beside the modules, or a row under them in a very narrow window.
  const railWidth = dockStyle.flexDirection === 'row' ? rail.getBoundingClientRect().width : 0;
  const gap = hostStyle.display === 'grid' ? parseFloat(hostStyle.columnGap) : 0;
  const available =
    host.clientWidth -
    parseFloat(hostStyle.paddingLeft) -
    parseFloat(hostStyle.paddingRight) -
    parseFloat(dockStyle.borderLeftWidth) -
    parseFloat(dockStyle.borderRightWidth) -
    parseFloat(dockStyle.paddingLeft) -
    parseFloat(dockStyle.paddingRight) -
    railWidth -
    gap;
  const capacity = Math.max(1, Math.floor(available / moduleWidth));
  if (enabled.value.length > capacity) enabled.value = enabled.value.slice(-capacity);
}
useResizeObserver(container, fitPanels);
onMounted(fitPanels);
/** Opens a panel. An open panel stays open. */
function open(id: PanelId): void {
  if (enabled.value.includes(id)) return;
  enabled.value = [...enabled.value, id];
  if (!visited.value.includes(id)) visited.value.push(id);
  fitPanels();
}
function close(id: PanelId): void {
  enabled.value = enabled.value.filter((panel) => panel !== id);
}
function toggle(id: PanelId): void {
  if (enabled.value.includes(id)) close(id);
  else open(id);
}
</script>

<template>
  <aside
    ref="dock"
    class="side-panel"
    :class="{ 'is-collapsed': !enabled.length }"
  >
    <div class="panel-modules">
      <section
        v-for="panel in renderedPanels"
        v-show="enabled.includes(panel.id)"
        :id="`panel-${panel.id}`"
        :key="panel.id"
        class="workspace-module"
        :aria-labelledby="`panel-title-${panel.id}`"
      >
        <header class="panel-heading">
          <h2
            :id="`panel-title-${panel.id}`"
            class="panel-title"
          >
            {{ t(panel.title) }}
          </h2>
          <button
            class="panel-close"
            type="button"
            :aria-label="`${t('chrome.close')}: ${t(panel.title)}`"
            :title="t('chrome.close')"
            @click="close(panel.id)"
          >
            <AppIcon name="close" />
          </button>
        </header>
        <div
          class="panel-content"
          :class="{ 'own-scroll': 'ownScroll' in panel }"
        >
          <component
            :is="panel.component"
            @command="(id: AppCommand) => emit('command', id)"
          />
        </div>
      </section>
    </div>
    <div class="panel-switches">
      <button
        v-for="panel in panels"
        :key="panel.id"
        class="panel-switch"
        type="button"
        :aria-label="t(panel.title)"
        :title="t(panel.tip)"
        :aria-pressed="enabled.includes(panel.id)"
        :aria-controls="visited.includes(panel.id) ? `panel-${panel.id}` : undefined"
        @click="toggle(panel.id)"
      >
        <AppIcon :name="panel.icon" />
      </button>
    </div>
  </aside>
</template>

<style scoped>
.side-panel {
  display: flex;
  min-width: 0;
  min-height: 0;
  max-width: 100%;
  overflow: hidden;
  border: 1px solid var(--el-border-color);
  border-radius: var(--el-border-radius-base);
  background: var(--el-bg-color);
}
.panel-modules {
  display: flex;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.workspace-module {
  display: flex;
  flex-direction: column;
  flex: 0 0 clamp(280px, 24vw, 360px);
  width: clamp(280px, 24vw, 360px);
  min-height: 0;
  border-right: 1px solid var(--el-border-color);
}
.panel-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex: 0 0 36px;
  gap: 8px;
  padding: 0 8px 0 12px;
  border-bottom: 1px solid var(--el-border-color);
  background: var(--wos-panel-header);
}
.panel-title {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
}
.panel-close {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--el-border-radius-small);
  color: var(--el-text-color-secondary);
  background: transparent;
}
.panel-close:hover {
  background: var(--el-fill-color);
  color: var(--el-text-color-primary);
}
.panel-content {
  flex: 1;
  min-height: 0;
  padding: 12px;
  overflow: auto;
}
.own-scroll {
  overflow: hidden;
}
.panel-switches {
  flex: 0 0 46px;
  width: 46px;
  background: var(--wos-panel-header);
}
.panel-switch {
  display: grid;
  place-items: center;
  width: 46px;
  height: 48px;
  padding: 0;
  border: 0;
  border-right: 3px solid transparent;
  color: var(--el-text-color-secondary);
  background: transparent;
}
.panel-switch:hover {
  background: var(--el-fill-color);
}
.panel-switch[aria-pressed='true'] {
  border-right-color: var(--el-color-primary);
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}
/* Very narrow window: the panel is under the editor column, and the switches are a row under
   the panel. A closed panel takes only the row. An open panel takes at most half the height of
   the workspace and scrolls inside. Open modules share the width of the row. */
@media (max-width: 680px) {
  .side-panel {
    flex-direction: column;
    flex: none;
    max-height: 50%;
  }
  .panel-modules {
    flex: 1 1 auto;
  }
  .workspace-module {
    flex-grow: 1;
    flex-shrink: 1;
  }
  /* Closed modules come first (renderedPanels), so the last module is open or the panel is closed. */
  .workspace-module:last-child {
    border-right: 0;
  }
  .panel-switches {
    display: flex;
    flex: none;
    width: auto;
  }
  .side-panel:not(.is-collapsed) .panel-switches {
    border-top: 1px solid var(--el-border-color);
  }
  .panel-switch {
    flex: 1;
    width: auto;
    border-right: 0;
    border-top: 3px solid transparent;
  }
  .panel-switch[aria-pressed='true'] {
    border-top-color: var(--el-color-primary);
  }
}
</style>
