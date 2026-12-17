import { expect, test, type Page } from '@playwright/test';
import { wavFile } from '../support/audio';
import { expectViewportLayout } from './layout-assertions';
import { collectErrors, pick } from './pages';

// A phone: a touch screen is the main pointer.
test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});

type Point = readonly [x: number, y: number];
/**
 * Fingers through the DevTools protocol of Chromium: Playwright taps with one finger only.
 * `drag` puts the fingers down at `from`, keeps them there for `holdMs`, moves them to `to` in
 * steps and lifts them. The steps come 16 ms apart, as from a 60 Hz screen: after moves with no
 * time between them, Chromium ignores the next tap.
 */
async function fingers(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: readonly Point[]) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    });
  async function drag(from: readonly Point[], to: readonly Point[], holdMs = 0): Promise<void> {
    await send('touchStart', from);
    if (holdMs) await page.waitForTimeout(holdMs);
    const steps = 8;
    for (let step = 1; step <= steps; step++) {
      await send(
        'touchMove',
        from.map(([x, y], index) => [
          x + ((to[index][0] - x) * step) / steps,
          y + ((to[index][1] - y) * step) / steps,
        ]),
      );
      await page.waitForTimeout(16);
    }
    await send('touchEnd', []);
  }
  return { drag };
}

test('edits markers and moves the view with fingers on a phone', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
  // A finger cannot drop a file: the empty timeline has a button that opens the audio.
  await expect(page.locator('.timeline-empty')).toContainText('No audio loaded');
  await expect(page.locator('.timeline-empty .empty-drop')).toBeHidden();
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open audio…', exact: true }).tap();
  await (
    await choosing
  ).setFiles({
    name: 'beat.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(wavFile([new Int16Array(48000 * 16)])),
  });
  const timeline = page.locator('.timeline-viewport');
  await expect(timeline).toHaveAttribute('aria-busy', 'false');
  // The toolbar buttons are 40 pixels high for a finger. The menus have the same commands.
  const tool = (command: string) =>
    page.locator(`.toolbar-row .toolbar-button[data-command="${command}"]`);
  const add = tool('place-marker');
  expect((await add.boundingBox())?.height).toBeGreaterThanOrEqual(40);
  // Without snapping, each position is its own tick.
  await tool('toggle-snap').tap();
  await expect(tool('toggle-snap')).toHaveAttribute('aria-pressed', 'false');
  const view = await timeline.boundingBox();
  if (!view) throw new Error('Missing timeline');
  const y = view.y + view.height / 2;
  const markers = page.locator('.status-markers');
  const remove = tool('delete-selection');
  // A tap adds a marker. A tap 12 pixels beside it selects the marker and adds none.
  await page.touchscreen.tap(view.x + 120, y);
  await expect(markers).toHaveText('Markers: 1');
  await expect(remove).toBeDisabled();
  await page.touchscreen.tap(view.x + 132, y);
  await expect(remove).toBeEnabled();
  await expect(markers).toHaveText('Markers: 1');
  // A long press away from the markers clears the selection. A long press and a drag over
  // the marker select it, and Delete removes it.
  const { drag } = await fingers(page);
  await drag([[view.x + 300, y]], [[view.x + 300, y]], 700);
  await expect(remove).toBeDisabled();
  await drag([[view.x + 60, y]], [[view.x + 200, y]], 700);
  await expect(remove).toBeEnabled();
  await remove.tap();
  await expect(markers).toHaveText('Markers: 0');
  // A tap on the ruler moves the cursor to the tick there. The splitter above the ruler and the
  // timeline below it take no taps away from the ruler.
  const scale = await page.locator('.timeline-ruler').boundingBox();
  if (!scale) throw new Error('Missing ruler');
  const cursor = page.locator('.status-cursor');
  const tickAt = async (x: number) => {
    const before = await cursor.textContent();
    await page.touchscreen.tap(scale.x + x, scale.y + scale.height / 2);
    await expect.poll(() => cursor.textContent()).not.toBe(before);
    return Number((await cursor.textContent())?.match(/tick (\d+)/)?.[1]);
  };
  const span = async () => {
    const [left, right] = [await tickAt(100), await tickAt(300)];
    return { left, ticks: right - left };
  };
  // Two fingers that spread to twice their distance zoom in two times.
  const start = await span();
  await drag(
    [
      [view.x + 150, y],
      [view.x + 250, y],
    ],
    [
      [view.x + 100, y],
      [view.x + 300, y],
    ],
  );
  const zoomed = await span();
  expect(zoomed.ticks).toBeGreaterThan(start.ticks * 0.4);
  expect(zoomed.ticks).toBeLessThan(start.ticks * 0.6);
  // Two fingers that move 100 pixels to the left move the view, at the same zoom.
  await drag(
    [
      [view.x + 200, y - 40],
      [view.x + 300, y + 40],
    ],
    [
      [view.x + 100, y - 40],
      [view.x + 200, y + 40],
    ],
  );
  const moved = await span();
  expect(moved.left).toBeGreaterThan(zoomed.left + zoomed.ticks * 0.4);
  expect(Math.abs(moved.ticks - zoomed.ticks)).toBeLessThanOrEqual(1);
  // A tap on the track overview, just below the Mute button, does not mute the track.
  const mute = page.getByRole('button', { name: 'Mute track', exact: true });
  const muteBox = await mute.boundingBox();
  if (!muteBox) throw new Error('Missing Mute button');
  await page.touchscreen.tap(muteBox.x + muteBox.width / 2, muteBox.y + muteBox.height + 6);
  await expect(mute).toHaveAttribute('aria-pressed', 'false');
  // The fingers added no marker, and the page itself did not zoom.
  await expect(markers).toHaveText('Markers: 0');
  expect(await page.evaluate(() => visualViewport?.scale)).toBe(1);
  // Add marker on the toolbar adds one marker at the cursor.
  await add.tap();
  await expect(markers).toHaveText('Markers: 1');
  await expectViewportLayout(page);
  await page.screenshot({ path: test.info().outputPath('touch-phone.png') });
  expect(errors).toEqual([]);
});

test('keeps room for the track name in the narrow row of a phone', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await pick(
    page,
    'Open audio…',
    'Kick and snare loop 120 BPM.wav',
    wavFile([new Int16Array(48000)]),
  );
  await expect(page.locator('.timeline-viewport')).toHaveAttribute('aria-busy', 'false');
  // The sample format and the track icon hide, so the name gets room beside the controls.
  const name = page.locator('.track-name');
  await expect(name).toContainText('Kick and snare loop');
  await expect(page.locator('.track-format')).toBeHidden();
  expect((await name.boundingBox())?.width).toBeGreaterThanOrEqual(80);
  // The controls stay inside the row.
  const info = page.locator('.track-info');
  expect(await info.evaluate((row) => row.scrollWidth - row.clientWidth)).toBe(0);
  expect(errors).toEqual([]);
});
