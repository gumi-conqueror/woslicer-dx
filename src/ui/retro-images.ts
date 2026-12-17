import { useUiPreferencesStore } from './preferences';

/**
 * A retro image: pixel frames that the wosdx-icons repository draws, one for each display scale.
 * The 1x frame has the size of the image in CSS pixels.
 */
export interface RetroImage {
  frames: readonly [x1: string, x15: string, x2: string];
  width: number;
  height: number;
}

/** The display scales of the frames, in the order of `RetroImage.frames`. */
const SCALES = [1, 1.5, 2] as const;

/**
 * Gives the lookup of the retro images in one folder. `files` is the `import.meta.glob` result of
 * the folder: the URL of each frame by its path. A frame is named <image>-<width>x<height>.png, or
 * <image>-<size>.png when it is square, with its size in device pixels. The lookup gives an image
 * only while the retro icons are on and only when the image has a frame for each display scale;
 * otherwise the caller draws its line icon. Call the lookup in a computed, because it reads the
 * preferences. scripts/retro-icons.test.mjs checks the names and sizes of the frames.
 */
export function useRetroImages(
  files: Record<string, string>,
): (image: string) => RetroImage | undefined {
  const preferences = useUiPreferencesStore();
  /** The URL of each frame by image and size, such as `play 16x16`. */
  const frames = new Map<string, string>();
  /** The size of the smallest frame of each image: its 1x frame. */
  const sizes = new Map<string, { width: number; height: number }>();
  for (const [path, url] of Object.entries(files)) {
    const name = /\/([^/]+)-(\d+)(?:x(\d+))?\.png$/.exec(path);
    if (!name) continue;
    const [, image, width, height = width] = name;
    frames.set(`${image} ${width}x${height}`, url);
    const smallest = sizes.get(image);
    if (!smallest || +width < smallest.width) sizes.set(image, { width: +width, height: +height });
  }
  return (image) => {
    const size = sizes.get(image);
    if (preferences.resolvedAppIcon !== 'retro' || !size) return undefined;
    const [x1, x15, x2] = SCALES.map((scale) =>
      frames.get(`${image} ${size.width * scale}x${size.height * scale}`),
    );
    return x1 && x15 && x2 ? { frames: [x1, x15, x2], ...size } : undefined;
  };
}
