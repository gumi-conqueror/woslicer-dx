import { expect, test } from '@playwright/test';
import { wavFile } from '../support/audio';
import { collectErrors, pick } from './pages';

test('switches a track off with its header power button, on from the source panel and off with Undo', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await pick(page, 'Open', 'kick.wav', wavFile([new Int16Array(48000 * 2)]));
  const timeline = page.locator('.timeline-viewport');
  await expect(timeline).toHaveAttribute('aria-busy', 'false');
  const power = page.getByRole('button', { name: 'Track on', exact: true });
  await page.getByRole('button', { name: 'Source', exact: true }).click();
  const source = page.locator('.source-info');
  await expect(power).toHaveAttribute('aria-pressed', 'true');
  await power.click();
  await expect(power).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.track-format')).toHaveCount(0);
  await expect(source).toContainText('Track off. The audio is not loaded: kick.wav');
  // The source panel switches the track on, and the page reads the file again.
  await source.getByRole('button', { name: 'Turn track on', exact: true }).click();
  await expect(power).toHaveAttribute('aria-pressed', 'true');
  await expect(source).toContainText('48000 Hz');
  // Undo switches the track off again.
  await timeline.focus();
  await page.keyboard.press('Control+z');
  await expect(power).toHaveAttribute('aria-pressed', 'false');
  await expect(source).toContainText('Track off.');
  expect(errors).toEqual([]);
});
