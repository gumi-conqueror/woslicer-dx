import { fileURLToPath } from 'node:url';
import languages from './src/i18n/languages.json' with { type: 'json' };
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { defineConfig, type Plugin, type UserConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import VueI18n from '@intlify/unplugin-vue-i18n/vite';
import { resolveBuildProfile } from './scripts/build-profile.mjs';
import { buildFonts } from './scripts/build-fonts.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const release = resolveBuildProfile().profile === 'release';

// The Tauri frontend needs the ipc custom protocol in connect-src for the
// fetch-based IPC transport; the browser release keeps the strict 'none'.
const tauriFrontend = process.env.WOSLICER_TAURI_FRONTEND === '1';
const tauriIpcCsp: Plugin = {
  name: 'tauri-ipc-csp',
  transformIndexHtml(html) {
    if (!tauriFrontend) return html;
    return html.replace("connect-src 'none'", "connect-src 'self' ipc: http://ipc.localhost");
  },
};

// The dev server adds styles as inline <style> elements and reloads modules over a
// WebSocket of its own origin. Without this the page has no styles. Built output keeps
// the strict policy of index.html.
const devServerCsp: Plugin = {
  name: 'dev-server-csp',
  apply: 'serve',
  transformIndexHtml: (html) =>
    html
      .replace("style-src 'self'", "style-src 'self' 'unsafe-inline'")
      .replace("connect-src 'none'", "connect-src 'self'"),
};

/**
 * Hosts and tools that request `/favicon.ico` directly get the standard app icon.
 * The browser platform links the hashed copies of the chosen icon at run time.
 */
const siteIcon: Plugin = {
  name: 'site-icon',
  apply: 'build',
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: 'favicon.ico',
      source: readFileSync(resolve(root, 'src-tauri/icons/icon.ico')),
    });
  },
};

export default defineConfig(async ({ command }): Promise<UserConfig> => {
  await buildFonts(root);
  if (command === 'serve') {
    execFileSync(process.execPath, [resolve(root, 'scripts/tauri-build-info.mjs')], {
      stdio: 'inherit',
      windowsHide: true,
    });
  }
  return {
    define: {
      __BUILD_IDENTITY__: readFileSync(
        resolve(root, 'src-tauri/generated/build-info.json'),
        'utf8',
      ),
    },
    root: resolve(root, 'src/app'),
    base: './',
    plugins: [
      vue(),
      VueI18n({
        include: languages.languages
          .map((entry) => entry.id)
          .map((language) => resolve(root, `src/i18n/${language}.json`)),
        runtimeOnly: true,
        compositionOnly: true,
        dropMessageCompiler: true,
      }),
      tauriIpcCsp,
      devServerCsp,
      siteIcon,
    ],
    server: { host: '127.0.0.1', port: 1420, strictPort: true },
    build: {
      outDir: resolve(root, tauriFrontend ? 'dist/app-tauri' : 'dist/app'),
      emptyOutDir: true,
      minify: release ? 'oxc' : false,
      cssMinify: release,
      sourcemap: false,
      reportCompressedSize: release,
      target: 'es2022',
      manifest: true,
      // Small font subsets must remain files: font-src only allows 'self'.
      assetsInlineLimit: (file: string) => (/\.woff2?$/i.test(file) ? false : undefined),
    },
    worker: { format: 'es' },
  };
});
