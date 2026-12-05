// The retro icons of src/ui/AppIcon.vue and the retro pictures are pixel frames that the
// wosdx-icons repository draws. Each image needs one frame for each display scale (1x, 1.5x and
// 2x), and each frame has its size in its name.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../src/ui/AppIcon.vue', import.meta.url), 'utf8');
const paths = /const paths = \{([\s\S]*?)\} as const;/.exec(source);
assert.ok(paths, 'the paths of src/ui/AppIcon.vue');
const icons = new Set([...paths[1].matchAll(/^ {2}(\w+):/gm)].map((match) => match[1]));

/** The sizes of the frames of each image in a folder, by image name. */
function frames(folder) {
  const found = new Map();
  for (const file of readdirSync(folder)) {
    const name = /^([a-z]+)-(\d+)\.png$/.exec(file);
    assert.ok(name, `${file}: the name must be <image>-<size>.png`);
    const [, image, size] = name;
    // The width and height of a PNG are the first fields of its IHDR chunk.
    const png = readFileSync(new URL(file, folder));
    assert.equal(png.toString('latin1', 12, 16), 'IHDR', `${file}: not a PNG`);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [+size, +size], file);
    found.set(
      image,
      [...(found.get(image) ?? []), +size].sort((a, b) => a - b),
    );
  }
  assert.ok(found.size > 0, `no images in ${folder}`);
  return found;
}

test('each retro icon has a frame for each display scale', () => {
  for (const [icon, sizes] of frames(new URL('../src/ui/retro-icons/', import.meta.url))) {
    assert.ok(icons.has(icon), `${icon} is not an icon of src/ui/AppIcon.vue`);
    assert.deepEqual(sizes, [16, 24, 32], `${icon}: one frame for each size`);
  }
});

// A picture is 32 CSS pixels (NoAudioPicture.vue).
test('each retro picture has a frame for each display scale', () => {
  for (const [picture, sizes] of frames(new URL('../src/ui/retro-pictures/', import.meta.url)))
    assert.deepEqual(sizes, [32, 48, 64], `${picture}: one frame for each size`);
});
