import { expect, type Browser, type Page, type TestInfo } from '@playwright/test';

/**
 * The two display scales that the checks of each UI profile (scripts/ui-profiles.mjs) draw at.
 * The tests cannot import that module: Playwright compiles it as an ES module for the config,
 * then gives the same compiled copy to the test files, which load it as CommonJS and fail.
 */
const DEVICE_SCALES: Readonly<Record<string, readonly number[]>> = {
  low: [1, 1.25],
  high: [2, 1.5],
};

/** The display scales of the UI profile that runs the test of `info`. */
export function deviceScales(info: TestInfo): readonly number[] {
  const scales = DEVICE_SCALES[info.project.name];
  if (!scales) throw new Error(`No display scales for the UI profile ${info.project.name}`);
  return scales;
}

/** Collects uncaught page errors and console errors for a final `toEqual([])`. */
export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

/**
 * Answers a file chooser. `Open` and `Open .wosdx…` go through the Project
 * menu; any other label is a visible button.
 */
export async function pick(
  page: Page,
  label: string,
  name: string,
  bytes: Uint8Array,
): Promise<void> {
  const choosing = page.waitForEvent('filechooser');
  if (label === 'Open' || label === 'Open .wosdx…') {
    await page.getByRole('button', { name: 'Project', exact: true }).click();
    await page
      .getByRole('menuitem', { name: label === 'Open' ? 'Open audio…' : label, exact: true })
      .click();
  } else {
    await page.getByRole('button', { name: label, exact: true }).click();
  }
  await (
    await choosing
  ).setFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
}

/**
 * Replaces the physical Gamepad API with one standard controller. Call it before
 * `page.goto`. Production polling, focus, dispatch, menus and dialogs run unchanged.
 */
export async function fakeGamepad(page: Page) {
  await page.addInitScript(() => {
    const pad = {
      index: 0,
      connected: true,
      mapping: 'standard',
      id: 'Xbox test controller',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false, touched: false })),
    };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] });
    // The detail is the four stick axes, then the indexes of the held buttons.
    window.addEventListener('test-gamepad', (event) => {
      if (!(event instanceof CustomEvent)) return;
      const detail: unknown = event.detail;
      if (!Array.isArray(detail) || !detail.every((value) => typeof value === 'number')) return;
      pad.axes = detail.slice(0, 4);
      for (const [index, button] of pad.buttons.entries()) {
        button.pressed = detail.slice(4).includes(index);
        button.value = button.pressed ? 1 : 0;
      }
    });
  });
  /**
   * Holds these buttons and stick axes (left x, left y, right x, right y) until the next
   * call, and waits until the app has polled them. No arguments release everything.
   */
  const hold = async (buttons: number[] = [], axes = [0, 0, 0, 0]): Promise<void> => {
    await page.evaluate(
      (detail) => window.dispatchEvent(new CustomEvent('test-gamepad', { detail })),
      [...axes, ...buttons],
    );
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
  };
  /** Presses one button and releases it. */
  const press = async (button: number): Promise<void> => {
    await hold([button]);
    await hold();
  };
  return { hold, press };
}

/**
 * Opens `wav` as `<name>.wav` in a dark page at two device scales of the profile and runs
 * `check` on each page. The audio starts at tick 0 and the Band detect panel is open.
 */
export async function atEachScale(
  browser: Browser,
  info: TestInfo,
  name: string,
  wav: Uint8Array,
  check: (page: Page, dpr: number) => Promise<void>,
): Promise<void> {
  // Each scale owns an isolated context; their frame waits can run together.
  await Promise.all(
    deviceScales(info).map(async (dpr) => {
      const context = await browser.newContext({
        baseURL: info.project.use.baseURL,
        viewport: { width: 1000, height: 640 },
        deviceScaleFactor: dpr,
        locale: 'en-US',
      });
      try {
        const page = await context.newPage();
        await page.addInitScript(() => localStorage.setItem('woslicer.theme', 'dark'));
        await page.goto('/');
        await pick(page, 'Open', `${name}.wav`, wav);
        await expect(page.locator('.status-message')).toContainText(`Ready: ${name}`);
        // The pixel checks measure from tick 0, so the audio starts there: a Shift of 0.
        const shift = page.getByRole('spinbutton', { name: 'Shift', exact: true });
        await shift.fill('0');
        await shift.press('Enter');
        await expect(shift).toHaveValue('0');
        await page.getByRole('button', { name: 'Band detect', exact: true }).click();
        await check(page, dpr);
      } finally {
        await context.close();
      }
    }),
  );
}

/** Turns the wheel `count` times over the left edge of the ruler, then waits for the next paint. */
export async function wheelZoom(page: Page, deltaY: number, count: number): Promise<void> {
  await page.locator('.timeline-ruler').evaluate(
    async (element, steps) => {
      const rect = element.getBoundingClientRect();
      for (let i = 0; i < steps.count; i++)
        element.dispatchEvent(
          new WheelEvent('wheel', {
            clientX: rect.left,
            deltaY: steps.deltaY,
            bubbles: true,
            cancelable: true,
          }),
        );
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    },
    { deltaY, count },
  );
}
