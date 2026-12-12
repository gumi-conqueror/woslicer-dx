import { enableAutoUnmount, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import CalibrationDialog from '../../src/calibration/CalibrationDialog.vue';
import { mountPlugins } from '../support/app';

const calls = vi.hoisted(() => ({
  start: vi.fn(),
  cancel: vi.fn(),
  tap: vi.fn(),
  schedule: vi.fn(),
  matched: 0,
}));
vi.mock('../../src/calibration/TapCalibrator', () => ({
  TapCalibrator: class {
    start(bpm: number) {
      calls.start(bpm);
    }
    cancel() {
      calls.cancel();
    }
    tap() {
      calls.tap();
      calls.matched++;
    }
    ensureScheduled() {
      calls.schedule();
    }
    currentResult() {
      return {
        total: calls.matched,
        matched: calls.matched,
        medianMs: 31.4,
        meanMs: 31.4,
        stdMs: 0,
      };
    }
    elapsedBeats() {
      return 3;
    }
    finish() {
      return this.currentResult();
    }
  },
}));

enableAutoUnmount(afterEach);
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  calls.matched = 0;
});
function setup() {
  vi.useFakeTimers();
  // The audio scheduler is mocked; this fixture represents only the state the dialog reads.
  const context = { state: 'running' } as AudioContext;
  return mount(CalibrationDialog, {
    props: { modelValue: true, audioContext: context, offsetMs: 0, bpm: 150 },
    global: {
      plugins: mountPlugins().plugins,
      stubs: {
        ElButton: {
          props: ['disabled'],
          template: '<button :disabled="disabled"><slot /></button>',
        },
        ElDialog: { template: '<div><slot /><slot name="footer" /></div>' },
      },
    },
  });
}

describe('tap calibration dialog', () => {
  it('owns tap keys, ignores repeat, applies the median, and cancels scheduling on close', async () => {
    const wrapper = setup();
    const timelineKey = vi.fn();
    window.addEventListener('keydown', timelineKey);
    expect(calls.start).toHaveBeenCalledWith(150);
    for (const key of ['Enter', ',', '.'])
      window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true }));
    await nextTick();
    expect(calls.tap).toHaveBeenCalledTimes(3);
    expect(timelineKey).not.toHaveBeenCalled();
    const apply = wrapper.findAll('button').find((button) => button.text() === 'Apply');
    expect(apply).toBeDefined();
    await apply?.trigger('click');
    expect(wrapper.emitted('apply')).toEqual([[31]]);
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]]);
    const scheduled = calls.schedule.mock.calls.length;
    vi.runOnlyPendingTimers();
    expect(calls.schedule).toHaveBeenCalledTimes(scheduled);
    expect(vi.getTimerCount()).toBe(0);
    expect(calls.cancel).toHaveBeenCalled();
    wrapper.unmount();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(timelineKey).toHaveBeenCalledTimes(1);
    window.removeEventListener('keydown', timelineKey);
  });
  it('freezes results on Finish, keeps marker keys isolated, and cleans Escape/unmount', async () => {
    const wrapper = setup();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    const finish = wrapper.findAll('button').find((button) => button.text() === 'Finish');
    await finish?.trigger('click');
    expect(vi.getTimerCount()).toBe(0);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '.' }));
    expect(calls.tap).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]]);
    expect(wrapper.emitted('apply')).toBeUndefined();
    wrapper.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('counts a press on the pad as a tap, from each finger and from the mouse', async () => {
    const wrapper = setup();
    await nextTick();
    const pad = wrapper.get('.calibration-pad');
    // Two fingers in turn and the left mouse button tap. The right mouse button does not.
    await pad.trigger('pointerdown', { pointerId: 1, pointerType: 'touch', button: 0 });
    await pad.trigger('pointerdown', { pointerId: 2, pointerType: 'touch', button: 0 });
    await pad.trigger('pointerdown', { pointerId: 3, pointerType: 'mouse', button: 0 });
    await pad.trigger('pointerdown', { pointerId: 3, pointerType: 'mouse', button: 2 });
    expect(calls.tap).toHaveBeenCalledTimes(3);
    expect(wrapper.text()).toContain('Tap here with each click');
    // After Finish, the pad takes no taps.
    const finish = wrapper.findAll('button').find((button) => button.text() === 'Finish');
    await finish?.trigger('click');
    await pad.trigger('pointerdown', { pointerId: 4, pointerType: 'touch', button: 0 });
    expect(calls.tap).toHaveBeenCalledTimes(3);
  });
  it('stops the active session when the parent closes it', async () => {
    const wrapper = setup();
    await wrapper.setProps({ modelValue: false });
    expect(vi.getTimerCount()).toBe(0);
    expect(calls.cancel).toHaveBeenCalled();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(calls.tap).not.toHaveBeenCalled();
  });
});
