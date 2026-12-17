<script setup lang="ts">
import VolumeSlider from '../playback/VolumeSlider.vue';
import { formatDb, VOLUME_SLIDER_RANGE_DB } from '../core/volume';
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useEditorStore } from '../slicing/editor-store';
import { FIELD_RANGES } from '../project/schema';
import type { LoadingActivity } from '../workspace/workspace';
import AppIcon from '../ui/AppIcon.vue';
import TrackOverview from './TrackOverview.vue';
import { TOUCH_TRACK_INFO_HEIGHT, TRACK_BORDER_WIDTH, TRACK_INFO_HEIGHT } from './render';
const infoHeightCss = `${TRACK_INFO_HEIGHT}px`;
const touchInfoHeightCss = `${TOUCH_TRACK_INFO_HEIGHT}px`;
const borderWidthCss = `${TRACK_BORDER_WIDTH}px`;

const props = defineProps<{
  trackId: string;
  index: number;
  loading?: LoadingActivity | null;
  /** The number area is a handle that moves the track up or down the list. */
  reorderable?: boolean;
  /** The track that the handle is moving now. */
  reordering?: boolean;
}>();
const editor = useEditorStore();
const { t } = useI18n();
const track = computed(() => editor.document.tracks.find((item) => item.trackId === props.trackId));
const current = computed(() => editor.track.trackId === props.trackId);
const session = computed(() => editor.sessions.get(props.trackId));
// Loading without a target track belongs to the current track. While the user
// is still choosing a file (`opening`), nothing is loading yet.
const loading = computed(() =>
  props.loading &&
  props.loading.stage !== 'opening' &&
  (props.loading.trackId ?? editor.track.trackId) === props.trackId
    ? props.loading
    : null,
);
const name = computed(
  () => loading.value?.name ?? (track.value?.media ? track.value.name : t('chrome.emptyTitle')),
);
const renaming = computed(() => editor.renamingTrackId === props.trackId);
const draft = ref('');
const input = useTemplateRef<HTMLInputElement>('input');
// The rename command and a double click on the name open this field; fill and select the name.
watch(renaming, async (open) => {
  if (!open || !track.value) return;
  draft.value = track.value.name;
  await nextTick();
  input.value?.select();
});
function rename(): void {
  if (track.value?.media) editor.renamingTrackId = props.trackId;
}
const emit = defineEmits<{
  menu: [position: { x: number; y: number }];
  /** The power button asks to switch the track on or off; the workspace loads or releases its audio. */
  power: [enabled: boolean];
}>();
/** A right click makes the track current, then opens the track menu at the pointer. */
function openMenu(event: MouseEvent): void {
  if (!track.value) return;
  editor.selectTrack(props.trackId);
  emit('menu', { x: event.clientX, y: event.clientY });
}
/**
 * The track gain slider covers -60 dB to the gain limit in whole dB. A file
 * with a lower gain shows it at -60 dB until the slider moves.
 */
const TRACK_GAIN_MIN_DB = -VOLUME_SLIDER_RANGE_DB;
function commit(): void {
  if (!renaming.value) return;
  editor.renamingTrackId = null;
  editor.renameTrack(props.trackId, draft.value);
}
</script>

<template>
  <header
    class="track-header"
    data-hint-area="track"
    :data-track-id="trackId"
    :class="{ current, reordering, collapsed: track?.collapsed, off: track && !track.enabled }"
    :aria-current="current ? 'true' : undefined"
    @pointerdown="editor.selectTrack(trackId)"
    @contextmenu.prevent="openMenu"
  >
    <span
      class="track-number"
      :class="{ reorderable }"
      ><span class="track-index">{{ String(index + 1).padStart(2, '0') }}</span
      ><AppIcon
        v-if="reorderable"
        name="grip"
        class="track-grip"
    /></span>
    <div class="track-body">
      <div class="track-info">
        <button
          v-if="track"
          type="button"
          class="track-collapse"
          :aria-pressed="track.collapsed"
          :aria-label="t('chrome.collapseTrack')"
          :title="t('chrome.collapseTrack')"
          @pointerdown.stop
          @click="editor.setTrackCollapsed(trackId, !track.collapsed)"
        >
          <AppIcon name="chevron" />
        </button>
        <AppIcon
          name="wave"
          class="track-icon"
        />
        <input
          v-if="renaming"
          ref="input"
          v-model="draft"
          class="track-rename"
          :aria-label="t('chrome.trackName')"
          maxlength="512"
          @keydown.enter.prevent="commit"
          @keydown.esc.prevent="editor.renamingTrackId = null"
          @blur="commit"
        />
        <span
          v-else
          class="track-name"
          :title="t('chrome.renameTrack')"
          @dblclick="rename"
          >{{ name }}</span
        >
        <span
          v-if="!loading && session?.source"
          class="track-format"
          >{{ `${session.source.sampleRate / 1000} kHz · ${session.source.channels} ch` }}</span
        >
        <!-- The controls end the row, so they keep their place on every track. -->
        <span
          v-if="track"
          class="track-mix"
        >
          <VolumeSlider
            class="track-gain"
            :value="Math.max(TRACK_GAIN_MIN_DB, track?.gainDb ?? 0)"
            :min="TRACK_GAIN_MIN_DB"
            :max="FIELD_RANGES.gainDb.max"
            :wheel-step="1"
            :format-tooltip="formatDb"
            :label="t('chrome.trackGain')"
            :tip="t('tips.trackGain')"
            @pointerdown.stop
            @preview="(db) => editor.setTrackGainPreview(db === null ? null : { trackId, db })"
            @commit="(db) => editor.setTrackMix(trackId, { gainDb: db })"
          />
          <button
            type="button"
            class="track-toggle"
            :aria-pressed="track?.muted ?? false"
            :aria-label="t('chrome.muteTrack')"
            :title="t('tips.trackMute')"
            @pointerdown.stop
            @click="editor.setTrackMix(trackId, { muted: !track?.muted })"
          >
            M
          </button>
          <button
            type="button"
            class="track-toggle"
            :aria-pressed="track?.solo ?? false"
            :aria-label="t('chrome.soloTrack')"
            :title="t('tips.trackSolo')"
            @pointerdown.stop
            @click="editor.setTrackMix(trackId, { solo: !track?.solo })"
          >
            S
          </button>
          <!-- Last and apart from M and S: switching a track off by mistake unloads its audio. -->
          <button
            type="button"
            class="track-toggle track-power"
            :aria-pressed="track.enabled"
            :aria-label="t('chrome.trackEnabled')"
            :title="t('tips.trackEnabled')"
            @pointerdown.stop
            @click="emit('power', !track.enabled)"
          >
            <AppIcon name="power" />
          </button>
        </span>
      </div>
      <!-- A collapsed track keeps its overview while it loads: the overview shows the progress. -->
      <TrackOverview
        v-if="!track?.collapsed || loading"
        :track-id="trackId"
        :loading="loading"
      />
    </div>
  </header>
</template>

<style scoped>
/* An expanded row grows with the track list; TimelineEditor.vue owns the list height. */
.track-header {
  display: flex;
  flex: 1 0 auto;
  border-bottom: v-bind(borderWidthCss) solid var(--el-border-color);
  background: var(--wos-panel-header);
  font-size: 12px;
}
.track-header.collapsed {
  flex: none;
}
.track-header:not(.current) {
  opacity: 0.8;
}
.track-body {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}
.track-info {
  container: track-info / inline-size;
  display: flex;
  align-items: center;
  gap: 9px;
  height: v-bind(infoHeightCss);
  padding: 0 10px;
}
.track-number {
  display: grid;
  place-items: center;
  align-self: stretch;
  width: 34px;
  flex: none;
  border-left: 3px solid transparent;
  color: var(--el-text-color-secondary);
  font: 11px var(--wos-font-mono);
  user-select: none;
}
/* A reorderable number is a handle: the grip takes its place while the pointer is on it
   or the track moves. The track list keeps the move pointer during the drag. */
.track-number.reorderable {
  cursor: move;
  touch-action: none;
}
.track-number .track-grip {
  display: none;
  stroke-width: 3;
}
.track-number.reorderable:hover .track-index,
.reordering .track-index {
  display: none;
}
.track-number.reorderable:hover .track-grip,
.reordering .track-grip {
  display: block;
}
.reordering {
  outline: 1px dashed var(--el-color-primary);
  outline-offset: -1px;
}
.current .track-number {
  border-left-color: var(--el-color-primary);
  color: var(--el-color-primary);
}
.track-header .app-icon {
  width: 16px;
  color: var(--el-text-color-secondary);
}
/* The arrow points down while the overview shows and right while the row is collapsed. */
.track-collapse {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  margin-left: -6px;
  padding: 0;
  border: 0;
  border-radius: var(--el-border-radius-small);
  background: transparent;
}
.track-collapse:hover {
  background: var(--el-fill-color);
}
.track-collapse .app-icon {
  width: 14px;
  stroke-width: 2.5;
}
.collapsed .track-collapse .app-icon {
  rotate: -90deg;
}
.track-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.track-rename {
  flex: 1;
  min-width: 0;
  height: 22px;
  padding: 0 6px;
  border: 1px solid var(--el-color-primary);
  border-radius: var(--el-border-radius-small);
  background: var(--el-fill-color-blank);
  color: var(--el-text-color-primary);
}
.track-mix {
  display: inline-flex;
  gap: 2px;
}
.track-gain {
  width: 72px;
  padding: 0 6px;
}
.track-gain :deep(.el-slider__runway) {
  height: 4px;
}
.track-gain :deep(.el-slider__button) {
  width: 12px;
  height: 12px;
}
.track-toggle {
  width: 20px;
  height: 18px;
  padding: 0;
  border: 1px solid var(--el-border-color);
  border-radius: var(--el-border-radius-small);
  background: var(--el-fill-color-lighter);
  color: var(--el-text-color-secondary);
  font: 600 10px var(--wos-font-mono);
}
.track-toggle[aria-pressed='true'] {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary);
  color: var(--el-bg-color);
}
/* Most tracks are on, so the power symbol lights up without a filled button. */
.track-power {
  display: grid;
  place-items: center;
  margin-left: 6px;
}
.track-power[aria-pressed='true'] {
  border-color: var(--el-border-color);
  background: var(--el-fill-color-lighter);
  color: var(--el-color-primary);
}
.track-power .app-icon {
  width: 12px;
  height: 12px;
  stroke-width: 2.5;
  color: inherit;
}
/* A track that is off holds no audio: its name and overview fade. */
.off .track-name,
.off .track-overview-container {
  opacity: 0.5;
}
.track-format {
  color: var(--el-text-color-secondary);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
/* A narrow name line, as on a phone, keeps room for the name: the sample format, which the Source
   panel also shows, and the track icon hide. Below this width, the name of a touch screen row
   gets less than 100px beside them. */
@container track-info (max-width: 440px) {
  .track-format,
  .track-icon {
    display: none;
  }
}
/* Touch screens: a higher row with larger switches. Without a hover, the number of a track that
   can move shows its grip too. */
@media (pointer: coarse) {
  .track-info {
    height: v-bind(touchInfoHeightCss);
  }
  .track-collapse {
    width: 32px;
    height: 32px;
  }
  .track-toggle {
    width: 32px;
    height: 30px;
  }
  .track-gain :deep(.el-slider__button) {
    width: 18px;
    height: 18px;
  }
}
@media (hover: none) {
  .track-number.reorderable .track-grip {
    display: block;
  }
}
</style>
