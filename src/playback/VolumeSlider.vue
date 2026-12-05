<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue';
import { ElSlider } from 'element-plus';
import { useWheelGesture } from '../ui/wheel-gesture';

/**
 * A volume slider. Dragging previews the level and commits it on release. The
 * mouse wheel moves it by `wheelStep` per notch and commits after the wheel
 * rests, so one wheel gesture is one undo step.
 */
const props = withDefaults(
  defineProps<{
    value: number;
    min?: number;
    max?: number;
    wheelStep: number;
    label: string;
    /** The tooltip; the label by default. */
    tip?: string;
    formatTooltip?: (value: number) => string;
  }>(),
  { min: 0, max: 100, tip: undefined, formatTooltip: undefined },
);
const emit = defineEmits<{ preview: [value: number | null]; commit: [value: number] }>();
// The draft is a slider position; the user of the slider converts units.
const draft = ref<number | null>(null);
const displayValue = computed(() => draft.value ?? props.value);
function onUpdate(value: number | number[]): void {
  if (typeof value === 'number' && Number.isFinite(value)) {
    draft.value = value;
    emit('preview', value);
  }
}
function commit(): void {
  const target = draft.value ?? props.value;
  draft.value = null;
  emit('commit', target);
  emit('preview', null);
}
function reset(): void {
  draft.value = null;
  emit('preview', null);
}
watch(() => props.value, reset);
onScopeDispose(reset);
const gesture = useWheelGesture(commit);
function wheel(event: WheelEvent): void {
  if (event.deltaY === 0) return;
  const next = displayValue.value + (event.deltaY < 0 ? props.wheelStep : -props.wheelStep);
  onUpdate(Math.max(props.min, Math.min(props.max, next)));
  gesture.notch();
}
defineExpose({ reset });
</script>
<template>
  <span
    class="volume-slider"
    @wheel.prevent="wheel"
  >
    <ElSlider
      :model-value="displayValue"
      :min="min"
      :max="max"
      :format-tooltip="formatTooltip"
      :aria-label="label"
      :title="tip ?? label"
      @update:model-value="onUpdate"
      @change="commit"
    />
  </span>
</template>
<style scoped>
.volume-slider {
  display: inline-flex;
  align-items: center;
}
.volume-slider :deep(.el-slider) {
  width: 100%;
}
</style>
