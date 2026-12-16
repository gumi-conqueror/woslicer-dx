import { ref } from 'vue';
import { defineStore } from 'pinia';
import type { CommandUi } from '../commands/commands';
import { useToolbarLayout } from '../commands/toolbars';
import { useCalibrationStore } from '../calibration/store';

export const useInputState = defineStore('input-state', () => {
  const device = ref<'keyboard' | 'gamepad' | 'yuancon'>('keyboard');
  const recording = ref(false);
  return { device, recording };
});

/**
 * The state besides the editor that menus and toolbar buttons give to `commandChecked`. It
 * reads the stores only when a command asks, so a view that shows the on state follows them.
 */
export function useCommandUi(): CommandUi {
  const input = useInputState();
  const calibration = useCalibrationStore();
  const toolbars = useToolbarLayout();
  return {
    get recording() {
      return input.recording;
    },
    get calibrating() {
      return calibration.active;
    },
    toolbarVisible: (id) => toolbars.visible(id),
    get toolbarsLocked() {
      return toolbars.layout.locked;
    },
  };
}
