import { expect, test, type Locator } from '@playwright/test';

// Headless Chromium draws no scroll bars while it has this flag.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

/** The width of the vertical scroll bar of `element`, in CSS pixels. */
function scrollBarWidth(element: Locator): Promise<number> {
  return element.evaluate((node) => {
    const style = getComputedStyle(node);
    const borders = parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
    return (node as HTMLElement).offsetWidth - node.clientWidth - borders;
  });
}

test('draws the wide scroll bars of classic Windows only in the classic theme', async ({
  page,
}) => {
  await page.goto('/');
  await page.locator('.menu-trigger').nth(4).click();
  await page.locator('[data-command="input-settings"]').click();
  const settings = page.getByRole('dialog', { name: 'Settings', exact: true });
  const openTab = (name: string) => settings.getByRole('tab', { name, exact: true }).click();
  const keyList = settings.locator('.settings-scroll:visible');

  // The other themes have a thin scroll bar.
  await openTab('Keyboard / mouse');
  expect(await scrollBarWidth(keyList)).toBeLessThan(16);
  await openTab('Appearance');
  await settings.locator('.settings-theme').getByText('Classic', { exact: true }).click();
  await openTab('Keyboard / mouse');
  expect(await scrollBarWidth(keyList)).toBe(16);

  // The list of a select has the same scroll bar, not the thin bar of Element Plus.
  await openTab('Command wheel');
  await settings.locator('.wheel-settings .el-select').first().click();
  const dropdown = page.locator('.el-select-dropdown:visible');
  const list = dropdown.locator('.el-scrollbar__wrap');
  await list.hover();
  expect(await scrollBarWidth(list)).toBe(16);
  const bars = dropdown.locator('.el-scrollbar__bar');
  await expect(bars).toHaveCount(2);
  for (const bar of await bars.all()) await expect(bar).toBeHidden();
});
