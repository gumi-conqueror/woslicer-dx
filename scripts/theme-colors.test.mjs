// Checks the color rules of every theme: contrast (WCAG 2), distinct colors for
// color-vision deficiencies, and no saturated color pairs that vibrate, such as red on blue.
// The theme tokens are in src/app/styles.css; the canvas colors are in src/ui/palette.ts.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// ---------- color math ----------

function parse(text) {
  const value = text.trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) return [0, 2, 4].map((at) => parseInt(hex[1].slice(at, at + 2), 16) / 255);
  const rgba = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(value);
  if (rgba) return [...rgba.slice(1, 4).map((part) => Number(part) / 255), Number(rgba[4])];
  throw new Error(`Unsupported color: ${value}`);
}
/** A color with alpha painted over an opaque background. */
function over([r, g, b, a = 1], background) {
  return [r, g, b].map((channel, index) => channel * a + background[index] * (1 - a));
}
const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const encode = (c) => {
  const v = Math.min(1, Math.max(0, c));
  return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
};
function luminance(color) {
  const [r, g, b] = color.map(linear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG 2 contrast ratio. */
function contrast(a, b) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}
/** OKLab, as [L, a, b]. */
function oklab(color) {
  const [r, g, b] = color.map(linear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function chroma(color) {
  const [, a, b] = oklab(color);
  return Math.hypot(a, b);
}
function hueDistance(x, y) {
  const hue = (color) => {
    const [, a, b] = oklab(color);
    return (Math.atan2(b, a) * 180) / Math.PI;
  };
  const d = Math.abs(hue(x) - hue(y)) % 360;
  return Math.min(d, 360 - d);
}
/**
 * Full protanopia, deuteranopia and tritanopia in linear RGB (Machado, Oliveira and
 * Fernandes 2009, severity 1.0).
 */
const VISION = {
  normal: null,
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritan: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};
function seen(color, vision) {
  const matrix = VISION[vision];
  if (!matrix) return color;
  const v = color.map(linear);
  return matrix.map((row) => encode(row[0] * v[0] + row[1] * v[1] + row[2] * v[2]));
}
/** OKLab distance as seen with a color-vision deficiency. */
function distance(a, b, vision) {
  const [x, y] = [oklab(seen(a, vision)), oklab(seen(b, vision))];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

// ---------- theme sources ----------

/** The custom properties of one theme: `:root` rules, then the rules of the theme class. */
function themeTokens(css, themeSelector) {
  const tokens = {};
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@import[^;]*;/g, '');
  for (const [, selectors, body] of rules.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const list = selectors.split(',').map((item) => item.trim());
    if (!list.includes(':root') && !list.includes(themeSelector)) continue;
    for (const [, name, value] of body.matchAll(/(--[\w-]+):\s*([^;]+);/g))
      // The formatter may wrap a value over several lines.
      tokens[name] = value.replace(/\s+/g, ' ').replace('( ', '(').replace(' )', ')').trim();
  }
  const resolved = {};
  const value = (name) => {
    if (resolved[name]) return resolved[name];
    const text = tokens[name];
    if (text === undefined) throw new Error(`${themeSelector}: ${name} is not defined`);
    const alias = /^var\((--[\w-]+)\)$/.exec(text);
    const mix = /^color-mix\(in srgb, var\((--[\w-]+)\) (\d+)%, var\((--[\w-]+)\)\)$/.exec(text);
    if (alias) resolved[name] = value(alias[1]);
    else if (mix) {
      const [a, share, b] = [value(mix[1]), Number(mix[2]) / 100, value(mix[3])];
      resolved[name] = a.map((channel, index) => channel * share + b[index] * (1 - share));
    } else resolved[name] = parse(text);
    return resolved[name];
  };
  return value;
}
/** The entries of a palette object, including the entries of a palette that it spreads. */
function paletteEntries(source, name) {
  const body = new RegExp(`const ${name}: Palette = \\{([\\s\\S]*?)\\n\\};`).exec(source)?.[1];
  if (!body) throw new Error(`Missing palette ${name}`);
  const base = /\.\.\.(\w+),/.exec(body)?.[1];
  return {
    ...(base ? paletteEntries(source, base) : {}),
    ...Object.fromEntries([...body.matchAll(/(\w+): '([^']+)'/g)].map((m) => [m[1], m[2]])),
  };
}
function palette(source, name) {
  const entries = paletteEntries(source, name);
  return (key) => {
    if (!(key in entries)) throw new Error(`${name}: ${key} is not defined`);
    return parse(entries[key]);
  };
}

const THEMES = [
  ['light', ':root', 'LIGHT'],
  ['dark', 'html.dark', 'DARK'],
  ['classic', 'html.classic', 'CLASSIC'],
];
const CSS = read('src/app/styles.css');
const PALETTE = read('src/ui/palette.ts');

function problems(theme, selector, paletteName) {
  const css = themeTokens(CSS, selector);
  const p = palette(PALETTE, paletteName);
  const found = [];
  const atLeast = (label, value, minimum) => {
    if (value < minimum) found.push(`${theme}: ${label} is ${value.toFixed(2)}, needs ${minimum}`);
  };

  // Text on every surface where it appears. Placeholders appear only in input fields.
  const surfaces = {
    background: css('--el-bg-color'),
    chrome: css('--wos-chrome'),
    'panel header': css('--wos-panel-header'),
    overlay: css('--el-bg-color-overlay'),
    'input field': css('--el-fill-color-blank'),
  };
  for (const text of ['primary', 'regular', 'secondary'])
    for (const [where, surface] of Object.entries(surfaces))
      atLeast(`${text} text on ${where}`, contrast(css(`--el-text-color-${text}`), surface), 4.5);
  atLeast(
    'placeholder text',
    contrast(css('--el-text-color-placeholder'), surfaces['input field']),
    4.5,
  );

  // State colors as text (checked labels, status messages, alerts, tags, menu hover).
  for (const state of ['primary', 'success', 'warning', 'danger']) {
    const color = css(`--el-color-${state}`);
    for (const [where, surface] of Object.entries(surfaces))
      atLeast(`${state} text on ${where}`, contrast(color, surface), 4.5);
    atLeast(`${state} text on its tint`, contrast(color, css(`--el-color-${state}-light-9`)), 4.5);
  }
  // Text and icons on filled state colors, also while a button is hovered.
  const hover = theme === 'dark' ? 'light-3' : 'dark-2';
  for (const state of ['primary', 'danger']) {
    const on = css(`--wos-on-${state}`);
    atLeast(`text on ${state}`, contrast(on, css(`--el-color-${state}`)), 4.5);
    atLeast(`text on hovered ${state}`, contrast(on, css(`--el-color-${state}-${hover}`)), 4.5);
  }
  // Graphics: focus rings, and the edges of form fields on the surfaces around them.
  atLeast('focus ring', contrast(css('--el-color-primary'), surfaces.background), 3);
  for (const [where, surface] of Object.entries(surfaces))
    if (where !== 'input field')
      atLeast(`form field edge on ${where}`, contrast(css('--wos-field-edge'), surface), 3);

  // Timeline canvas.
  const ground = p('surface1');
  const waves = ['wave', 'waveBright'];
  const markers = ['accent', 'linked', 'selection', 'playhead'];
  for (const name of [...waves, ...markers])
    atLeast(`${name} on the timeline`, contrast(p(name), ground), 3);
  atLeast('audio end line', contrast(p('danger'), p('panel')), 3);
  for (const marker of markers)
    for (const wave of waves)
      atLeast(`${marker} line across ${wave}`, contrast(p(marker), p(wave)), 2);
  for (const label of ['accent', 'linked', 'selection', 'text2'])
    atLeast(`${label} text on the ruler panel`, contrast(p(label), p('panel')), 4.5);
  const bands = ['bandLow', 'bandMid', 'bandHigh'];
  for (const band of bands) atLeast(`${band} on the timeline`, contrast(p(band), ground), 3);

  // Colors that must stay apart for every viewer. Tritan vision is about a hundred
  // times rarer than the red-green deficiencies and gets a lower bar.
  const apart = (label, a, b, minimum) => {
    for (const vision of Object.keys(VISION))
      atLeast(
        `${label} (${vision})`,
        distance(a, b, vision),
        vision === 'tritan' ? minimum * 0.6 : minimum,
      );
  };
  for (const [i, a] of markers.entries())
    for (const b of markers.slice(i + 1)) apart(`${a} vs ${b}`, p(a), p(b), 0.1);
  apart('bandLow vs bandHigh', p('bandLow'), p('bandHigh'), 0.1);
  // The mid band is dashed, so its color only adds to the shape.
  apart('bandMid vs bandLow', p('bandMid'), p('bandLow'), 0.06);
  apart('bandMid vs bandHigh', p('bandMid'), p('bandHigh'), 0.06);

  // Saturated colors of distant hues vibrate at similar lightness: keep them apart in lightness.
  const vibrates = (label, a, b) => {
    if (chroma(a) < 0.08 || chroma(b) < 0.08 || hueDistance(a, b) < 90) return;
    const gap = Math.abs(oklab(a)[0] - oklab(b)[0]);
    if (gap < 0.2) found.push(`${theme}: ${label} vibrates (lightness gap ${gap.toFixed(2)})`);
  };
  for (const marker of markers)
    for (const wave of waves) vibrates(`${marker} across ${wave}`, p(marker), p(wave));
  const dimmed = over(p('waveDim'), ground);
  for (const band of bands) vibrates(`${band} over the dimmed wave`, p(band), dimmed);
  return found;
}

test('the contrast formula gives the WCAG reference values', () => {
  assert.equal(contrast([0, 0, 0], [1, 1, 1]), 21);
  assert.equal(contrast([0.5, 0.5, 0.5], [0.5, 0.5, 0.5]), 1);
});

for (const [theme, selector, paletteName] of THEMES)
  test(`the ${theme} theme meets the color rules`, () => {
    assert.deepEqual(problems(theme, selector, paletteName), []);
  });
