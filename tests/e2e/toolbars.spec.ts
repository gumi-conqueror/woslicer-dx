import { expect, test } from '@playwright/test';
import { collectErrors } from './pages';

test('moves unlocked toolbars by their grips and keeps the order after a new start', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto('/');
  const order = () =>
    page
      .locator('.toolbar-area > .toolbar')
      .evaluateAll((bars) => bars.map((bar) => bar.getAttribute('data-toolbar')));
  await expect.poll(order).toEqual(['edit', 'timing', 'playback']);
  // Locked toolbars have no grips.
  await expect(page.locator('.toolbar-grip')).toHaveCount(0);
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Lock toolbars', exact: true }).click();
  const grip = await page.locator('[data-toolbar="playback"] .toolbar-grip').boundingBox();
  const edit = await page.locator('[data-toolbar="edit"]').boundingBox();
  if (!grip || !edit) throw new Error('Missing toolbars');
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(edit.x + 20, edit.y + edit.height / 2, { steps: 4 });
  // A line shows where the toolbar lands: before the toolbar under the pointer.
  await expect(page.locator('[data-toolbar="edit"]')).toHaveClass(/drop-before/);
  await expect(page.locator('.toolbar-area')).toHaveCSS('cursor', 'move');
  await page.mouse.up();
  await expect.poll(order).toEqual(['playback', 'edit', 'timing']);
  // The arrow keys on a grip move its toolbar too.
  await page.locator('[data-toolbar="timing"] .toolbar-grip').focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(order).toEqual(['playback', 'timing', 'edit']);
  await expect(page.locator('[data-toolbar="timing"] .toolbar-grip')).toBeFocused();
  await page.reload();
  await expect.poll(order).toEqual(['playback', 'timing', 'edit']);
  await expect(page.locator('.toolbar-grip')).toHaveCount(3);
  expect(errors).toEqual([]);
});
