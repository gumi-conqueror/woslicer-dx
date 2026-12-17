// The native host cannot import the TypeScript owners of these facts, so it
// repeats them. These tests read both sources and fail when the copies differ.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const ts = {
  formats: read('src/core/audio-formats.ts'),
  schema: read('src/project/schema.ts'),
  browser: read('src/platform/browser.ts'),
  names: read('src/platform/file-names.ts'),
  tauri: read('src/platform/tauri.ts'),
  yuancon: read('src/input/yuancon/protocol.ts'),
};
const rust = {
  files: read('src-tauri/src/files.rs'),
  input: read('src-tauri/src/input.rs'),
};

function match(source, pattern, label) {
  const found = pattern.exec(source);
  assert.ok(found, `${label} not found`);
  return found;
}
/** Evaluates `2 * 1024 * 1024` style products. */
const product = (text) =>
  text.split('*').reduce((value, factor) => value * Number(factor.trim()), 1);
const strings = (text) => [...text.matchAll(/["']([^"']+)["']/g)].map((item) => item[1]);

test('native file grants accept exactly the audio extensions of the app', () => {
  const app = strings(match(ts.formats, /AUDIO_EXTENSIONS = \[([^\]]+)\]/, 'AUDIO_EXTENSIONS')[1]);
  const native = strings(match(rust.files, /Self::Audio => &\[([^\]]+)\]/, 'Rust audio list')[1]);
  assert.deepEqual(native, app, 'src-tauri/src/files.rs and src/core/audio-formats.ts');
});

test('native file grants accept exactly the extensions of the app for the other file kinds', () => {
  // The browser pickers list `.extension` entries; projects use PROJECT_EXTENSION.
  const pickers = match(
    ts.browser,
    /const extensions: Record<FileKind, string> = \{\n([\s\S]*?)\n\};/,
    'browser pickers',
  )[1];
  const app = Object.fromEntries(
    [...pickers.matchAll(/^ {2}(\w+): '([^']+)',$/gm)].map(([, kind, list]) => [
      kind,
      list.split(',').map((extension) => extension.replace(/^\./, '')),
    ]),
  );
  assert.match(pickers, /^ {2}wosdx: PROJECT_EXTENSION,$/m);
  app.wosdx = [match(ts.schema, /PROJECT_EXTENSION = '\.(\w+)';/, 'PROJECT_EXTENSION')[1]];
  assert.deepEqual(
    Object.keys(app),
    ['wos', 'midi', 'bmh', 'wosdx'],
    'kinds of the browser pickers',
  );
  for (const [kind, extensions] of Object.entries(app)) {
    const variant = kind[0].toUpperCase() + kind.slice(1);
    const native = match(
      rust.files,
      new RegExp(`Self::${variant} => &\\[([^\\]]+)\\]`),
      `Rust ${kind} list`,
    )[1];
    assert.deepEqual(strings(native), extensions, `${kind}: src-tauri/src/files.rs and the app`);
  }
});

test('native file size budgets match the app budgets', () => {
  const tsBytes = (name) => product(match(ts.schema, new RegExp(`${name} = ([\\d *]+);`), name)[1]);
  const rustBytes = (name) =>
    product(match(rust.files, new RegExp(`${name}: u64 = ([\\d *]+);`), name)[1]);
  assert.equal(rustBytes('MAX_FILE_BYTES'), tsBytes('MEDIA_FILE_MAX_BYTES'), 'media budget');
  assert.equal(rustBytes('MAX_PROJECT_BYTES'), tsBytes('PROJECT_FILE_MAX_BYTES'), 'project budget');
});

test('the native host accepts the chunks in which the app transfers files', () => {
  const app = product(match(ts.tauri, /const CHUNK_BYTES = ([\d *]+);/, 'CHUNK_BYTES')[1]);
  const native = product(
    match(rust.files, /const CHUNK_BYTES: usize = ([\d *]+);/, 'Rust CHUNK_BYTES')[1],
  );
  assert.equal(native, app, 'src-tauri/src/files.rs and src/platform/tauri.ts');
});

test('the native host finds the media of a project where the app writes it', () => {
  // Each track has one media entry. The host looks up an entry by its media ID and grants the
  // path of a desktop entry. The host also reads the frozen layout of version 1, which lists the
  // entries at the project level (src/project/codec.ts).
  const fields = (name) =>
    match(
      ts.schema,
      new RegExp(`const ${name} = z\\.object\\(\\{\\n([\\s\\S]*?)\\n\\}\\);`),
      name,
    )[1];
  assert.match(fields('projectSchema'), /^ {2}tracks: z\.array\(trackSchema\)/m);
  assert.match(fields('trackSchema'), /^ {2}media: mediaSchema\.nullable\(\),$/m);
  assert.match(fields('mediaSchema'), /^ {2}mediaId: text\(/m);
  assert.match(
    fields('mediaSchema'),
    /^ {2}originHint: z\.object\(\{ kind: z\.literal\('desktop'\), pathHint: text\(\) \}\)/m,
  );
  for (const lookup of [
    'value["tracks"]',
    '|track| &track["media"]',
    'asset["mediaId"].as_str() == Some(media_id)',
    'asset["originHint"]["kind"] != "desktop"',
    'asset["originHint"]["pathHint"]',
  ])
    assert.ok(rust.files.includes(lookup), `src-tauri/src/files.rs reads ${lookup}`);
});

test('native and app exports compare file names without regard to letter case', () => {
  assert.match(
    ts.names,
    /function fileNameKey\(name: string\): string \{\s*return name\.toLowerCase\(\);/,
  );
  assert.match(rust.files, /export\.names\.contains\(&name\.to_lowercase\(\)\)/);
  assert.match(rust.files, /export\.names\.insert\(name\.to_lowercase\(\)\)/);
});

test('native and app portable file names forbid the same characters and device names', () => {
  const appCharacters = match(
    ts.names,
    /const FORBIDDEN = \/\[([^\]]+)\\u0000-\\u001f\]\/g;/,
    'FORBIDDEN',
  )[1].replace(/\\(.)/g, '$1');
  const nativeCharacters = match(
    rust.files,
    /\|\| "((?:[^"\\]|\\.)+)"\.contains\(c\)/,
    'Rust characters',
  )[1].replace(/\\(.)/g, '$1');
  assert.equal([...nativeCharacters].sort().join(''), [...appCharacters].sort().join(''));
  assert.match(ts.names, /RESERVED = \/\^\(\?:CON\|PRN\|AUX\|NUL\|COM\[1-9\]\|LPT\[1-9\]\)/);
  assert.match(rust.files, /"CON" \| "PRN" \| "AUX" \| "NUL"/);
  assert.match(rust.files, /\["COM", "LPT"\]/);
  assert.equal(Number(match(ts.names, /MAX_LENGTH = (\d+);/, 'MAX_LENGTH')[1]), 240);
  assert.match(rust.files, /name\.len\(\) > 240/);
});

test('native YuanCon detection uses the app device identifiers', () => {
  const filter = match(
    ts.yuancon,
    /YUANCON_FILTER = \{ vendorId: (0x[0-9a-f]+), productId: (0x[0-9a-f]+), usagePage: (\d+), usage: (\d+) \}/,
    'YUANCON_FILTER',
  ).slice(1);
  const native = match(
    rust.input,
    /vendor_id\(\) == (0x[0-9a-f]+)\s*&& info\.product_id\(\) == (0x[0-9a-f]+)\s*&& info\.usage_page\(\) == (\d+)\s*&& info\.usage\(\) == (\d+)/,
    'Rust supported()',
  ).slice(1);
  assert.deepEqual(native.map(Number), filter.map(Number));
});

test('the Tauri npm packages and the tauri crate have the same minor version', () => {
  const lock = read('src-tauri/Cargo.lock');
  const crate = match(lock, /^name = "tauri"\r?\nversion = "([^"]+)"/m, 'tauri in Cargo.lock')[1];
  const minor = (version) => version.split('.').slice(0, 2).map(Number);
  const packages = JSON.parse(read('package-lock.json')).packages;
  // Dependabot cannot update the crates to a new minor version of Tauri: the plugins hold the
  // shared crates on the old version until all of them update together.
  const crates = [
    ...[...read('src-tauri/Cargo.toml').matchAll(/^(tauri(?:-[a-z-]+)?) =/gm)].map(
      (item) => item[1],
    ),
    ...(/^name = "tauri-plugin"$/m.test(lock) ? ['tauri-plugin'] : []),
  ];
  for (const name of ['@tauri-apps/api', '@tauri-apps/cli']) {
    const npm = packages[`node_modules/${name}`].version;
    const [npmMajor, npmMinor] = minor(npm);
    const [crateMajor, crateMinor] = minor(crate);
    const npmNewer = (npmMajor - crateMajor || npmMinor - crateMinor) > 0;
    const fix = npmNewer
      ? `In src-tauri, run: cargo update ${crates.join(' ')}`
      : `In package.json, set ${name} to "${crateMajor}.${crateMinor}", then run npm install.`;
    assert.deepEqual(
      [npmMajor, npmMinor],
      [crateMajor, crateMinor],
      `${name} ${npm} and the tauri crate ${crate} have different minor versions, and the Tauri build stops. ${fix}`,
    );
  }
});

test('the native decoder builds the commit of the WebAssembly decoder package', () => {
  const wasm = JSON.parse(read('node_modules/@gumi-conqueror/audio-decode/build-info.json'));
  const native = match(
    read('src-tauri/Cargo.toml'),
    /^audio-decode = \{[^}\n]*rev = "([0-9a-f]{40})"/m,
    'audio-decode revision',
  )[1];
  assert.equal(
    native,
    wasm.commit,
    'update the audio-decode pins in package.json and Cargo.toml together',
  );
});
