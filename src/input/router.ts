import type { AppCommand, RecordingInput } from '../commands/commands';
import { PRESS_TIME_COMMANDS, type InputLayer } from '../commands/commands';
import { gamepadBinding, yuanconBinding } from './bindings';
import {
  eventControl,
  uiNavigation,
  type GamepadControl,
  type GamepadEvent,
  type UiNavigation,
} from './gamepad';
import type { MarkerKey } from '../project/schema';
import type { YuanconControl } from './yuancon/protocol';

/**
 * Where application input goes, from the most to the least exclusive owner.
 * `dialog` is any visible dialog; `modal` is an app lock without a visible
 * dialog; `text` is focus in an editable control.
 */
export type InputContext = 'dialog' | 'modal' | 'wheel' | 'menu' | 'text' | InputLayer;
export type WheelAction =
  | 'hold'
  | 'release'
  | 'confirm'
  | 'cancel'
  | 'previous'
  | 'next'
  | 'up'
  | 'right'
  | 'down'
  | 'left';
export type InputAction =
  | { kind: 'dialog'; action: UiNavigation }
  | { kind: 'menu'; action: UiNavigation }
  | { kind: 'wheel'; action: WheelAction }
  | { kind: 'command'; command: AppCommand; args?: RecordingInput | number };

/** Commands that stay available while a text field has focus. */
const TEXT_COMMANDS: readonly AppCommand[] = ['help'];
/** Sticks point inside the wheel; buttons and D-pad presses act on it. */
const WHEEL_ACTIONS: Partial<Record<GamepadControl, WheelAction>> = {
  a: 'confirm',
  b: 'cancel',
  lb: 'previous',
  rb: 'next',
  'dpad-up': 'up',
  'dpad-right': 'right',
  'dpad-down': 'down',
  'dpad-left': 'left',
};

/**
 * Merges the recording taps of one poll into a single chord at the poll time.
 * The keys of the chord keep their pressing order. Commands that take a press time get the
 * poll time.
 */
function commandActions(
  bindings: readonly { command: AppCommand; args?: RecordingInput }[],
  time: number,
): InputAction[] {
  const keys = new Set<MarkerKey>();
  const actions: InputAction[] = [];
  for (const { command, args } of bindings) {
    if (command === 'recording-tap' && args) for (const key of args.keys) keys.add(key);
    else if (PRESS_TIME_COMMANDS.has(command))
      actions.push({ kind: 'command', command, args: time });
    else actions.push({ kind: 'command', command });
  }
  if (!keys.size) return actions;
  const tap = { time, keys: [...keys] };
  return [{ kind: 'command', command: 'recording-tap', args: tap }, ...actions];
}

/**
 * Controller events of one poll, in the given context, become app actions. Commands match the
 * chord of an event; menus, dialogs and the wheel read its control and ignore the modifier.
 */
export function routeGamepad(
  events: readonly GamepadEvent[],
  context: InputContext,
  time: number,
): InputAction[] {
  if (context === 'modal') return [];
  const actions: InputAction[] = [];
  const bound: { command: AppCommand; args?: RecordingInput }[] = [];
  for (const event of events) {
    const { control, phase } = event;
    if (context === 'wheel') {
      const holds = gamepadBinding(eventControl(event), 'edit')?.command === 'open-wheel';
      const action =
        phase === 'release'
          ? holds
            ? 'release'
            : undefined
          : phase === 'press'
            ? holds
              ? 'hold'
              : WHEEL_ACTIONS[control]
            : undefined;
      if (action) actions.push({ kind: 'wheel', action });
      continue;
    }
    if (phase === 'release') continue;
    if (context === 'dialog' || context === 'menu') {
      const action = uiNavigation(control, context === 'dialog');
      if (action)
        actions.push(context === 'dialog' ? { kind: 'dialog', action } : { kind: 'menu', action });
      continue;
    }
    if (phase === 'press' && uiNavigation(control) === 'toggle') {
      actions.push({ kind: 'menu', action: 'toggle' });
      continue;
    }
    const binding = gamepadBinding(eventControl(event), context === 'text' ? 'edit' : context);
    if (!binding?.command) continue;
    if (context === 'text' && !TEXT_COMMANDS.includes(binding.command)) continue;
    if (binding.command === 'open-wheel') {
      if (phase === 'press') actions.push({ kind: 'wheel', action: 'hold' });
      continue;
    }
    bound.push({ command: binding.command, args: binding.args });
  }
  return [...actions, ...commandActions(bound, time)];
}

/**
 * Whether the controller reads its controls by the rules of recording mode. The wheel keeps the
 * rules of the mode under it: a change of rules suspends the controller until every control is
 * neutral, which would drop the release of the held button that opened the wheel.
 */
export function controllerRecording(context: InputContext, layer: InputLayer): boolean {
  return context === 'recording' || (context === 'wheel' && layer === 'recording');
}

/** YuanCon controls of one report; YuanCon only acts in recording mode. */
export function routeYuancon(controls: readonly YuanconControl[], time: number): InputAction[] {
  return commandActions(
    controls.flatMap((control) => {
      const binding = yuanconBinding(control);
      return binding?.command ? [{ command: binding.command, args: binding.args }] : [];
    }),
    time,
  );
}
