/** The number of buttons in the Standard Gamepad layout, which the controller reader uses. */
const STANDARD_BUTTONS = 17;

/**
 * One poll of a controller with the Standard Gamepad layout: these buttons held, and these stick
 * axes: left x, left y, right x, right y.
 */
export function pad(
  buttons: readonly number[] = [],
  axes: readonly number[] = [0, 0, 0, 0],
): Pick<Gamepad, 'index' | 'buttons' | 'axes'> {
  return {
    index: 0,
    axes,
    buttons: Array.from({ length: STANDARD_BUTTONS }, (_, index) => ({
      pressed: buttons.includes(index),
      touched: false,
      value: buttons.includes(index) ? 1 : 0,
    })),
  };
}
