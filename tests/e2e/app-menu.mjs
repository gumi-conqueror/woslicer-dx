// The application menu and the Settings dialog, for the browser checks in tests/e2e and
// scripts/verify-fonts.mjs. The selectors depend on neither the interface language nor the
// order of the menus.

/**
 * Opens the menu that has the command `id` (its data-command) and chooses the command.
 * @param {import('@playwright/test').Page} page
 * @param {string} id
 */
export async function chooseMenuCommand(page, id) {
  const command = `[data-command="${id}"]`;
  const menu = page.locator('.menu-group', { has: page.locator(command) });
  await menu.locator('.menu-trigger').click();
  await menu.locator(command).click();
}

/**
 * Opens Tools → Settings and waits for its first tab, Appearance.
 * @param {import('@playwright/test').Page} page
 */
export async function openSettings(page) {
  await chooseMenuCommand(page, 'input-settings');
  await page.locator('.settings-theme').waitFor();
}

/**
 * Opens Tools → Settings, runs `choose` on the open dialog, then closes the dialog.
 * @param {import('@playwright/test').Page} page
 * @param {() => Promise<unknown>} choose
 */
export async function inSettings(page, choose) {
  await openSettings(page);
  await choose();
  await page.locator('.el-dialog__headerbtn').click();
  await page.locator('.settings-theme').waitFor({ state: 'hidden' });
}
