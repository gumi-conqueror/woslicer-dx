// The retro icons of src/ui/AppIcon.vue, the retro controller and mouse icons, the retro key cap and
// the retro pictures are pixel frames that the wosdx-icons repository draws. Each image needs one frame for each display
// scale (1x, 1.5x and 2x), and each frame has its size in its name.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../src/ui/AppIcon.vue', import.meta.url), 'utf8');
const paths = /const paths = \{([\s\S]*?)\} as const;/.exec(source);
assert.ok(paths, 'the paths of src/ui/AppIcon.vue');
const icons = new Set([...paths[1].matchAll(/^ {2}(\w+):/gm)].map((match) => match[1]));

/** The width and height of a PNG: the first fields of its IHDR chunk. */
function pngSize(url, file) {
  const png = readFileSync(url);
  assert.equal(png.toString('latin1', 12, 16), 'IHDR', `${file}: not a PNG`);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

/** The sizes of the frames of each image in a folder, by image name. */
function frames(folder, pattern = /^([a-z]+)-(\d+)\.png$/) {
  const found = new Map();
  for (const file of readdirSync(folder)) {
    const name = pattern.exec(file);
    assert.ok(name, `${file}: the name must be <image>-<size>.png`);
    const [, image, size] = name;
    assert.deepEqual(pngSize(new URL(file, folder), file), [+size, +size], file);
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

// A picture is 32 CSS pixels (NoAudioPicture.vue, WarningPicture.vue).
test('each retro picture has a frame for each display scale', () => {
  for (const [picture, sizes] of frames(new URL('../src/ui/retro-pictures/', import.meta.url)))
    assert.deepEqual(sizes, [32, 48, 64], `${picture}: one frame for each size`);
});

// A controller icon of src/input/GamepadIcon.vue has the id of a control of src/input/gamepad.ts
// in its name. The icon is 24 CSS pixels.
test('each control has a retro controller icon with a frame for each display scale', () => {
  const gamepad = readFileSync(new URL('../src/input/gamepad.ts', import.meta.url), 'utf8');
  const controls = [...gamepad.matchAll(/\{ id: '([a-z-]+)'/g)].map((match) => match[1]);
  const found = frames(
    new URL('../src/input/retro-controls/', import.meta.url),
    /^([a-z-]+)-(\d+)\.png$/,
  );
  assert.deepEqual([...found.keys()].sort(), controls.sort(), 'one icon for each control');
  for (const [control, sizes] of found)
    assert.deepEqual(sizes, [24, 36, 48], `${control}: one frame for each size`);
});

// The YuanCon images of src/input/YuanconIcon.vue: a turntable icon of 24 CSS pixels for each
// turntable direction of src/input/yuancon/protocol.ts, and the layers of the YuanCon picture of
// 136 x 64 CSS pixels: the controller, a lit key for each key and the arrow of each direction.
test('each retro YuanCon image has a frame for each display scale', () => {
  const protocol = readFileSync(
    new URL('../src/input/yuancon/protocol.ts', import.meta.url),
    'utf8',
  );
  const keys = /YUANCON_KEYS = \[([^\]]*)\]/.exec(protocol);
  const turns = /type YuanconGuideControl = ([^;]*);/.exec(protocol);
  assert.ok(keys && turns, 'the keys and the turntable directions of protocol.ts');
  const ids = (list) => [...list.matchAll(/'([a-z0-9]+)'/g)].map((match) => match[1]);
  const layers = ['yuancon', ...[...ids(keys[1]), ...ids(turns[1])].map((id) => `yuancon-${id}`)];
  const folder = new URL('../src/input/retro-yuancon/', import.meta.url);
  const found = new Map();
  for (const file of readdirSync(folder)) {
    const name = /^([a-z0-9-]+?)-(\d+)(?:x(\d+))?\.png$/.exec(file);
    assert.ok(name, `${file}: the name must be <image>-<size>.png or <image>-<width>x<height>.png`);
    const [, image, width, height = width] = name;
    assert.deepEqual(pngSize(new URL(file, folder), file), [+width, +height], file);
    found.set(image, [...(found.get(image) ?? []), [+width, +height]]);
  }
  assert.deepEqual(
    [...found.keys()].sort(),
    [...ids(turns[1]), ...layers].sort(),
    'one turntable icon for each direction and each layer of the picture',
  );
  for (const [image, sizes] of found) {
    sizes.sort((a, b) => a[0] - b[0]);
    const [width, height] = image.startsWith('yuancon') ? [136, 64] : [24, 24];
    assert.deepEqual(
      sizes,
      [1, 1.5, 2].map((scale) => [width * scale, height * scale]),
      `${image}: one frame for each display scale`,
    );
  }
});

// A device picture of src/input/DeviceIcon.vue has the name of an input device of
// src/input/state.ts and its size in its name. Its 1x frame has the size in CSS pixels.
test('each retro device picture has a frame for each display scale', () => {
  const folder = new URL('../src/input/retro-devices/', import.meta.url);
  const found = new Map();
  for (const file of readdirSync(folder)) {
    const name = /^(keyboard|gamepad|yuancon)-(\d+)x(\d+)\.png$/.exec(file);
    assert.ok(name, `${file}: the name must be <device>-<width>x<height>.png`);
    const [, device, width, height] = name;
    assert.deepEqual(pngSize(new URL(file, folder), file), [+width, +height], file);
    found.set(device, [...(found.get(device) ?? []), [+width, +height]]);
  }
  assert.ok(found.size > 0, 'no device pictures');
  for (const [device, sizes] of found) {
    sizes.sort((a, b) => a[0] - b[0]);
    const [width, height] = sizes[0];
    assert.deepEqual(
      sizes,
      [1, 1.5, 2].map((scale) => [width * scale, height * scale]),
      `${device}: one frame for each display scale`,
    );
  }
});

// A mouse icon of src/ui/MouseIcon.vue has the name of a mouse gesture of src/ui/mouse.ts and its
// size in its name: <button>-<action>-<width>x<height>.png, or wheel-<width>x<height>.png. Each
// gesture of the input hints in src/app/hint-areas.ts has an icon of 32 x 24 CSS pixels.
test('each mouse gesture of the input hints has a retro mouse icon with a frame for each display scale', () => {
  const mouse = readFileSync(new URL('../src/ui/mouse.ts', import.meta.url), 'utf8');
  const values = (field) => {
    const list = new RegExp(`${field}\\??: ([^;]*);`).exec(mouse);
    assert.ok(list, `the ${field} values of src/ui/mouse.ts`);
    return [...list[1].matchAll(/'([a-z]+)'/g)].map((match) => match[1]);
  };
  const gestures = new Set(['wheel']);
  for (const button of values('button'))
    for (const action of values('action'))
      if (button !== 'wheel') gestures.add(`${button}-${action}`);
  const folder = new URL('../src/ui/retro-mouse/', import.meta.url);
  const found = new Map();
  for (const file of readdirSync(folder)) {
    const name = /^([a-z-]+)-(\d+)x(\d+)\.png$/.exec(file);
    assert.ok(name, `${file}: the name must be <gesture>-<width>x<height>.png`);
    const [, gesture, width, height] = name;
    assert.ok(gestures.has(gesture), `${gesture} is not a mouse gesture of src/ui/mouse.ts`);
    assert.deepEqual(pngSize(new URL(file, folder), file), [+width, +height], file);
    found.set(gesture, [...(found.get(gesture) ?? []), [+width, +height]]);
  }
  const hints = readFileSync(new URL('../src/app/hint-areas.ts', import.meta.url), 'utf8');
  const used = [...hints.matchAll(/mouse: \{ button: '([a-z]+)'(?:, action: '([a-z]+)')? \}/g)].map(
    ([, button, action = 'click']) => (button === 'wheel' ? button : `${button}-${action}`),
  );
  assert.ok(used.length > 0, 'the mouse gestures of src/app/hint-areas.ts');
  for (const gesture of used) assert.ok(found.has(gesture), `${gesture}: no retro mouse icon`);
  for (const [gesture, sizes] of found) {
    sizes.sort((a, b) => a[0] - b[0]);
    assert.deepEqual(
      sizes,
      [
        [32, 24],
        [48, 36],
        [64, 48],
      ],
      `${gesture}: one frame for each display scale`,
    );
  }
});

// The key cap of src/input/KeyCaps.vue is a border image: borders of 2 CSS pixels at the top and
// the sides and of 4 CSS pixels at the bottom, around one pixel of the top face. Its frames are
// 2 + 1 + 2 x 2 + 1 + 4 pixels at 1x, 3 + 1 + 3 x 3 + 1 + 6 at 1.5x and 4 + 1 + 4 x 4 + 1 + 8 at 2x.
test('the retro key cap has a frame for each display scale', () => {
  const folder = new URL('../src/input/retro-keycap/', import.meta.url);
  const keys = readFileSync(new URL('../src/input/KeyCaps.vue', import.meta.url), 'utf8');
  const files = ['keycap-5x7.png', 'keycap-7x10.png', 'keycap-9x13.png'];
  assert.deepEqual(readdirSync(folder).sort(), [...files].sort());
  for (const file of files) {
    const [, width, height] = /-(\d+)x(\d+)\.png$/.exec(file);
    assert.deepEqual(pngSize(new URL(file, folder), file), [+width, +height], file);
    assert.ok(keys.includes(`./retro-keycap/${file}`), `src/input/KeyCaps.vue draws ${file}`);
  }
});
