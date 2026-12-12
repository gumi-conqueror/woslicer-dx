<script setup lang="ts">
import { computed } from 'vue';
import PixelPicture from '../ui/PixelPicture.vue';
import { useUiPreferencesStore } from '../ui/preferences';
import { chordBase, gamepadLabel, MODIFIER, type GamepadControl } from './gamepad';
const props = defineProps<{ control: GamepadControl }>();
const label = computed(() => gamepadLabel(props.control));
/** A chord shows the icon of the modifier, a plus and the icon of its other control. */
const chord = computed(() => chordBase(props.control));
/**
 * While the retro icons are on, each control shows its pixel frames. The wosdx-icons repository
 * draws them for the 1x, 1.5x and 2x display scales of a 24 CSS pixel icon, named
 * <control>-<size>.png; scripts/retro-icons.test.mjs checks the names and sizes.
 */
const files: Record<string, string> = import.meta.glob('./retro-controls/*.png', {
  eager: true,
  import: 'default',
});
const preferences = useUiPreferencesStore();
const retro = computed(() => {
  if (preferences.resolvedAppIcon !== 'retro') return undefined;
  const [x1, x15, x2] = [24, 36, 48].map(
    (size) => files[`./retro-controls/${props.control}-${size}.png`],
  );
  return x1 && x15 && x2 ? ([x1, x15, x2] as const) : undefined;
});
const DIRECTIONS = ['up', 'down', 'left', 'right'] as const;
type Direction = (typeof DIRECTIONS)[number];
/** The direction of a D-pad or stick control, if it has one. */
const direction = computed(() => {
  const word = props.control.match(/^(?:dpad|ls|rs)-(up|down|left|right)(?:-hard|-long)?$/)?.[1];
  return DIRECTIONS.find((item) => item === word);
});
/** The turn that brings a mark drawn for up to the direction of the control. */
const TURNS: Readonly<Record<Direction, number>> = { up: 0, right: 90, down: 180, left: 270 };
const turn = computed(() => `rotate(${TURNS[direction.value ?? 'up']} 12 12)`);
/** The letter of a stick: L or R. */
const stick = computed(() => props.control.match(/^(l|r)s(?:-|$)/)?.[1]?.toUpperCase());
/**
 * A stick push, as in the retro icons: chevrons that point in the direction of the push, a gap
 * and the letter of the stick, as one group centered on the stick. One chevron is a light push,
 * two are a hard push and three are a long push. CHEVRON is the half width of a chevron, which
 * is also its depth, the step to the next chevron and the stroke. CAP is the height of the
 * letter and its width.
 */
const CHEVRON = { half: 3, step: 2.5, stroke: 1.5 };
const CAP = { height: 6.3, width: 5 };
const push = computed(() => {
  if (!stick.value || !direction.value) return undefined;
  const count = props.control.endsWith('-hard') ? 2 : props.control.endsWith('-long') ? 3 : 1;
  const depth = (count - 1) * CHEVRON.step + CHEVRON.half + CHEVRON.stroke;
  const gap = 1.5;
  const vertical = direction.value === 'up' || direction.value === 'down';
  const along = vertical ? CAP.height : CAP.width;
  const start = 12 - (depth + gap + along) / 2;
  // The chevrons for a push up: the tip of the first one is on the top of the group.
  const chevrons = Array.from({ length: count }, (_, i) => {
    const tip = start + CHEVRON.stroke / 2 + i * CHEVRON.step;
    return `M${12 - CHEVRON.half} ${tip + CHEVRON.half}L12 ${tip}l${CHEVRON.half} ${CHEVRON.half}`;
  }).join('');
  // The letter is on the far side of the chevrons. x is its center and y its baseline.
  const near = start + depth + gap;
  const letter = {
    up: { x: 12, y: near + CAP.height },
    down: { x: 12, y: start + CAP.height },
    left: { x: near + CAP.width / 2, y: 12 + CAP.height / 2 },
    right: { x: 24 - near - CAP.width / 2, y: 12 + CAP.height / 2 },
  }[direction.value];
  return { chevrons, letter };
});
/** Rotations: a circle arrow around the letter, with its head at the top. */
const clockwise = computed(() => props.control.endsWith('-clockwise'));
/** A bumper is a wide part with a rounder outer end. A trigger is a paddle. */
const SHAPES: Partial<Record<GamepadControl, string>> = {
  lb: 'M1.5 17V11a5 5 0 0 1 5-5H20a2.5 2.5 0 0 1 2.5 2.5V17Z',
  rb: 'M22.5 17V11a5 5 0 0 0-5-5H4a2.5 2.5 0 0 0-2.5 2.5V17Z',
  lt: 'M5.2 22.5V9a6.8 8 0 0 1 13.6 0v13.5Z',
  rt: 'M5.2 22.5V9a6.8 8 0 0 1 13.6 0v13.5Z',
};
</script>
<template>
  <span
    v-if="chord"
    class="gamepad-chord"
    role="img"
    :aria-label="label"
    ><GamepadIcon
      :control="MODIFIER"
      aria-hidden="true" /><span
      class="plus"
      aria-hidden="true"
      >+</span
    ><GamepadIcon
      :control="chord"
      aria-hidden="true"
  /></span>
  <span
    v-else-if="retro"
    class="gamepad-icon retro"
    :class="control"
    role="img"
    :aria-label="label"
    ><PixelPicture
      :frames="retro"
      :width="24"
  /></span>
  <svg
    v-else
    class="gamepad-icon"
    :class="control"
    viewBox="0 0 24 24"
    role="img"
    :aria-label="label"
  >
    <template v-if="stick">
      <circle
        class="body"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
      />
      <!-- A push: chevrons. A click: a dashed ring. A rotation: a circle arrow. -->
      <path
        v-if="push"
        :d="push.chevrons"
        :transform="turn"
        fill="none"
        stroke="currentColor"
        :stroke-width="CHEVRON.stroke"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <circle
        v-else-if="control === 'ls' || control === 'rs'"
        cx="12"
        cy="12"
        r="6.5"
        fill="none"
        stroke="currentColor"
        stroke-width="1.3"
        stroke-dasharray="3.4 1.7"
      />
      <g
        v-else
        :transform="clockwise ? undefined : 'matrix(-1 0 0 1 24 0)'"
      >
        <path
          d="M17.63 8.75A6.5 6.5 0 1 1 12 5.5"
          fill="none"
          stroke="currentColor"
          stroke-width="1.3"
        />
        <path
          d="M14.8 5.5 11.8 3v5Z"
          fill="currentColor"
        />
      </g>
      <text
        :x="push?.letter.x ?? 12"
        :y="push?.letter.y ?? 12 + CAP.height / 2"
        text-anchor="middle"
        font-size="9"
        font-weight="600"
        fill="currentColor"
      >
        {{ stick }}
      </text>
    </template>
    <template v-else-if="control.startsWith('dpad-')">
      <path
        class="body"
        d="M8 3h8v5h5v8h-5v5H8v-5H3V8h5Z"
        stroke="currentColor"
      />
      <!-- The pressed arm is shaded, with an arrow in it. -->
      <g :transform="turn">
        <path
          class="pressed"
          d="M8 3h8v5H8Z"
        />
        <path
          d="M12 4.2 9.4 6.8h5.2Z"
          fill="currentColor"
        />
      </g>
    </template>
    <template v-else-if="control === 'menu' || control === 'view'">
      <circle
        class="body"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
      />
      <path
        :d="control === 'menu' ? 'M7 8h10M7 12h10M7 16h10' : 'M10 14H6V7h8v3M10 10h8v7h-8Z'"
        fill="none"
        stroke="currentColor"
      />
    </template>
    <template v-else-if="SHAPES[control]">
      <path
        class="body"
        :d="SHAPES[control]"
        stroke="currentColor"
      />
      <text
        x="12"
        :y="control.endsWith('b') ? 14.5 : 16.8"
        text-anchor="middle"
        fill="currentColor"
        font-size="8.5"
        font-weight="600"
      >
        {{ label }}
      </text>
    </template>
    <template v-else>
      <circle
        class="body"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        stroke-width="1.5"
      />
      <text
        x="12"
        y="16"
        text-anchor="middle"
        fill="currentColor"
        font-size="13"
        font-weight="600"
      >
        {{ label }}
      </text>
    </template>
  </svg>
</template>
<style scoped>
.gamepad-chord {
  display: inline-flex;
  flex: none;
  align-items: center;
  vertical-align: middle;
}
.gamepad-chord .plus {
  margin: 0 1px;
  font-size: 11px;
  font-weight: 600;
}
.gamepad-icon {
  width: 23px;
  height: 23px;
  flex: none;
  vertical-align: middle;
}
/* The pixel frames are 24 CSS pixels. */
.gamepad-icon.retro {
  display: inline-flex;
  width: 24px;
  height: 24px;
}
/* Control bodies are filled with a tint of their outline color, so they read
   as solid in both themes. A pressed D-pad arm has a darker tint. */
.body {
  fill: currentColor;
  fill-opacity: 0.16;
}
.pressed {
  fill: currentColor;
  fill-opacity: 0.4;
}
.a {
  color: var(--el-color-success);
}
.b {
  color: var(--el-color-danger);
}
.x {
  color: var(--el-color-primary);
}
.y {
  color: var(--el-color-warning);
}
</style>
