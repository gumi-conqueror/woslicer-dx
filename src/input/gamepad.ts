import type { InputLayer } from '../commands/commands';

/** Standard Gamepad API layout, displayed with Xbox button symbols. */
export const GAMEPAD_BUTTONS = [
  { id: 'a', button: 0, label: 'A' },
  { id: 'b', button: 1, label: 'B' },
  { id: 'x', button: 2, label: 'X' },
  { id: 'y', button: 3, label: 'Y' },
  { id: 'lb', button: 4, label: 'LB' },
  { id: 'rb', button: 5, label: 'RB' },
  { id: 'lt', button: 6, label: 'LT' },
  { id: 'rt', button: 7, label: 'RT' },
  { id: 'view', button: 8, label: 'View' },
  { id: 'menu', button: 9, label: 'Menu' },
  { id: 'ls', button: 10, label: 'LS' },
  { id: 'rs', button: 11, label: 'RS' },
  { id: 'dpad-up', button: 12, label: 'D-pad ↑' },
  { id: 'dpad-down', button: 13, label: 'D-pad ↓' },
  { id: 'dpad-left', button: 14, label: 'D-pad ←' },
  { id: 'dpad-right', button: 15, label: 'D-pad →' },
] as const;
/**
 * Stick directions. Axes 0–1 are the left stick, 2–3 the right stick; up and
 * left are negative. Each direction has a light push and a hard push. A hard
 * push left or right that is held for `LONG_HOLD_MS` becomes a long push.
 */
export const GAMEPAD_STICK_DIRECTIONS = [
  { id: 'ls-up', label: 'LS ↑' },
  { id: 'ls-down', label: 'LS ↓' },
  { id: 'ls-left', label: 'LS ←' },
  { id: 'ls-right', label: 'LS →' },
  { id: 'rs-up', label: 'RS ↑' },
  { id: 'rs-down', label: 'RS ↓' },
  { id: 'rs-left', label: 'RS ←' },
  { id: 'rs-right', label: 'RS →' },
  { id: 'ls-up-hard', label: 'LS ⇈' },
  { id: 'ls-down-hard', label: 'LS ⇊' },
  { id: 'ls-left-hard', label: 'LS ⇇' },
  { id: 'ls-right-hard', label: 'LS ⇉' },
  { id: 'rs-up-hard', label: 'RS ⇈' },
  { id: 'rs-down-hard', label: 'RS ⇊' },
  { id: 'rs-left-hard', label: 'RS ⇇' },
  { id: 'rs-right-hard', label: 'RS ⇉' },
  { id: 'ls-left-long', label: 'LS ⋘' },
  { id: 'ls-right-long', label: 'LS ⋙' },
  { id: 'rs-left-long', label: 'RS ⋘' },
  { id: 'rs-right-long', label: 'RS ⋙' },
] as const;
/** The long push that each held hard push becomes. */
const LONG_PUSHES: Partial<Record<string, HeldControl>> = {
  'ls-left-hard': 'ls-left-long',
  'ls-right-hard': 'ls-right-long',
  'rs-left-hard': 'rs-left-long',
  'rs-right-hard': 'rs-right-long',
};
export const GAMEPAD_ROTATIONS = [
  { id: 'ls-counterclockwise', label: 'LS ↺' },
  { id: 'ls-clockwise', label: 'LS ↻' },
] as const;
type HeldControl =
  | (typeof GAMEPAD_BUTTONS)[number]['id']
  | (typeof GAMEPAD_STICK_DIRECTIONS)[number]['id'];
type Rotation = (typeof GAMEPAD_ROTATIONS)[number]['id'];
/**
 * LT is the modifier, as in games: hold LT and press another button or stick
 * direction to make a chord, such as LT + A. LT alone runs no command. Menu
 * opens the menu also while LT is held, so it makes no chord.
 */
export const MODIFIER = 'lt';
/**
 * Whether the modifier makes chords in a layer. Recording mode makes none, so a finger that rests
 * on LT cannot change a tap.
 */
export function makesChords(layer: InputLayer): boolean {
  return layer === 'edit';
}
type ChordBase = Exclude<HeldControl, typeof MODIFIER | 'menu'>;
export type GamepadChord = `${typeof MODIFIER}+${ChordBase}`;
export type GamepadControl = HeldControl | Rotation | GamepadChord;
function chordable(control: HeldControl): control is ChordBase {
  return control !== MODIFIER && control !== 'menu';
}
function chordOf(base: ChordBase): GamepadChord {
  return `${MODIFIER}+${base}`;
}
const HELD_CONTROLS = [...GAMEPAD_BUTTONS, ...GAMEPAD_STICK_DIRECTIONS];
/** Each chord, with the control that it adds to the modifier. */
export const GAMEPAD_CHORDS: readonly { id: GamepadChord; base: ChordBase; label: string }[] =
  HELD_CONTROLS.flatMap(({ id, label }) =>
    chordable(id) ? [{ id: chordOf(id), base: id, label: `LT + ${label}` }] : [],
  );
export const GAMEPAD_CONTROLS: readonly { id: GamepadControl; label: string }[] = [
  ...HELD_CONTROLS,
  ...GAMEPAD_ROTATIONS,
  ...GAMEPAD_CHORDS,
];
/** The control that a chord adds to the modifier, or `undefined` for a single control. */
export function chordBase(control: GamepadControl): GamepadControl | undefined {
  return GAMEPAD_CHORDS.find((item) => item.id === control)?.base;
}
/** The Xbox symbols of a control, such as `LT + A`. */
export function gamepadLabel(control: GamepadControl): string {
  return GAMEPAD_CONTROLS.find((item) => item.id === control)?.label ?? control;
}
export interface GamepadEvent {
  /** The button, stick direction or rotation. Menus, dialogs and the wheel read only this. */
  control: HeldControl | Rotation;
  /** The chord, when the control was pressed while the modifier was held. */
  chord?: GamepadChord;
  phase: 'press' | 'repeat' | 'release';
}
/** The control that bindings match for an event: its chord, else its control. */
export function eventControl(event: GamepadEvent): GamepadControl {
  return event.chord ?? event.control;
}

/**
 * Fixed navigation for the application menu, dialogs and the command wheel.
 * Users cannot rebind it, so these controls always reach every menu and dialog.
 */
export type UiNavigation =
  | 'toggle'
  | 'confirm'
  | 'cancel'
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'previous'
  | 'next'
  | 'scroll-up'
  | 'scroll-down'
  | 'page-up'
  | 'page-down';
export const UI_NAVIGATION: readonly {
  action: UiNavigation;
  controls: readonly GamepadControl[];
  label: string;
}[] = [
  { action: 'toggle', controls: ['menu'], label: 'input.menuMode' },
  { action: 'confirm', controls: ['a'], label: 'input.confirm' },
  { action: 'cancel', controls: ['b'], label: 'input.back' },
  {
    action: 'previous',
    controls: ['lb', 'dpad-left', 'ls-left', 'ls-left-hard', 'ls-left-long'],
    label: 'input.previousMenu',
  },
  {
    action: 'next',
    controls: ['rb', 'dpad-right', 'ls-right', 'ls-right-hard', 'ls-right-long'],
    label: 'input.nextMenu',
  },
  { action: 'up', controls: ['dpad-up', 'ls-up', 'ls-up-hard'], label: 'input.previousItem' },
  { action: 'down', controls: ['dpad-down', 'ls-down', 'ls-down-hard'], label: 'input.nextItem' },
  // The right stick scrolls, as it moves the view in the editor; the triggers turn pages.
  { action: 'scroll-up', controls: ['rs-up', 'rs-up-hard'], label: 'input.scrollUp' },
  { action: 'scroll-down', controls: ['rs-down', 'rs-down-hard'], label: 'input.scrollDown' },
  { action: 'page-up', controls: ['lt'], label: 'input.pageUp' },
  { action: 'page-down', controls: ['rt'], label: 'input.pageDown' },
];
/** Directions inside dialogs; menu-bar movement treats left and right as previous and next. */
const DIRECTIONS: Partial<Record<GamepadControl, UiNavigation>> = {
  'dpad-left': 'left',
  'ls-left': 'left',
  'ls-left-hard': 'left',
  'ls-left-long': 'left',
  'dpad-right': 'right',
  'ls-right': 'right',
  'ls-right-hard': 'right',
  'ls-right-long': 'right',
};
export function uiNavigation(control: GamepadControl, dialog = false): UiNavigation | undefined {
  if (dialog && DIRECTIONS[control]) return DIRECTIONS[control];
  return UI_NAVIGATION.find((item) => item.controls.includes(control))?.action;
}

/** Stick travel that counts as a press. It is generous to ignore stick drift. */
export const GAMEPAD_DEAD_ZONE = 0.55;
/**
 * Trigger travel that counts as a press: a light touch, so controllers with
 * trigger stops work. A held trigger releases below the lower value, so a
 * finger resting at the threshold does not repeat presses.
 */
export const TRIGGER_PRESS = 0.12;
const TRIGGER_RELEASE = 0.06;
/** A held direction or shoulder button repeats after this delay, then at this interval. */
const REPEAT_DELAY_MS = 380;
const REPEAT_INTERVAL_MS = 110;
/** Stick travel of a light push and of a hard push. Light pushes start above stick drift. */
const STICK_LIGHT = 0.4;
const STICK_HARD = 0.9;
/** A held hard or long push halves its repeat interval every this long, down to the fastest interval. */
const HARD_ACCELERATION_MS = 700;
const REPEAT_FASTEST_MS = 25;
/**
 * A hard push left or right held this long switches to the next speed, like
 * the hold time after which media players switch to a faster seek speed.
 */
const LONG_HOLD_MS = 1500;
/** In recording mode, each eighth of a stick circle seeks one step. */
const ROTATION_STEP = Math.PI / 4;
/** A larger jump between polls has no clear direction; the reader starts over. */
const ROTATION_JUMP = Math.PI / 2 + 0.001;
const REPEATING = new Set<GamepadControl>([
  'dpad-up',
  'dpad-down',
  'dpad-left',
  'dpad-right',
  'lb',
  'rb',
  ...GAMEPAD_STICK_DIRECTIONS.map((item) => item.id),
]);

type Pad = Pick<Gamepad, 'buttons' | 'axes'>;
function axes(pad: Pad | undefined, first: number): { x: number; y: number } {
  return { x: pad?.axes[first] ?? 0, y: pad?.axes[first + 1] ?? 0 };
}

export interface Pointing {
  x: number;
  y: number;
  /** The control that points, or `null` when every control is neutral. */
  from: 'stick' | 'dpad' | null;
}
/**
 * Pointing direction for the command wheel: the right stick, else the left
 * stick, else the D-pad. Screen coordinates: x right, y down. A stick returning
 * toward its center still points, with decreasing travel.
 */
export function pointingVector(pad: Pad | undefined): Pointing {
  for (const first of [2, 0]) {
    const stick = axes(pad, first);
    if (Math.hypot(stick.x, stick.y) > GAMEPAD_DEAD_ZONE / 2) return { ...stick, from: 'stick' };
  }
  const pressed = (button: number) => (pad?.buttons[button]?.pressed ? 1 : 0);
  const x = pressed(15) - pressed(14),
    y = pressed(13) - pressed(12);
  return { x, y, from: x || y ? 'dpad' : null };
}

/**
 * Edge-trigger presses and releases; directions and shoulder buttons repeat while held. A control
 * pressed while LT is held is a chord until its release.
 */
export function createGamepadReader() {
  /** The next repeat time of each accepted control; Infinity marks a press made while suspended. */
  const held = new Map<HeldControl, number>();
  /** When each accepted control was pressed. */
  const since = new Map<HeldControl, number>();
  /** The chord of each held control that was pressed while the modifier was held. */
  const chords = new Map<HeldControl, GamepadChord>();
  let index: number | undefined;
  let suspended = false;
  let recording = false;
  let angle: number | undefined;
  let rotation = 0;

  /** Pressed buttons and stick directions, each with its travel from 0 to 1. */
  function pressedControls(pad: Pad | undefined): Map<HeldControl, number> {
    const pressed = new Map<HeldControl, number>();
    if (!pad) return pressed;
    for (const control of GAMEPAD_BUTTONS) {
      const button = pad.buttons[control.button];
      if (!button) continue;
      const analog = control.id === 'lt' || control.id === 'rt';
      const threshold = held.has(control.id) ? TRIGGER_RELEASE : TRIGGER_PRESS;
      if (analog ? button.value > threshold : button.pressed) pressed.set(control.id, 1);
    }
    // The dominant axis of each stick avoids diagonal double steps.
    // In recording mode the left stick seeks by rotation instead.
    for (const [first, prefix] of [
      [0, 'ls'],
      [2, 'rs'],
    ] as const) {
      if (recording && prefix === 'ls') continue;
      const { x, y } = axes(pad, first);
      const horizontal = Math.abs(x) >= Math.abs(y);
      const value = horizontal ? x : y;
      const travel = Math.abs(value);
      if (travel <= STICK_LIGHT) continue;
      const direction = horizontal ? (value < 0 ? 'left' : 'right') : value < 0 ? 'up' : 'down';
      pressed.set(
        travel >= STICK_HARD ? `${prefix}-${direction}-hard` : `${prefix}-${direction}`,
        travel,
      );
    }
    return pressed;
  }

  /** A hard or long push repeats faster the longer it is held. */
  function repeatInterval(control: HeldControl, heldFor: number): number {
    if (!control.endsWith('-hard') && !control.endsWith('-long')) return REPEAT_INTERVAL_MS;
    const interval = REPEAT_INTERVAL_MS * 0.5 ** (heldFor / HARD_ACCELERATION_MS);
    return Math.max(REPEAT_FASTEST_MS, interval);
  }

  /** Presses, repeats and releases of buttons and stick directions. */
  function heldEvents(
    pressed: Map<HeldControl, number>,
    now: number,
    enabled: boolean,
  ): GamepadEvent[] {
    const events: GamepadEvent[] = [];
    const event = (control: HeldControl, phase: GamepadEvent['phase']): GamepadEvent => {
      const chord = chords.get(control);
      return chord ? { control, chord, phase } : { control, phase };
    };
    const modified = makesChords(recording ? 'recording' : 'edit') && pressed.has(MODIFIER);
    // A hard push held long enough continues as the long push; the hard push releases.
    for (const [control, travel] of pressed) {
      const long = LONG_PUSHES[control];
      const start = since.get(control);
      const next = held.get(control);
      if (!long || recording) continue;
      if (
        held.has(long) ||
        (next !== undefined &&
          next !== Infinity &&
          start !== undefined &&
          now - start >= LONG_HOLD_MS)
      ) {
        pressed.delete(control);
        pressed.set(long, travel);
      }
    }
    for (const [control, next] of held)
      if (!pressed.has(control)) {
        held.delete(control);
        if (next !== Infinity) events.push(event(control, 'release'));
      }
    for (const control of pressed.keys()) {
      const next = held.get(control);
      if (!enabled || suspended) {
        held.set(control, Infinity);
        continue;
      }
      if (next === undefined) {
        // Each press reads the modifier, also the long push that a hard push becomes.
        if (modified && chordable(control)) chords.set(control, chordOf(control));
        else chords.delete(control);
        events.push(event(control, 'press'));
        // A long push continues a movement that is already repeating, so it has no repeat delay.
        held.set(control, now + (control.endsWith('-long') ? REPEAT_INTERVAL_MS : REPEAT_DELAY_MS));
        since.set(control, now);
      } else if (!recording && REPEATING.has(control) && now >= next) {
        events.push(event(control, 'repeat'));
        held.set(control, now + repeatInterval(control, now - (since.get(control) ?? now)));
      }
    }
    return events;
  }

  /** Seek steps from circular left-stick motion in recording mode. */
  function rotationEvents(x: number, y: number, enabled: boolean): GamepadEvent[] {
    if (!recording || !enabled || suspended || Math.hypot(x, y) <= GAMEPAD_DEAD_ZONE) {
      angle = undefined;
      rotation = 0;
      return [];
    }
    const events: GamepadEvent[] = [];
    const current = Math.atan2(y, x);
    if (angle !== undefined) {
      const delta = Math.atan2(Math.sin(current - angle), Math.cos(current - angle));
      if (Math.abs(delta) > ROTATION_JUMP) rotation = 0;
      else {
        rotation += delta;
        while (Math.abs(rotation) >= ROTATION_STEP - 0.000001) {
          const clockwise = rotation > 0;
          events.push({
            control: clockwise ? 'ls-clockwise' : 'ls-counterclockwise',
            phase: 'press',
          });
          rotation -= clockwise ? ROTATION_STEP : -ROTATION_STEP;
        }
      }
    }
    angle = current;
    return events;
  }

  return (
    pad: Pick<Gamepad, 'index' | 'buttons' | 'axes'> | undefined,
    now: number,
    enabled: boolean,
    recordingMode = false,
  ): GamepadEvent[] => {
    if (pad?.index !== index || recordingMode !== recording) {
      held.clear();
      angle = undefined;
      rotation = 0;
    }
    if (recordingMode !== recording) suspended = true;
    recording = recordingMode;
    index = pad?.index;
    if (!enabled) suspended = true;
    const pressed = pressedControls(pad);
    const { x, y } = axes(pad, 0);
    // After focus loss or a mode change, input resumes once every control is neutral.
    if (pressed.size === 0 && Math.hypot(x, y) <= GAMEPAD_DEAD_ZONE && enabled) suspended = false;
    return [...heldEvents(pressed, now, enabled), ...rotationEvents(x, y, enabled)];
  };
}
