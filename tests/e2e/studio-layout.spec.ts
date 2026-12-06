import { expect, test } from '@playwright/test';
import { expectViewportLayout } from './layout-assertions';
import { inSettings, pick } from './pages';
import { wavFile } from '../support/audio';

test('toggles ordered modules without losing drafts and integrates the track overview', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('.window-titlebar')).toBeVisible();
  await expect(page.locator('.window-controls')).toHaveCount(0);
  const samples = Int16Array.from({ length: 48000 * 8 }, (_, index) =>
    Math.round(Math.sin(index / 31) * Math.exp(-(index % 18000) / 5500) * 26000),
  );
  await pick(page, 'Open', 'Rhythm study.wav', wavFile([samples], 48000));
  await expect(page.locator('.track-name')).toContainText('Rhythm study');
  await expect(page.locator('.track-header .track-overview')).toBeVisible();
  const ruler = page.locator('.timeline-ruler');
  const scale = await ruler.boundingBox();
  if (!scale) throw new Error('Missing ruler');
  // A click at the left edge of the ruler moves the cursor there; the status bar shows its tick.
  const leftTick = async () => {
    await ruler.click({ position: { x: 2, y: 10 } });
    return Number(/tick (\d+)/.exec(await page.locator('.statusbar').innerText())?.[1]);
  };
  // Dragging the ruler left moves the view to later ticks, and back again.
  const dragRuler = async (from: number, to: number) => {
    await page.mouse.move(scale.x + from, scale.y + 10);
    await page.mouse.down();
    await page.mouse.move(scale.x + to, scale.y + 10, { steps: 4 });
    await page.mouse.up();
  };
  await dragRuler(scale.width * 0.8, 10);
  expect(await leftTick()).toBeGreaterThan(0);
  await dragRuler(10, scale.width * 0.8);
  expect(await leftTick()).toBe(0);
  // Clicking or dragging the track overview also moves the view.
  const overview = page.locator('.track-overview');
  const thumbnail = await overview.boundingBox();
  if (!thumbnail) throw new Error('Missing track overview');
  await overview.click({ position: { x: thumbnail.width * 0.5, y: 18 } });
  expect(await leftTick()).toBeGreaterThan(0);
  await page.mouse.move(thumbnail.x + thumbnail.width * 0.5, thumbnail.y + 18);
  await page.mouse.down();
  await page.mouse.move(thumbnail.x, thumbnail.y + 18);
  await page.mouse.up();
  expect(await leftTick()).toBe(0);
  await page.getByRole('button', { name: 'Close: Source', exact: true }).click();
  await page.getByRole('button', { name: 'Output', exact: true }).click();
  const name = page.locator('.output-panel input').first();
  await name.fill('studio-cuts');
  await name.press('Tab');
  const before = await page.locator('.timeline-viewport').boundingBox();
  if (!before) throw new Error('Missing waveform viewport');
  await page.getByRole('button', { name: 'Close: Output', exact: true }).click();
  await expect(page.locator('.side-panel')).toHaveClass(/is-collapsed/);
  await expect(page.locator('.output-panel')).toBeHidden();
  await expect
    .poll(async () => (await page.locator('.timeline-viewport').boundingBox())?.width ?? 0)
    .toBeGreaterThan(before.width + 200);
  await page.getByRole('button', { name: 'Output', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.output-panel')).toBeVisible();
  await expect(name).toHaveValue('studio-cuts');
  await page.getByRole('button', { name: 'Source', exact: true }).click();
  const order = () =>
    page
      .locator('.workspace-module:visible')
      .evaluateAll((elements) => elements.map((element) => element.id));
  await expect.poll(order).toEqual(['panel-output', 'panel-source']);
  const leftBefore = await page.locator('#panel-output').boundingBox();
  if (!leftBefore) throw new Error('Missing output module');
  // Closing the rightmost module lets the module on its left move to the rail.
  await page.getByRole('button', { name: 'Source', exact: true }).click();
  await expect.poll(order).toEqual(['panel-output']);
  await expect
    .poll(async () => (await page.locator('#panel-output').boundingBox())?.x ?? 0)
    .toBeGreaterThan(leftBefore.x + 200);
  await page.getByRole('button', { name: 'Source', exact: true }).click();
  await expect.poll(order).toEqual(['panel-output', 'panel-source']);
  const railWidth = await page
    .locator('.panel-switches')
    .evaluate((element) => element.clientWidth);
  await page.getByRole('button', { name: 'BMHelper', exact: true }).click();
  await expect.poll(order).toEqual(['panel-output', 'panel-source', 'panel-bmhelper']);
  await expect
    .poll(() =>
      overview.evaluate((element) =>
        Math.abs(element.clientWidth - (element.parentElement?.clientWidth ?? 0)),
      ),
    )
    .toBeLessThanOrEqual(1);
  await expect(page.getByRole('button', { name: 'BMHelper', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(await page.locator('.panel-switches').evaluate((element) => element.clientWidth)).toBe(
    railWidth,
  );
  // A fourth module replaces the oldest one, and reopening becomes the newest.
  await page.getByRole('button', { name: 'Band detect', exact: true }).click();
  await expect.poll(order).toEqual(['panel-source', 'panel-bmhelper', 'panel-detect']);
  await expect(page.getByRole('button', { name: 'Output', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await page.getByRole('button', { name: 'Output', exact: true }).click();
  await expect.poll(order).toEqual(['panel-bmhelper', 'panel-detect', 'panel-output']);
  await expect(name).toHaveValue('studio-cuts');
  await expect(page.getByRole('button', { name: 'Source', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await page.getByRole('button', { name: 'Band detect', exact: true }).click();
  await expect.poll(order).toEqual(['panel-bmhelper', 'panel-output']);
  await page.getByRole('button', { name: 'BMHelper', exact: true }).click();
  await page.getByRole('button', { name: 'Output', exact: true }).click();
  await page.getByRole('button', { name: 'Source', exact: true }).click();
  await expectViewportLayout(page);
  await inSettings(page, () =>
    page.locator('.settings-theme').getByText('Dark', { exact: true }).click(),
  );
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.getAnimations().filter((animation) => animation.playState === 'running').length,
      ),
    )
    .toBe(0);
  await expectViewportLayout(page);
  await page.screenshot({ path: test.info().outputPath('studio-dark.png') });
  await page.locator('.timeline-viewport').focus();
  await page.evaluate(() => {
    for (let index = 0; index < 80; index++) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', cancelable: true }));
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, cancelable: true }),
      );
    }
  });
  await page.getByRole('button', { name: 'Markers', exact: true }).click();
  await page.setViewportSize({ width: 1280, height: 600 });
  const shortHeight = await page
    .locator('.marker-viewport')
    .evaluate((element) => element.clientHeight);
  await page.setViewportSize({ width: 1280, height: 1100 });
  await expect
    .poll(() => page.locator('.marker-viewport').evaluate((element) => element.clientHeight))
    .toBeGreaterThan(shortHeight + 400);
  await expect.poll(() => page.locator('.marker-row').count()).toBeGreaterThan(22);
  const rows = await page.locator('.marker-row').evaluateAll((elements) =>
    elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return { left: rect.left, width: rect.width };
    }),
  );
  expect(new Set(rows.map((row) => row.left)).size).toBe(1);
  expect(new Set(rows.map((row) => row.width)).size).toBe(1);
  await expectViewportLayout(page);
  await page.screenshot({ path: test.info().outputPath('cuts-adaptive.png') });
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  await page.getByRole('menuitem', { name: 'User guide and shortcuts', exact: true }).click();
  const help = page.getByRole('dialog');
  // Shortcuts are key caps; outside macOS the primary key is Ctrl.
  await expect(help.locator('kbd', { hasText: /^Ctrl$/ }).first()).toBeVisible();
  await expect(help).toContainText('Add marker without snapping');
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  await page.locator('.timeline-viewport').focus();
  await page.keyboard.press('F1');
  await expect(help).toBeVisible();
});

test('keeps the newest modules that fit a narrow window', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 720 });
  await page.goto('/');
  for (const label of ['Output', 'Markers', 'BMHelper', 'Band detect'])
    await page.getByRole('button', { name: label, exact: true }).click();
  // Modules use the full width and evict the oldest instead of scrolling.
  const order = () =>
    page
      .locator('.workspace-module:visible')
      .evaluateAll((elements) => elements.map((element) => element.id));
  await expect.poll(order).toEqual(['panel-cuts', 'panel-bmhelper', 'panel-detect']);
  expect(
    await page
      .locator('.panel-modules')
      .evaluate((element) => element.scrollWidth - element.clientWidth),
  ).toBeLessThanOrEqual(1);
  await expectViewportLayout(page);
  // A narrower window closes the oldest module. A wider window does not open it again.
  await page.setViewportSize({ width: 680, height: 720 });
  await expect.poll(order).toEqual(['panel-bmhelper', 'panel-detect']);
  await expect(page.getByRole('button', { name: 'Markers', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect.poll(order).toEqual(['panel-bmhelper', 'panel-detect']);
});

test('keeps a very narrow window from scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 800 });
  await page.goto('/');
  const height = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((element) => element.getBoundingClientRect().height);
  // A closed panel is only the row of switches under the editor column.
  await page.getByRole('button', { name: 'Source', exact: true }).click();
  await expect(page.locator('.side-panel')).toHaveClass(/is-collapsed/);
  expect(await height('.side-panel')).toBeLessThanOrEqual((await height('.panel-switch')) + 4);
  await expectViewportLayout(page);
  // A tall panel takes at most half of the workspace and scrolls inside.
  await page.getByRole('button', { name: 'Output', exact: true }).click();
  const content = page.locator('#panel-output .panel-content');
  await expect(content).toBeVisible();
  expect(await content.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(
    true,
  );
  expect(await height('.side-panel')).toBeLessThanOrEqual((await height('.workspace')) / 2 + 1);
  await expectViewportLayout(page);
});

test('draws the retro icons with the frame of each display scale', async ({ browser }, info) => {
  const scales = info.project.name === 'low' ? [1, 1.25] : [2, 1.5];
  for (const dpr of scales) {
    const context = await browser.newContext({
      baseURL: info.project.use.baseURL,
      deviceScaleFactor: dpr,
      locale: 'en-US',
    });
    try {
      const page = await context.newPage();
      await page.addInitScript(() => localStorage.setItem('woslicer.theme', 'classic'));
      await page.goto('/');
      // The build inlines the frames, and the page policy allows inline images.
      const frames = page.locator('.panel-switch img');
      await expect(frames).toHaveCount(6);
      const size = dpr >= 1.75 ? 32 : dpr >= 1.25 ? 24 : 16;
      await expect
        .poll(() =>
          frames.evaluateAll((images) =>
            images.map((image) => (image as HTMLImageElement).naturalWidth),
          ),
        )
        .toEqual(Array.from({ length: 6 }, () => size));
      // The empty timeline shows the retro picture, which is two times as large as an icon.
      await expect
        .poll(() =>
          page
            .locator('.empty-prompt img')
            .evaluate((image) => (image as HTMLImageElement).naturalWidth),
        )
        .toBe(size * 2);
    } finally {
      await context.close();
    }
  }
});

test('keeps a dialog that is higher than a short window inside the window', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 460 });
  await page.goto('/');
  /** The open dialog is in the window, and its overlay does not scroll. */
  const expectDialogInWindow = async () => {
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document.getAnimations().filter((animation) => animation.playState === 'running')
              .length,
        ),
      )
      .toBe(0);
    const layout = await page.evaluate(() => {
      const overlay = [...document.querySelectorAll('.el-overlay-dialog')].find(
        (element) => element.clientHeight > 0,
      );
      const box = overlay?.querySelector('.el-dialog')?.getBoundingClientRect();
      return {
        height: innerHeight,
        scroll: overlay ? overlay.scrollHeight - overlay.clientHeight : NaN,
        top: box?.top ?? NaN,
        bottom: box?.bottom ?? NaN,
      };
    });
    expect(layout.scroll).toBe(0);
    expect(layout.top).toBeGreaterThanOrEqual(0);
    expect(layout.bottom).toBeLessThanOrEqual(layout.height);
  };
  // The key list in the settings is higher than the window: the list scrolls.
  await page.locator('.menu-trigger').nth(4).click();
  await page.locator('[data-command="input-settings"]').click();
  const settings = page.getByRole('dialog', { name: 'Settings', exact: true });
  await settings.getByRole('tab', { name: 'Keyboard / mouse', exact: true }).click();
  await expectDialogInWindow();
  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
  // The About window is higher than the window: its body scrolls, and its Close button stays visible.
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  await page.getByRole('menuitem', { name: 'About', exact: true }).click();
  const about = page.getByRole('dialog', { name: 'About', exact: true });
  await expectDialogInWindow();
  await expect(about.getByRole('button', { name: 'Close', exact: true })).toBeInViewport();
  await expectViewportLayout(page);
});

test('closes the box that tells where the data is stored with a click outside it or Escape', async ({
  page,
}) => {
  await page.goto('/');
  const box = page.getByRole('dialog', { name: 'Where data is stored', exact: true });
  const open = async () => {
    await page.getByRole('button', { name: 'Help', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Where data is stored', exact: true }).click();
    await expect(box).toBeVisible();
  };
  await open();
  // A click on the dark area at the left edge of the window, outside the box.
  await page.mouse.click(8, 320);
  await expect(box).toBeHidden();
  await open();
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();
});

test('shows a tooltip at the right edge of the window at the full width of its text', async ({
  page,
}) => {
  await page.goto('/');
  // The panel switches are at the right edge of the window.
  await page.locator('.panel-switch').first().hover();
  const tip = page.locator('.title-tip');
  await expect(tip).toBeVisible();
  const box = await tip.boundingBox();
  if (!box) throw new Error('Missing tooltip');
  // The tooltip moves left until it is 4 pixels from the edge of the window.
  expect(box.x).toBeGreaterThanOrEqual(4);
  expect(Math.round(box.x + box.width)).toBeLessThanOrEqual((page.viewportSize()?.width ?? 0) - 4);
  // At the left edge of the window, the tooltip has all the width that its text needs.
  const fullWidth = await tip.evaluate((element) => {
    element.style.left = '0px';
    return element.getBoundingClientRect().width;
  });
  expect(box.width).toBeCloseTo(fullWidth, 0);
});
