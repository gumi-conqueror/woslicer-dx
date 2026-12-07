import { expect, test } from '@playwright/test';
import { collectErrors } from './pages';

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
  await expect.poll(open).toEqual(['panel-source', 'panel-processing']);
  await page.reload();
  await expect.poll(open).toEqual(['panel-source', 'panel-processing']);
  await expect(page.getByRole('button', { name: 'Slice processing', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(errors).toEqual([]);
});
