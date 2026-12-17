// Shared parts of the native WebView2 checks (test-tauri-ui.mjs and tauri-ipc-probe.mjs).
import { chromium, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { platform } from 'node:os';
import { resolve } from 'node:path';

/** Ends the check `name` outside Windows, where the app has no WebView2 debugging endpoint. */
export function skipOutsideWindows(name) {
  if (platform() === 'win32') return;
  console.log(`${name}: skipped on this platform (WebView2/CDP is Windows-only)`);
  process.exit(0);
}

/**
 * The executable of the desktop build `profile`, in CARGO_TARGET_DIR (as the local cargo
 * configuration sets it) or the repository default. Ends the check when it was not built.
 */
export function builtExecutable(profile) {
  const targetDir = process.env.CARGO_TARGET_DIR ?? resolve('src-tauri/target');
  const exe = resolve(targetDir, profile, 'woslicer-dx.exe');
  if (!existsSync(exe)) {
    console.error(
      `built executable not found: ${exe} — run npm run build:desktop${profile === 'release' ? ' -- --release' : ''} first`,
    );
    process.exit(1);
  }
  return exe;
}

/** A loopback port that is free now, for the WebView2 debugging endpoint of one app run. */
export async function freePort() {
  const server = createServer();
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  const { port } = server.address();
  await new Promise((closed) => server.close(closed));
  return port;
}

/** Attach to the app's loopback WebView2 endpoint after its page is available. */
export async function connectNativePage(port) {
  const endpoint = `http://127.0.0.1:${port}`;
  await expect(async () => {
    const response = await fetch(`${endpoint}/json/list`);
    const targets = await response.json();
    expect(targets.some((target) => target.type === 'page')).toBe(true);
  }).toPass({ timeout: 20_000, intervals: [100, 250, 500] });
  const browser = await chromium.connectOverCDP(endpoint);
  const context = browser.contexts()[0];
  // WebView2 can list an about:blank page before the app page navigates.
  let page;
  await expect(async () => {
    page = context.pages().find((candidate) => candidate.url() !== 'about:blank');
    expect(page).toBeDefined();
  }).toPass({ timeout: 20_000, intervals: [100, 250, 500] });
  await page.waitForLoadState('load');
  const session = await context.newCDPSession(page);
  await session.send('Runtime.enable');
  await session.send('Page.enable');
  return { browser, page, session };
}
