import type { AppCommand, CommandArgs, CommandResult } from '../commands/commands';
import { PRESS_TIME_COMMANDS, type InputLayer } from '../commands/commands';
import { keyBinding } from './bindings';
import { keyOwnedByControl, visibleDialog } from '../ui/focus';

interface KeyboardTarget {
  run<C extends AppCommand>(id: C, args?: CommandArgs<C>): Promise<CommandResult>;
  /** Opens the command wheel while the key with this code is held. */
  holdWheel?(code: string): void;
}

/** Editor keyboard input: focused controls and dialogs keep their own keys. */
export function handleKeyDown(
  event: KeyboardEvent,
  layer: InputLayer,
  target: KeyboardTarget,
): void {
  if (event.defaultPrevented || event.isComposing || event.key === 'Process') return;
  if (keyOwnedByControl(event.target, event.key) || visibleDialog()) return;
  const binding = keyBinding(event, layer);
  if (!binding?.command) return;
  event.preventDefault();
  const { command, args } = binding;
  if (command === 'open-wheel' && target.holdWheel) {
    if (!event.repeat) target.holdWheel(event.code || event.key);
    return;
  }
  // A held recording key or Add marker key places one marker, or taps once during calibration;
  // seeking keeps repeating.
  if (
    event.repeat &&
    ((binding.layer === 'recording' && command !== 'seek-backward' && command !== 'seek-forward') ||
      PRESS_TIME_COMMANDS.has(command))
  )
    return;
  if (command === 'recording-tap' && args)
    void target.run(command, { keys: args.keys, time: event.timeStamp });
  else if (PRESS_TIME_COMMANDS.has(command)) void target.run(command, event.timeStamp);
  else void target.run(command);
}
