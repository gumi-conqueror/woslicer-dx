import { enableAutoUnmount, mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { audioFile, createTestApp as setup, twoTracks } from '../support/app';
import { createGamepadReader, type UiNavigation } from '../../src/input/gamepad';
import { routeGamepad } from '../../src/input/router';
import { setupI18n } from '../../src/i18n/setup';
import ApplicationMenu from '../../src/app/components/ApplicationMenu.vue';

enableAutoUnmount(afterEach);

/** Standard Gamepad API buttons. */
const A = 0,
  B = 1,
  LB = 4,
  RB = 5,
  LT = 6,
  MENU = 9,
  RS = 11,
  DPAD_LEFT = 14;

/** The application menu as `App.vue` reaches it. */
interface Menu {
  navigate(action: UiNavigation): boolean;
  isActive(): boolean;
}

/**
 * A controller in the editor, read and routed as `App.vue` does. Each call is one poll, 20 ms
 * after the previous one, with these buttons held and these stick axes: left x, left y, right x,
 * right y. The commands of the poll run in order. While the menu is open, it gets the presses.
 */
function controller(f: ReturnType<typeof setup>, menu?: Menu) {
  const read = createGamepadReader();
  let time = 0;
  return async (buttons: number[] = [], axes = [0, 0, 0, 0]): Promise<void> => {
    time += 20;
    const pad = {
      index: 0,
      axes,
      buttons: Array.from({ length: 17 }, (_, index) => ({
        pressed: buttons.includes(index),
        touched: false,
        value: buttons.includes(index) ? 1 : 0,
      })),
    };
    const context = menu?.isActive() ? 'menu' : 'edit';
    for (const action of routeGamepad(read(pad, time, true), context, time))
      if (action.kind === 'command') await f.run(action.command, action.args);
      else if (action.kind === 'menu') menu?.navigate(action.action);
    await nextTick();
  };
}

it('scrolls and zooms the view with the right stick and leaves the cursor', async () => {
  const f = setup();
  f.editor.setDocumentOptions({ shift: 0 });
  // Two seconds at 120 BPM and a Shift of 0: 192 ticks of audio and a 384-tick timeline.
  await f.workspace.loadAudio(audioFile('kick.wav', 96000));
  f.editor.viewportWidth = 600;
  f.editor.pxPerTick = 6;
  const poll = controller(f);
  // The view is 100 ticks wide. A push to the right scrolls an eighth of it, 12.5 ticks, and
  // the view glides there.
  await poll([], [0, 0, 0.6, 0]);
  await vi.waitFor(() => expect(f.editor.scrollTick).toBe(12.5));
  await poll();
  // A full push also scrolls one step. The cursor stays at the start, out of view.
  await poll([], [0, 0, 1, 0]);
  await vi.waitFor(() => expect(f.editor.scrollTick).toBe(25));
  await poll();
  expect(f.editor.cursorTick).toBe(0);
  // Up zooms in by 1.25 around the middle of the view, tick 75: 80 ticks from tick 35.
  await poll([], [0, 0, 0, -0.6]);
  await poll();
  expect(f.editor.pxPerTick).toBe(7.5);
  expect(f.editor.scrollTick).toBe(35);
  // A click on the right stick shows the whole timeline: 600 px for 384 ticks.
  await poll([RS]);
  await poll();
  expect(f.editor.pxPerTick).toBe(600 / 384);
  expect(f.editor.scrollTick).toBe(0);
  // LT with the right stick moves the playhead, and the cursor with it: 0.5 s is 48 ticks.
  await poll([LT]);
  await poll([LT], [0, 0, 0.6, 0]);
  await poll();
  expect(f.editor.cursorTick).toBe(48);
});

it('selects tracks with LB and RB, moves one with LT + LB and undoes with LT + D-pad left', async () => {
  const { f, kickId, snareId } = await twoTracks();
  const order = () => f.editor.document.tracks.map((track) => track.trackId);
  const poll = controller(f);
  // The snare track, added last, is current. LB selects the kick track above it.
  await poll([LB]);
  await poll();
  expect(f.editor.track.trackId).toBe(kickId);
  await poll([RB]);
  await poll();
  expect(f.editor.track.trackId).toBe(snareId);
  // Hold LT, then press LB: the snare track moves up.
  await poll([LT]);
  await poll([LT, LB]);
  await poll();
  expect(order()).toEqual([snareId, kickId]);
  // D-pad left alone moves the cursor; with LT held, it undoes the move.
  await poll([LT]);
  await poll([LT, DPAD_LEFT]);
  await poll();
  expect(order()).toEqual([kickId, snareId]);
  expect(f.editor.track.trackId).toBe(snareId);
});

it('closes the menu with one press of B, so that A adds a marker again', async () => {
  const f = setup();
  await f.workspace.loadAudio(audioFile('kick.wav', 96000));
  const localization = setupI18n(f.pinia, { storage: null, locales: ['en'] });
  onTestFinished(() => localization.stop());
  const wrapper = mount(ApplicationMenu, { global: { plugins: [f.pinia, localization.i18n] } });
  const open = () => wrapper.findAll('.menu-popup:not([hidden])');
  const poll = controller(f, wrapper.vm);
  // Menu opens the first menu.
  await poll([MENU]);
  await poll();
  expect(open()).toHaveLength(1);
  // B closes the menu and gives the controller back to the editor at once.
  await poll([B]);
  await poll();
  expect(open()).toHaveLength(0);
  expect(wrapper.vm.isActive()).toBe(false);
  f.editor.setCursorTick(48);
  await poll([A]);
  await poll();
  expect(f.editor.ticks).toEqual([48]);
});
