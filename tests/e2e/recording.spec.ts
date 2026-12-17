import { expect, test, type Page } from '@playwright/test';
import { wavFile } from '../support/audio';
import { expectViewportLayout } from './layout-assertions';
import { fakeGamepad } from './pages';
import { readFile } from 'node:fs/promises';
import { decodeProject } from '../../src/project/codec';

/** Sends one input report of the YuanCon: the pressed key bits and the turntable direction. */
type YuanconReport = (keys?: number, direction?: number) => Promise<unknown>;

/**
 * Replaces the gamepad and the YuanCon HID device, opens 30 seconds of silence and switches
 * recording on. Only hardware APIs are substituted: input readers, command dispatch and Web
 * Audio remain real.
 */
async function startRecording(page: Page) {
  page.setDefaultTimeout(5000);
  const { hold, press } = await fakeGamepad(page);
  await page.addInitScript(() => {
    class Controller extends EventTarget {
      vendorId = 0x1ccf;
      productId = 0x8048;
      collections = [{ usagePage: 1, usage: 4 }];
      opened = false;
      open() {
        this.opened = true;
        return Promise.resolve();
      }
      close() {
        this.opened = false;
        return Promise.resolve();
      }
    }
    const device = new Controller();
    const hid = new EventTarget();
    Object.defineProperty(hid, 'requestDevice', { value: () => Promise.resolve([device]) });
    Object.defineProperty(navigator, 'hid', { value: hid });
    window.addEventListener('recording-hid', (event) => {
      if (!(event instanceof CustomEvent) || !device.opened) return;
      const detail: unknown = event.detail;
      if (!Array.isArray(detail) || !detail.every((value) => typeof value === 'number')) return;
      const data = new DataView(new ArrayBuffer(15));
      data.setUint8(0, detail[0] ?? 0);
      data.setInt16(4, detail[1] ?? 0, true);
      const input = new Event('inputreport');
      Object.defineProperties(input, {
        device: { value: device },
        reportId: { value: 6 },
        data: { value: data },
      });
      device.dispatchEvent(input);
    });
    window.addEventListener('recording-disconnect', () => {
      const event = new Event('disconnect');
      Object.defineProperty(event, 'device', { value: device });
      device.opened = false;
      hid.dispatchEvent(event);
    });
  });
  const hid: YuanconReport = async (keys = 0, direction = 0) =>
    page.evaluate(
      (detail) => window.dispatchEvent(new CustomEvent('recording-hid', { detail })),
      [keys, direction],
    );
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.keyboard.press('Alt+p');
  await page.keyboard.press('a');
  const samples = new Int16Array(48000 * 30);
  await (
    await chooser
  ).setFiles({
    name: 'recording.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(wavFile([samples], 48000)),
  });
  const toggle = page.getByRole('button', { name: 'Record', exact: true });
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  return {
    hold,
    press,
    hid,
    play: page.getByRole('button', { name: 'Play', exact: true }),
    markers: page.locator('.status-markers'),
    cursor: page.locator('.status-cursor'),
  };
}

/** Holds Z, X and C (the recording keys 1, 3 and 5) together, then lets them go. */
async function pressKeyboardChord(page: Page): Promise<void> {
  for (const key of 'zxc') await page.keyboard.down(key);
  for (const key of 'zxc') await page.keyboard.up(key);
}

/** Opens Tools → YuanCon controller and connects the device. The dialog stays open. */
async function openYuanconController(page: Page) {
  await page.keyboard.press('Alt+t');
  await page.keyboard.press('y');
  const controller = page.getByRole('dialog', { name: 'YuanCon controller', exact: true });
  await controller.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(controller.getByRole('status')).toHaveText('Connected');
  return controller;
}

/** Connects the YuanCon, closes its dialog and returns to the track with every control up. */
async function connectYuancon(page: Page, hid: YuanconReport): Promise<void> {
  await openYuanconController(page);
  await page.keyboard.press('Escape');
  await page.locator('.track-number').click();
  await hid();
}

test('records with the keyboard keys and plays with Space while Q seeks back', async ({ page }) => {
  const { markers, play } = await startRecording(page);
  let count = 0;
  for (const key of 'zsxdcfv') {
    await page.keyboard.press('t');
    await page.keyboard.press(key);
    await expect(markers).toHaveText(`Markers: ${++count}`);
    await page.keyboard.press(key);
    await expect(markers).toHaveText(`Markers: ${count}`);
  }
  await page.keyboard.press('Space');
  await expect(play).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('q');
  await expect(play).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Space');
  await expect(play).toHaveAttribute('aria-pressed', 'false');
});

test('changes the playback speed with A and G and with the Xbox bumpers while recording', async ({
  page,
}) => {
  const { press } = await startRecording(page);
  const speed = page.locator('.value-rate');
  const initialSpeed = await speed.textContent();
  await page.keyboard.press('a');
  await expect(speed).not.toHaveText(initialSpeed ?? '');
  await page.keyboard.press('g');
  await expect(speed).toHaveText(initialSpeed ?? '');
  await press(4);
  await expect(speed).not.toHaveText(initialSpeed ?? '');
  await press(5);
  await expect(speed).toHaveText(initialSpeed ?? '');
});

test('records with Xbox buttons, seeks with turns of the left stick and plays with a held RT', async ({
  page,
}) => {
  const { hold, press, markers, cursor, play } = await startRecording(page);
  let count = 0;
  for (const button of [0, 1, 2, 3, 12, 14, 15]) {
    await page.keyboard.press('t');
    await press(button);
    await expect(markers).toHaveText(`Markers: ${++count}`);
  }
  await press(13);
  await expect(markers).toHaveText(`Markers: ${count}`);
  await page.keyboard.press('t');
  const beforeRotation = await cursor.textContent();
  await hold([], [1, 0, 0, 0]);
  await expect(markers).toHaveText(`Markers: ${count}`);
  await hold([], [0, 1, 0, 0]);
  await expect(cursor).not.toHaveText(beforeRotation ?? '');
  await hold([], [1, 0, 0, 0]);
  await expect(cursor).toHaveText(beforeRotation ?? '');
  await hold();
  // Holding RT starts playback after the long-press delay; the assertion waits for it.
  await hold([7]);
  await expect(play).toHaveAttribute('aria-pressed', 'true');
  await hold();
  await press(7);
  await expect(play).toHaveAttribute('aria-pressed', 'false');
});

test('records one marker for a chord of keyboard keys and for a chord of Xbox buttons', async ({
  page,
}) => {
  const { hold, markers } = await startRecording(page);
  await page.keyboard.press('t');
  await pressKeyboardChord(page);
  await expect(markers).toHaveText('Markers: 1');
  await page.keyboard.press('t');
  await hold([2, 0, 3, 1]);
  await hold();
  await expect(markers).toHaveText('Markers: 2');
});

test('runs Undo and Redo from the command wheel and opens the menus with Start while recording', async ({
  page,
}) => {
  const { hold, press, markers } = await startRecording(page);
  await page.keyboard.press('t');
  await page.keyboard.press('z');
  await expect(markers).toHaveText('Markers: 1');
  // Hold View, point with the right stick and release View: the wheel runs Undo, then Redo.
  const wheel = page.getByRole('menu', { name: 'Command wheel', exact: true });
  for (const [x, command, after] of [
    [-1, 'Undo', 0],
    [1, 'Redo', 1],
  ] as const) {
    await hold([8]);
    await expect(wheel).toBeVisible();
    await hold([8], [0, 0, x, 0]);
    await expect(wheel.locator('.wheel-slot.selected')).toHaveText(command);
    await hold([], [0, 0, x, 0]);
    await expect(wheel).toBeHidden();
    await hold();
    await expect(markers).toHaveText(`Markers: ${after}`);
  }
  const menu = page.getByRole('menu', { name: 'Project', exact: true });
  await press(9);
  await expect(menu).toBeVisible();
  await press(9);
  await expect(menu).toBeHidden();
});

test('connects the YuanCon and reverses its turntable in the controller dialog', async ({
  page,
}, testInfo) => {
  const { hid, markers } = await startRecording(page);
  const controller = await openYuanconController(page);
  await controller.screenshot({ path: testInfo.outputPath('yuancon-controller.png') });
  await controller.getByText('Reverse turntable direction', { exact: true }).click();
  await hid(0, 32767);
  await expect(controller.locator('.controller-preview span')).toHaveText('Reverse');
  await controller.getByText('Reverse turntable direction', { exact: true }).click();
  await hid();
  // The keys record nothing while the dialog is open.
  await hid(1);
  await expect(markers).toHaveText('Markers: 0');
  await hid();
});

test('records with the YuanCon keys and plays and rewinds with its turntable', async ({
  page,
}, testInfo) => {
  const { hid, markers, cursor, play } = await startRecording(page);
  await connectYuancon(page, hid);
  let count = 0;
  for (let bit = 0; bit < 7; bit++) {
    await page.keyboard.press('t');
    // A complete press/release within one task must survive render-frame polling.
    await page.evaluate((keys) => {
      window.dispatchEvent(new CustomEvent('recording-hid', { detail: [keys, 0] }));
      window.dispatchEvent(new CustomEvent('recording-hid', { detail: [0, 0] }));
    }, 1 << bit);
    await expect(markers).toHaveText(`Markers: ${++count}`);
  }
  await page.keyboard.press('t');
  await hid(0x55);
  await hid(0x55);
  await hid();
  await expect(markers).toHaveText(`Markers: ${count + 1}`);
  await page
    .locator('.timeline')
    .screenshot({ path: testInfo.outputPath('recorded-key-markers.png') });
  await expect(page.locator('.input-device')).toHaveAttribute('data-device', 'yuancon');
  await hid(0, 32767);
  await expect(play).toHaveAttribute('aria-pressed', 'true');
  await hid(0, 32767);
  await expect(play).toHaveAttribute('aria-pressed', 'true');
  await hid();
  await hid(0, 32767);
  await expect(play).toHaveAttribute('aria-pressed', 'false');
  const beforeRewind = await cursor.textContent();
  await hid(0, -32767);
  await expect(cursor).not.toHaveText(beforeRewind ?? '');
});

test('stops a held turntable rewind when the YuanCon disconnects', async ({ page }) => {
  // A held turntable rewinds again from a device poll every 25 ms. The page clock runs the
  // polls, so the test does not wait for them.
  await page.clock.install();
  const { hid, cursor, play } = await startRecording(page);
  await connectYuancon(page, hid);
  // Ten seek steps of 0.5 seconds leave room for the rewind.
  for (let step = 0; step < 10; step++) await page.keyboard.press('t');
  const beforeRewind = await cursor.textContent();
  await hid(0, -32767);
  await expect(cursor).not.toHaveText(beforeRewind ?? '');
  await page.evaluate(() => window.dispatchEvent(new Event('recording-disconnect')));
  const stopped = await cursor.textContent();
  // Polls for 180 ms: a rewind that was still held would move the cursor again.
  await page.clock.runFor(180);
  await expect(cursor).toHaveText(stopped ?? '');
  await expect(play).toHaveAttribute('aria-pressed', 'false');
});

test('saves the recording keys of the markers of each device in the project', async ({ page }) => {
  const { hold, hid, markers } = await startRecording(page);
  let count = 0;
  for (const key of 'zsxdcfv') {
    await page.keyboard.press('t');
    await page.keyboard.press(key);
    await expect(markers).toHaveText(`Markers: ${++count}`);
  }
  await page.keyboard.press('t');
  await pressKeyboardChord(page);
  await expect(markers).toHaveText(`Markers: ${++count}`);
  await page.keyboard.press('t');
  await hold([2, 0, 3, 1]);
  await hold();
  await expect(markers).toHaveText(`Markers: ${++count}`);
  await connectYuancon(page, hid);
  await page.keyboard.press('t');
  await hid(0x55);
  await hid(0x55);
  await hid();
  await expect(markers).toHaveText(`Markers: ${++count}`);
  await page.evaluate(() =>
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined }),
  );
  page.once('dialog', (dialog) => {
    void dialog.accept();
  });
  const downloading = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const downloadPath = await (await downloading).path();
  if (!downloadPath) throw new Error('Expected saved project');
  const saved = decodeProject(new Uint8Array(await readFile(downloadPath)));
  expect(saved.tracks[0].slicing.markerKeys?.slice(0, 7).map((entry) => entry.keys)).toEqual([
    [1],
    [2],
    [3],
    [4],
    [5],
    [6],
    [7],
  ]);
  expect(saved.tracks[0].slicing.markerKeys?.map((entry) => entry.keys)).toEqual(
    expect.arrayContaining([
      [1, 3, 5],
      [4, 5, 6, 7],
      [1, 3, 5, 7],
    ]),
  );
  expect(saved.tracks[0].slicing.markerKeys).toHaveLength(count);
});

test('shows the recording keys of the Xbox controller and the YuanCon in the user guide', async ({
  page,
}, testInfo) => {
  await startRecording(page);
  await page.keyboard.press('F1');
  const guide = page.getByRole('dialog', { name: 'User guide and shortcuts', exact: true });
  await guide.getByRole('button', { name: 'Xbox controller', exact: true }).click();
  await expect(guide.locator('.recording-guide .down')).toHaveCount(0);
  await expect(guide.locator('.recording-guide .key-binding')).toHaveCount(7);
  await guide
    .locator('.recording-guide')
    .screenshot({ path: testInfo.outputPath('xbox-recording-guide.png') });
  await guide.getByRole('button', { name: 'YuanCon', exact: true }).click();
  await expect(guide.locator('.yuancon-icon')).toHaveCount(3);
  await guide
    .locator('.recording-guide')
    .screenshot({ path: testInfo.outputPath('yuancon-guide.png') });
  await expect(guide.getByRole('button', { name: 'YuanCon', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expectViewportLayout(page);
});
