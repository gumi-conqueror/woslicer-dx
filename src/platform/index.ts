import { isTauri } from '@tauri-apps/api/core';
import { createBrowserPlatform } from './browser';
import { createTauriPlatform } from './tauri';
import type { BuildIdentity, Platform } from './contracts';

export const platform: Platform = isTauri() ? createTauriPlatform() : createBrowserPlatform();
export function getPlatform(): Platform {
  return platform;
}

/** The identity that the build embedded. `scripts/tauri-build-info.mjs` writes and checks it. */
export function getBuildIdentity(): Promise<BuildIdentity> {
  return Promise.resolve(__BUILD_IDENTITY__);
}
