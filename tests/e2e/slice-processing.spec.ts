import { expect, test } from '@playwright/test';
import { wavFile } from '../support/audio';
import { collectErrors, pick } from './pages';

test('switches the fade-out off and keeps the slice processing panel open after a new start', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Slice processing', exact: true }).click();
  const panel = page.locator('#panel-processing');
  await expect(panel).toBeVisible();
  const length = panel.getByRole('spinbutton', { name: 'Length ms' });
  await length.fill('40');
  await length.press('Tab');
  // Off: the length stays, and its field is gray until the fade-out is on again.
  await panel.getByText('Fade-out', { exact: true }).click();
  await expect(panel.getByRole('checkbox', { name: 'Fade-out' })).not.toBeChecked();
  await expect(length).toBeDisabled();
  await expect(length).toHaveValue('40');
  await expect(panel.getByRole('spinbutton', { name: 'Level dB' })).toBeEnabled();
  const open = () =>
    page
      .locator('.workspace-module:visible')
      .evaluateAll((elements) => elements.map((element) => element.id));
  // No panel is open at the first start, so the slice processing panel is the only open panel.
  await expect.poll(open).toEqual(['panel-processing']);
  await page.reload();
  await expect.poll(open).toEqual(['panel-processing']);
  await expect(page.getByRole('button', { name: 'Slice processing', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(errors).toEqual([]);
});

test('previews a slice that the audio worker renders', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  const tone = Int16Array.from({ length: 48000 * 2 }, (_, index) =>
    Math.round(Math.sin(index / 8) * 16000),
  );
  await pick(page, 'Open', 'tone.wav', wavFile([tone]));
  const timeline = page.locator('.timeline-viewport');
  await expect(timeline).toHaveAttribute('aria-busy', 'false');
  await timeline.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('z');
  await page.keyboard.press('p');
  // The status changes when the page plays the slice that the worker sent.
  await expect(page.getByRole('status')).toHaveText('Preview slice 000 (tick 24)');
  expect(errors).toEqual([]);
});
