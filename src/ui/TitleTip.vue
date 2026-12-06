<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useTemplateRef } from 'vue';
import { useEventListener } from '@vueuse/core';
import { useZIndex } from 'element-plus';

/*
 * The tooltip of each `title` attribute. The browser draws its own tooltip in the system font,
 * which shows Chinese, Japanese and Korean text with the glyphs of the system language. This
 * layer shows the title in the UI font instead. While the mouse pointer is on an element, the
 * layer holds the title of the element and leaves an empty title, so the browser shows no
 * tooltip. Without a title, the browser can show a tooltip of its own, such as the message of a
 * field with an invalid value. The element gets its title back when the pointer leaves it.
 */
/** The tooltip delay of Windows. */
const DELAY_MS = 500;
/** The tooltip starts below the mouse pointer, as the tooltip of the system does. */
const POINTER_HEIGHT = 20;
/** The smallest distance between the tooltip and the edges of the window. */
const MARGIN = 4;

const { nextZIndex } = useZIndex();
const tip = useTemplateRef<HTMLElement>('tip');
const text = ref('');
const visible = ref(false);
const position = ref({ left: 0, top: 0, zIndex: 0 });
let holder: Element | null = null;
let pointer = { x: 0, y: 0 };
let timer: ReturnType<typeof setTimeout> | undefined;
// Vue sets the title again when its value changes. The layer then holds the new title. The
// empty title that the layer leaves is not a new title.
const titleChanges = new MutationObserver(() => {
  if (holder?.getAttribute('title')) hold(holder);
});

function hold(element: Element): void {
  text.value = element.getAttribute('title') ?? '';
  element.setAttribute('title', '');
}
function hide(): void {
  clearTimeout(timer);
  visible.value = false;
}
function release(): void {
  hide();
  titleChanges.disconnect();
  if (holder?.getAttribute('title') === '') holder.setAttribute('title', text.value);
  holder = null;
}
async function show(): Promise<void> {
  if (!text.value) return;
  position.value = { left: pointer.x, top: pointer.y + POINTER_HEIGHT, zIndex: nextZIndex() };
  visible.value = true;
  await nextTick();
  const box = tip.value?.getBoundingClientRect();
  if (!box) return;
  // At the right edge the tooltip moves left; at the bottom edge it goes above the pointer.
  position.value.left = Math.max(MARGIN, Math.min(box.left, innerWidth - box.width - MARGIN));
  if (box.bottom > innerHeight - MARGIN)
    position.value.top = Math.max(MARGIN, pointer.y - box.height - MARGIN);
}

useEventListener(document, 'pointerover', (event) => {
  if (event.pointerType !== 'mouse' || !(event.target instanceof Element)) return;
  // The element that the layer holds has an empty title. Inside it, only a nearer title applies.
  const nearest = event.target.closest('[title]');
  const element =
    holder?.contains(event.target) && !(nearest && holder.contains(nearest)) ? holder : nearest;
  if (element === holder) return;
  release();
  if (!element) return;
  holder = element;
  hold(element);
  titleChanges.observe(element, { attributeFilter: ['title'] });
  pointer = { x: event.clientX, y: event.clientY };
  timer = setTimeout(() => void show(), DELAY_MS);
});
useEventListener(
  document,
  'pointermove',
  (event) => {
    pointer = { x: event.clientX, y: event.clientY };
  },
  { passive: true },
);
// The pointer leaves the window.
useEventListener(document, 'pointerout', (event) => {
  if (!event.relatedTarget) release();
});
// As with the tooltip of the system, a click, a key or the wheel hides the tooltip until the
// pointer goes to another element.
useEventListener(window, ['pointerdown', 'keydown', 'wheel'], hide, {
  capture: true,
  passive: true,
});
useEventListener(window, 'blur', release);
onBeforeUnmount(release);
</script>

<template>
  <Teleport to="body">
    <!-- The look of the slider tooltips of Element Plus; classic.css changes it in the classic theme. -->
    <div
      v-show="visible"
      ref="tip"
      class="title-tip el-popper is-dark"
      role="tooltip"
      :style="{
        left: `${position.left}px`,
        top: `${position.top}px`,
        zIndex: position.zIndex,
      }"
    >
      {{ text }}
    </div>
  </Teleport>
</template>

<style scoped>
.title-tip {
  position: fixed;
  /* The width of the longest line. Without it, the box gets only the width between its left side
     and the edge of the window. Near the right edge, its text then wraps into a narrow column
     before the tooltip moves left. */
  width: max-content;
  max-width: min(360px, calc(100vw - 8px));
  pointer-events: none;
  white-space: pre-line;
}
</style>
