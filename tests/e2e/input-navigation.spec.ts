import { expect, test } from '@playwright/test';
import { expectViewportLayout } from './layout-assertions';
import { fakeGamepad } from './pages';
import { wavFile } from '../support/audio';

test('navigates menus during audio loading and keeps the help input view manual', async ({
  page,
}) => {
  const { hold, press } = await fakeGamepad(page);
  await page.goto('/');
  await page.locator('.track-number').click();
  // Hold the real decoder's script request so all navigation below happens
  // during loading, independent of machine speed or audio file size.
  let resumeDecoding = () => {};
  const decoderReady = new Promise<void>((resolve) => {
    resumeDecoding = resolve;
  });
  await page.route(/\/audio\.worker-[^/]+\.js$/, async (route) => {
    await decoderReady;
    await route.continue();
  });
  const choosing = page.waitForEvent('filechooser');
  await page.keyboard.press('Alt+p');
  await expect(page.getByRole('menu', { name: 'Project', exact: true })).toBeVisible();
  await page.keyboard.press('a');
  const samples = new Int16Array(48000 * 8);
  await (
    await choosing
  ).setFiles({
    name: 'controller.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(wavFile([samples], 48000)),
  });
  await expect(page.locator('.track-loading')).toBeVisible();
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  await expect(page.getByRole('menu', { name: 'Help', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'BMHelper', exact: true }).click();
  await expect(page.locator('#panel-bmhelper')).toBeVisible();
  const bpm = page.getByRole('spinbutton', { name: 'BPM', exact: true });
  await bpm.fill('175');
  await bpm.press('Tab');
  await page.locator('.track-number').click();
  await page.keyboard.press('Alt');
  await expect(page.getByRole('button', { name: 'Project', exact: true })).toBeFocused();
  await page.keyboard.press('h');
  await expect(
    page.getByRole('menuitem', { name: 'User guide and shortcuts', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('g');
  const guide = page.getByRole('dialog', { name: 'User guide and shortcuts', exact: true });
  await expect(guide).toBeVisible();
  const keyboard = guide.getByRole('button', { name: 'Keyboard / mouse', exact: true });
  const controller = guide.getByRole('button', { name: 'Xbox controller', exact: true });
  await expect(keyboard).toHaveAttribute('aria-pressed', 'true');
  await keyboard.focus();
  await press(15);
  await expect(controller).toBeFocused();
  // Controller activity changes the status, not the selected guide.
  await expect(page.locator('.input-device')).toHaveAttribute('data-device', 'gamepad');
  await expect(keyboard).toHaveAttribute('aria-pressed', 'true');
  await press(0);
  await expect(controller).toHaveAttribute('aria-pressed', 'true');
  // RB and LB switch the guides, as they switch the tabs of a dialog.
  const yuancon = guide.getByRole('button', { name: 'YuanCon', exact: true });
  await press(5);
  await expect(yuancon).toHaveAttribute('aria-pressed', 'true');
  await expect(yuancon).toBeFocused();
  await press(4);
  await expect(controller).toHaveAttribute('aria-pressed', 'true');
  await expect(controller).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('.input-device')).toHaveAttribute('data-device', 'keyboard');
  await expect(controller).toHaveAttribute('aria-pressed', 'true');
  await expect(guide.locator('.gamepad-icon').first()).toBeVisible();
  // RT scrolls the guide by a page, and the right stick scrolls it further.
  const scroll = guide.locator('[data-gamepad-scroll]');
  const scrollTop = () => scroll.evaluate((element) => element.scrollTop);
  await press(7);
  await expect.poll(scrollTop).toBeGreaterThan(0);
  const page1 = await scrollTop();
  await hold([], [0, 0, 0, 1]);
  await hold();
  await expect.poll(scrollTop).toBeGreaterThan(page1);
  await press(1);
  await expect(guide).toBeHidden();
  await press(9);
  await expect(page.getByRole('menu', { name: 'Project', exact: true })).toBeVisible();
  // Project, Edit, Track, View.
  await press(15);
  await press(15);
  await press(15);
  const view = page.getByRole('menu', { name: 'View', exact: true });
  await expect(view).toBeVisible();
  await expect(view.getByRole('img', { name: 'RS ↑', exact: true })).toBeVisible();
  // Unmapped editor buttons cannot leak through menu mode.
  await press(2);
  await expect(view).toBeVisible();
  // One press of B leaves the menu: the menu bar keeps no focus.
  await press(1);
  await expect(view).toBeHidden();
  await expect(
    page.getByRole('menubar').getByRole('button', { name: 'View', exact: true }),
  ).not.toBeFocused();
  await page.keyboard.press('Alt+h');
  await expect(page.getByRole('menu', { name: 'Help', exact: true })).toBeVisible();
  await page.keyboard.press('t');
  const support = page.getByRole('dialog', { name: 'Troubleshoot', exact: true });
  await expect(support).toBeVisible();
  // The web version explains how to delete this site's data.
  await expect(support).toContainText('cookies and site data');
  await expect(support.locator('pre')).toContainText('Xbox test controller');
  await expect(support.getByRole('button', { name: 'Recovery data', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(support).toBeHidden();
  await page.keyboard.press('Alt+h');
  await expect(page.getByRole('menu', { name: 'Help', exact: true })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Open data folder', exact: true })).toHaveCount(
    0,
  );
  // The web version explains where the browser keeps its data.
  await page.getByRole('menuitem', { name: 'Where data is stored', exact: true }).click();
  const hint = page.getByRole('dialog', { name: 'Where data is stored' });
  await expect(hint).toContainText('The web version has no data folder.');
  await hint.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(hint).toBeHidden();
  await page.keyboard.press('Alt+h');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expectViewportLayout(page);
  await expect(page.locator('.timeline-viewport')).toHaveAttribute('aria-busy', 'true');
  resumeDecoding();
  await expect(page.locator('.track-name')).toContainText('controller');
  await expect(page.locator('.timeline-viewport')).toHaveAttribute('aria-busy', 'false');
  await expect(bpm).toHaveValue('175');
  const statusbar = page.locator('.statusbar');
  // The controls panel lists the controller buttons while the controller is in use.
  await page.getByRole('button', { name: 'Controls', exact: true }).click();
  await page.locator('.track-number').click();
  // D-pad right moves one grid step; A adds a marker; X toggles the marker at the cursor.
  await press(15);
  await expect(statusbar).toContainText('tick 24');
  const controls = page.locator('#panel-controls');
  await expect(controls.getByRole('heading', { name: 'Controller buttons' })).toBeVisible();
  await expect(controls).toContainText('Add marker at playhead or cursor');
  await press(0);
  await expect(statusbar).toContainText('Markers: 1');
  await press(2);
  await expect(statusbar).toContainText('Markers: 0');
  await press(2);
  await expect(statusbar).toContainText('Markers: 1');
  // The left stick down and up moves by measures.
  await hold([], [0, 0.6, 0, 0]);
  await hold();
  await expect(statusbar).toContainText('tick 216');
  await hold([], [0, -0.6, 0, 0]);
  await hold();
  await expect(statusbar).toContainText('tick 24');
  // A tap on View keeps the wheel open; D-pad left points at Undo and A runs it.
  await press(8);
  const wheel = page.getByRole('menu', { name: 'Command wheel', exact: true });
  await expect(wheel).toBeVisible();
  // The right stick points; back at its center it deselects.
  await hold([], [0, 0, 1, 0]);
  await expect(wheel.locator('.wheel-slot.selected')).toHaveText('Redo');
  await hold();
  await expect(wheel.locator('.wheel-slot.selected')).toHaveCount(0);
  await press(14);
  await expect(wheel.locator('.wheel-slot.selected')).toHaveText('Undo');
  await press(0);
  await expect(wheel).toBeHidden();
  await expect(statusbar).toContainText('Markers: 0');
  // Keyboard: hold R, move the mouse right toward Redo and release R.
  await page.mouse.move(640, 400);
  await page.keyboard.down('r');
  await expect(wheel).toBeVisible();
  await page.mouse.move(760, 400);
  await expect(wheel.locator('.wheel-slot.selected')).toHaveText('Redo');
  await page.keyboard.up('r');
  await expect(wheel).toBeHidden();
  await expect(statusbar).toContainText('Markers: 1');
  // Hold LT: D-pad left undoes and D-pad right redoes.
  await hold([6]);
  await hold([6, 14]);
  await hold();
  await expect(statusbar).toContainText('Markers: 0');
  await hold([6]);
  await hold([6, 15]);
  await hold();
  await expect(statusbar).toContainText('Markers: 1');
  await press(7);
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await press(7);
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});
