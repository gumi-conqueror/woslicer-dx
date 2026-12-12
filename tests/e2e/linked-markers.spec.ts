import { expect, test } from '@playwright/test';
import { wavFile } from '../support/audio';
import { collectErrors, pick } from './pages';

test('shares markers with a new track and lists the markers of all tracks', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  const tone = wavFile([new Int16Array(48000 * 4)]);
  await pick(page, 'Open', 'kick.wav', tone);
  await expect(page.locator('.timeline-viewport')).toHaveAttribute('aria-busy', 'false');
  const timeline = page.locator('.timeline-viewport');
  await timeline.focus();
  // Two grid steps right, then add a marker at tick 48.
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('z');
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Track', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Add audio track…', exact: true }).click();
  await (
    await choosing
  ).setFiles({ name: 'snare.wav', mimeType: 'audio/wav', buffer: Buffer.from(tone) });
  await expect(page.locator('.track-name')).toHaveCount(2);
  // With two tracks, the number of a track shows a grip on hover and moves the track.
  const numbers = page.locator('.track-number');
  await numbers.nth(1).hover();
  await expect(numbers.nth(1).locator('.track-grip')).toBeVisible();
  await expect(numbers.nth(1).locator('.track-index')).toBeHidden();
  await expect(numbers.nth(1)).toHaveCSS('cursor', 'move');
  const from = await numbers.nth(1).boundingBox();
  const to = await numbers.nth(0).boundingBox();
  if (!from || !to) throw new Error('Missing track numbers');
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 4, { steps: 4 });
  await expect(page.locator('.track-drop-line')).toBeVisible();
  await expect(page.locator('.track-list')).toHaveCSS('cursor', 'move');
  await page.mouse.up();
  await expect(page.locator('.track-name')).toHaveText(['snare', 'kick']);
  await timeline.focus();
  await page.keyboard.press('Control+z');
  await expect(page.locator('.track-name')).toHaveText(['kick', 'snare']);
  // The Edit menu shows with a check mark that the tracks share their markers.
  const edit = page.getByRole('button', { name: 'Edit', exact: true });
  const shared = page.getByRole('menuitemcheckbox', {
    name: 'Share markers across tracks',
    exact: true,
  });
  await edit.click();
  await expect(shared).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Markers', exact: true }).click();
  const list = page.getByTestId('marker-list');
  await expect(list.locator('.marker-row')).toHaveCount(1);
  await expect(list.getByRole('button', { name: '1: linked marker' })).toBeVisible();
  await expect(list.getByRole('button', { name: '2: linked marker' })).toBeVisible();
  // Track markers: a new marker stays on the current track.
  await edit.click();
  await shared.click();
  await edit.click();
  await expect(shared).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('Escape');
  await timeline.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('z');
  await expect(list.locator('.marker-row')).toHaveCount(2);
  await expect(list.getByRole('button', { name: '1: no marker' })).toBeVisible();
  await expect(list.getByRole('button', { name: '2: marker' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('linked-markers.png') });
  expect(errors).toEqual([]);
});
