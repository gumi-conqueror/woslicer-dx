// The retro icons of src/ui/AppIcon.vue are pixel frames that the icons repository draws. An icon
// with a retro look needs one frame for each display scale, and each frame has the size in its name.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const SIZES = [16, 24, 32];
const folder = new URL('../src/ui/retro-icons/', import.meta.url);
const source = readFileSync(new URL('../src/ui/AppIcon.vue', import.meta.url), 'utf8');
const paths = /const paths = \{([\s\S]*?)\} as const;/.exec(source);
assert.ok(paths, 'the paths of src/ui/AppIcon.vue');
const icons = new Set([...paths[1].matchAll(/^ {2}(\w+):/gm)].map((match) => match[1]));

test('each retro icon has a frame for each display scale', () => {
  const frames = new Map();
  for (const file of readdirSync(folder)) {
    const found = /^([a-z]+)-(\d+)\.png$/.exec(file);
    assert.ok(found, `${file}: the name must be <icon>-<size>.png`);
    const [, icon, size] = found;
    assert.ok(icons.has(icon), `${file}: ${icon} is not an icon of src/ui/AppIcon.vue`);
    // The width and height of a PNG are the first fields of its IHDR chunk.
    const png = readFileSync(new URL(file, folder));
    assert.equal(png.toString('latin1', 12, 16), 'IHDR', `${file}: not a PNG`);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [+size, +size], file);
    frames.set(icon, [...(frames.get(icon) ?? []), +size]);
  }
  assert.ok(frames.size > 0, 'no retro icons');
  for (const [icon, sizes] of frames) {
    assert.deepEqual(
      sizes.sort((a, b) => a - b),
      SIZES,
      `${icon}: one frame for each size`,
    );
  }
});
