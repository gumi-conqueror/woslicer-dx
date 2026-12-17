// Repository rules that reviewers would otherwise check by hand.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
/** Tracked files and new files that git does not ignore. */
const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  {
    cwd: root,
    encoding: 'utf8',
  },
)
  .split('\0')
  .filter((file) => file && existsSync(join(root, file)));
const read = (file) => readFileSync(join(root, file), 'utf8');

test('modules are named after their domain concept, not constants, utils or helpers', () => {
  const grabBag = /^(constants?|utils?|utilities|helpers?|misc|common)$/i;
  const offenders = files
    .filter((file) => /^(src|scripts|tests|src-tauri\/src)\//.test(file))
    .filter((file) =>
      file
        .split('/')
        .some((part, index, parts) =>
          grabBag.test(index === parts.length - 1 ? part.replace(/\.[^.]+$/, '') : part),
        ),
    );
  assert.deepEqual(offenders, [], 'put each fact in the module of the concept that owns it');
});

test('the interface uses the bundled fonts, not system-ui', () => {
  const offenders = files.filter(
    (file) =>
      file.startsWith('src/') &&
      /\.(css|vue|ts|html)$/.test(file) &&
      file !== 'src/i18n/generated.ts' &&
      read(file).includes('system-ui'),
  );
  assert.deepEqual(
    offenders,
    [],
    'interface text uses the WOS UI font subsets; editable text fields use sans-serif',
  );
});

test('TypeScript strict checks stay on', () => {
  assert.equal(JSON.parse(read('tsconfig.json')).compilerOptions.strict, true);
  const strictFlags = [
    'strict',
    'noImplicitAny',
    'strictNullChecks',
    'strictFunctionTypes',
    'strictBindCallApply',
    'strictPropertyInitialization',
    'noImplicitThis',
    'alwaysStrict',
    'useUnknownInCatchVariables',
  ];
  for (const file of files.filter((name) => /(^|\/)tsconfig[^/]*\.json$/.test(name))) {
    const options = JSON.parse(read(file)).compilerOptions ?? {};
    for (const flag of strictFlags)
      assert.notEqual(options[flag], false, `${file} turns off ${flag}`);
  }
});

/** Sources that keep the application offline: itself, inline data, local objects and Tauri IPC. */
const LOCAL_SOURCES = ["'self'", "'none'", 'data:', 'blob:', 'ipc:', 'http://ipc.localhost'];

function cspProblems(policy, extraSources = []) {
  const allowed = new Set([...LOCAL_SOURCES, ...extraSources]);
  const problems = [];
  for (const directive of policy.split(';')) {
    const [name, ...sources] = directive.trim().split(/\s+/);
    for (const source of sources)
      if (!allowed.has(source) && !(name === 'style-src' && source === "'unsafe-inline'"))
        problems.push(`${name} ${source}`);
  }
  return problems;
}

test('the content security policies allow no remote sources', () => {
  const html = read('src/app/index.html');
  const webPolicy = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(html)?.[1];
  assert.ok(webPolicy, 'src/app/index.html has a Content-Security-Policy');
  assert.deepEqual(cspProblems(webPolicy), [], 'web policy');

  // vite.config.mts rewrites the web policy for the Tauri build and the development server.
  const rewrites = [
    ...read('vite.config.mts').matchAll(/\.replace\(\s*"([^"]*)",\s*"([^"]*)"\s*\)/g),
  ];
  assert.ok(rewrites.length >= 3, 'the policy rewrites in vite.config.mts were found');
  for (const [, , replacement] of rewrites)
    assert.deepEqual(cspProblems(replacement), [], `vite.config.mts: ${replacement}`);

  const security = JSON.parse(read('src-tauri/tauri.conf.json')).app.security;
  assert.deepEqual(cspProblems(security.csp), [], 'desktop policy');
  assert.deepEqual(
    cspProblems(security.devCsp, ['http://127.0.0.1:1420', 'ws://127.0.0.1:1420']),
    [],
    'desktop development policy',
  );
});

test('each sentence of the page description is in README.md', () => {
  const description = /name="description"\s+content="([^"]+)"/.exec(
    read('src/app/index.html'),
  )?.[1];
  assert.ok(description, 'src/app/index.html has a description');
  const readme = read('README.md');
  for (const sentence of description.split(/(?<=\.)\s+/))
    assert.ok(readme.includes(sentence), `README.md does not contain: ${sentence}`);
});

test('the desktop window can call only app commands and basic window and event functions', () => {
  for (const file of files.filter((name) => /^src-tauri\/capabilities\/.+\.json$/.test(name)))
    for (const permission of JSON.parse(read(file)).permissions) {
      const id = typeof permission === 'string' ? permission : permission.identifier;
      assert.match(
        id,
        /^(allow-[a-z0-9-]+|core:(window|event):allow-[a-z0-9-]+)$/,
        `${file}: ${id}`,
      );
    }
  // These plugins open shells, the network, arbitrary files or processes, or update the app.
  assert.doesNotMatch(
    read('src-tauri/Cargo.toml'),
    /^tauri-plugin-(shell|http|fs|updater|upload|websocket|process)\b/m,
  );
});

test('only the About links and the problem report forms open a browser', () => {
  // open_about_link accepts fixed link identifiers only; open_data_folder opens the app's own folders.
  // The report forms take the interface language and no user data (src/platform/about-links.ts).
  const calls = (pattern, filter) =>
    files
      .filter((file) => filter.test(file))
      .flatMap((file) => [...read(file).matchAll(pattern)].map(([call]) => `${file}: ${call}`));
  const reason =
    'a new way to open a browser or another program crosses a product boundary in AGENTS.md; get the confirmation first';
  assert.deepEqual(
    calls(/\bopen_(url|path)\b|\breveal_item_in_dir\b|\.opener\(\)/g, /^src-tauri\/src\/.+\.rs$/),
    ['src-tauri/src/about.rs: open_url', 'src-tauri/src/app_data.rs: open_path'],
    reason,
  );
  assert.deepEqual(
    calls(/\bwindow\.open\s*\(|target="_blank"/g, /^src\/.+\.(ts|vue|html)$/),
    [
      'src/app/components/AboutDialog.vue: target="_blank"',
      'src/app/components/AboutDialog.vue: target="_blank"',
      'src/app/components/TroubleshootDialog.vue: window.open(',
    ],
    reason,
  );
});

test('test files are where their runner finds them', () => {
  const misplaced = files
    .filter((file) => /\.(test|spec)\.[cm]?[jt]s$/.test(file))
    .filter(
      (file) =>
        !/^tests\/(algorithm|business)\/.+\.test\.ts$/.test(file) &&
        !/^tests\/e2e\/.+\.spec\.ts$/.test(file) &&
        !/^scripts\/[^/]+\.test\.mjs$/.test(file),
    );
  assert.deepEqual(
    misplaced,
    [],
    'Vitest runs tests/algorithm and tests/business, Playwright tests/e2e, node --test scripts',
  );
});

test('the four READMEs have the same sections, items, table rows and links', () => {
  const shape = (file) => {
    const lines = read(file).split(/\r?\n/);
    return {
      sections: lines.filter((line) => line.startsWith('## ')).length,
      items: lines.filter((line) => line.startsWith('- ')).length,
      tableRows: lines.filter((line) => line.startsWith('| ')).length,
      // Language and changelog links differ by language.
      links: [...read(file).matchAll(/\]\(([^)]+)\)/g)]
        .map(([, target]) => target)
        .filter((target) => !/^(README|CHANGELOG)/.test(target)),
    };
  };
  const english = shape('README.md');
  for (const file of ['README.zh-CN.md', 'README.ja.md', 'README.ko.md'])
    assert.deepEqual(shape(file), english, `${file} differs from README.md`);
});

test('relative links in Markdown files point to existing files', () => {
  const broken = [];
  for (const file of files.filter((name) => name.endsWith('.md')))
    for (const [, target] of read(file).matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^(https?:|mailto:|#)/.test(target)) continue;
      const path = decodeURIComponent(target.split('#')[0]);
      if (!existsSync(join(root, dirname(file), path))) broken.push(`${file}: ${target}`);
    }
  assert.deepEqual(broken, []);
});
