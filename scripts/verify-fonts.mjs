// Capture small UI text at common desktop scales. Each profile has its own
// browser, user data, loopback server and process deadline (test-deadline.mjs).
/* global document, devicePixelRatio, innerWidth, getComputedStyle */
import assert from 'node:assert/strict';
import { TEST_DEADLINE_MS, killProcessTree } from './test-deadline.mjs';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

/** Opens Tools → Settings, runs `choose` and closes the dialog, as tests/e2e/pages.ts does. */
async function inSettings(page, choose) {
  await page.locator('.menu-trigger').nth(4).click();
  await page.locator('[data-command="input-settings"]').click();
  await page.locator('.settings-theme').waitFor();
  await choose();
  await page.locator('.el-dialog__headerbtn').click();
  await page.locator('.settings-theme').waitFor({ state: 'hidden' });
}
/** Chooses a language in the globe menu of the title bar by its own name. */
async function chooseLanguage(page, label) {
  await page.getByRole('button', { name: 'Language', exact: true }).click();
  await page.getByRole('menuitemradio', { name: label, exact: true }).click();
}

const scaleArgument = process.argv[2];
if (!scaleArgument) {
  for (const scale of [1, 1.25, 1.5]) {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), String(scale)], {
      stdio: 'inherit',
      windowsHide: true,
      detached: process.platform !== 'win32',
    });
    const deadline = setTimeout(() => killProcessTree(child), TEST_DEADLINE_MS);
    try {
      const status = await new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('close', resolve);
      });
      if (status !== 0) throw new Error(`Font checks failed at ${scale * 100}%`);
    } finally {
      clearTimeout(deadline);
    }
  }
  process.exit(0);
}
const scale = Number(scaleArgument);
assert.ok([1, 1.25, 1.5].includes(scale), 'Use scale 1, 1.25 or 1.5');
const output = resolve(`test-artifacts/fonts/${scale * 100}`);
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const server = spawn(process.execPath, ['scripts/serve-static.mjs', 'dist/app', '4186'], {
  stdio: 'ignore',
  windowsHide: true,
});
try {
  const context = await browser.newContext({
    locale: 'zh-CN',
    // Keep the physical window fixed while changing OS scale.
    viewport: { width: Math.round(1500 / scale), height: Math.round(960 / scale) },
    deviceScaleFactor: scale,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await expect(async () => {
    assert.ok((await fetch('http://127.0.0.1:4186')).ok);
  }).toPass({ timeout: 5000, intervals: [100] });
  await page.goto('http://127.0.0.1:4186');
  // A fresh profile starts with the language question; keep the detected Chinese.
  await page.getByRole('dialog', { name: 'Language' }).getByRole('button', { name: 'OK' }).click();
  await expect(page.getByRole('menubar')).toBeVisible();
  const session = await context.newCDPSession(page);
  await session.send('DOM.enable');
  await session.send('CSS.enable');
  /** The fonts that draw the text of the first element that matches `selector`. */
  const platformFonts = async (selector) => {
    const { root } = await session.send('DOM.getDocument');
    const { nodeId } = await session.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    return (await session.send('CSS.getPlatformFontsForNode', { nodeId })).fonts;
  };
  /** The fonts that draw `text` at 12px in a new element with the inline CSS `style`. */
  const sampleFonts = async (text, style) => {
    await page.evaluate(
      async ({ text, style }) => {
        const sample = document.createElement('div');
        sample.id = 'font-coverage';
        sample.style.cssText = `position:absolute;top:0;left:0;font-size:12px;overflow-wrap:anywhere;${style}`;
        sample.textContent = text;
        document.body.append(sample);
        await document.fonts.ready;
      },
      { text, style },
    );
    const fonts = await platformFonts('#font-coverage');
    await page.locator('#font-coverage').evaluate((element) => element.remove());
    return fonts;
  };
  // Code, file paths and key caps can contain all printable ASCII and Latin-1 characters and the
  // arrow keys.
  const monoText = [
    ...Array.from({ length: 95 }, (_, index) => String.fromCharCode(index + 0x20)),
    ...Array.from({ length: 95 }, (_, index) => String.fromCharCode(index + 0xa1)),
    '←↑→↓',
  ].join('');
  const report = [];
  // The page starts in Chinese; every other language is chosen by its selector label.
  const { languages } = JSON.parse(readFileSync('src/i18n/languages.json', 'utf8'));
  const start = languages.find((entry) => entry.id === 'zh');
  for (const [id, label, language] of [start, ...languages.filter((entry) => entry !== start)].map(
    (entry) => [entry.id, entry === start ? null : entry.label, entry.docLang],
  )) {
    const messages = JSON.parse(readFileSync(`src/i18n/${id}.json`, 'utf8'));
    if (label) await chooseLanguage(page, label);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await page.evaluate(() => document.fonts.ready);
    const layout = await page.evaluate(() => ({
      dpr: devicePixelRatio,
      width: innerWidth,
      overflow: document.documentElement.scrollWidth - innerWidth,
      chrome: [
        '.window-titlebar',
        '.application-menu',
        '.menu-trigger',
        '.document-options .el-select',
      ].map((selector) => document.querySelector(selector).getBoundingClientRect().height),
      menu: [...document.querySelectorAll('.menu-trigger')].map((element) => ({
        size: getComputedStyle(element).fontSize,
        clipped:
          element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight,
      })),
      small: getComputedStyle(document.querySelector('.statusbar')).fontSize,
      canvases: [...document.querySelectorAll('canvas')]
        .filter((element) => element.clientWidth > 0)
        .map((element) => ({ css: element.getBoundingClientRect().width, pixels: element.width })),
    }));
    assert.ok(Math.abs(layout.dpr - scale) < 0.01);
    assert.ok(layout.overflow <= 1);
    if (report.length) assert.deepEqual(layout.chrome, report[0].layout.chrome);
    assert.ok(layout.menu.every((item) => !item.clipped));
    assert.ok(layout.canvases.every((item) => Math.abs(item.pixels - item.css * scale) < 2));
    // The cycle ends on Light: the next language is then measured in the theme of the first
    // language. The compact Classic theme has a lower title bar, menu bar and controls.
    for (const theme of ['dark', 'classic', 'light']) {
      const name = { light: 'themeLight', dark: 'themeDark', classic: 'themeClassic' }[theme];
      await inSettings(page, () =>
        page.locator('.settings-theme').getByText(messages.chrome[name], { exact: true }).click(),
      );
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              document.getAnimations().filter((animation) => animation.playState === 'running')
                .length,
          ),
        )
        .toBe(0);
      await page.screenshot({ path: resolve(output, `${id}-${theme}.png`) });
    }
    await page.locator('.menu-trigger').last().click();
    await page.locator('[data-command="help"]').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect
      .poll(() => dialog.evaluate((element) => getComputedStyle(element).opacity))
      .toBe('1');
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: resolve(output, `${id}-help.png`) });
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    // The page draws the tooltips (TitleTip.vue), so they use the UI font too.
    await page.locator('.panel-switch').first().hover();
    await expect(page.locator('.title-tip')).toBeVisible();
    await page.screenshot({ path: resolve(output, `${id}-tip.png`) });
    const tip = await platformFonts('.title-tip');
    await page.mouse.move(0, 0);
    await expect(page.locator('.title-tip')).toBeHidden();

    // Inspect real rendered glyphs, not just CSS family declarations. Include
    // every translated character at 12px, so unopened dialogs are covered too.
    const text = [...new Set(JSON.stringify(messages) + '0123456789 − + → ← ↑ ↓ ±')].join('');
    const coverage = [];
    for (const weight of [400, 500, 600, 700]) {
      coverage.push({ weight, fonts: await sampleFonts(text, `font-weight:${weight}`) });
    }
    // The monospace font of the app is the same in every language (fonts.css).
    const mono = [];
    for (const weight of [400, 600]) {
      const style = `font-weight:${weight};font-family:var(--wos-font-mono)`;
      mono.push({ weight, fonts: await sampleFonts(monoText, style) });
    }
    report.push({ language, layout, coverage, mono, tip });
    writeFileSync(resolve(output, 'report.json'), JSON.stringify({ report, errors }, null, 2));
    assert.ok(
      coverage.every(({ fonts }) => fonts.length && fonts.every((font) => font.isCustomFont)),
      `${language}: unexpected system font fallback`,
    );
    assert.ok(
      tip.length && tip.every((font) => font.isCustomFont),
      `${language}: the tooltip uses a system font`,
    );
    assert.ok(
      mono.every(
        ({ fonts }) =>
          fonts.length &&
          fonts.every((font) => font.isCustomFont && font.familyName.startsWith('WOS UI Mono')),
      ),
      `${language}: monospace text uses another font`,
    );
  }
  assert.deepEqual(errors, []);
  console.log(`Font checks passed: four languages, 12px, three themes, ${scale * 100}%`);
} finally {
  await browser.close();
  server.kill();
}
