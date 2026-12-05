# Contributing

## Set up

You need Git and Node.js 26 with npm (see `.node-version`). For the desktop app you also need rustup, which installs the Rust toolchain pinned in `rust-toolchain.toml`, and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your system.

Set `IBM_TELEMETRY_DISABLED=true` before you install dependencies. This turns off the installation telemetry of the IBM Plex font packages.

```sh
npm ci
npm run dev          # browser UI at http://127.0.0.1:1420
npm run dev:desktop  # desktop window; stop `npm run dev` first, both use port 1420
```

Builds default to debug. Add `-- --release` for a release build, for example `npm run build:desktop -- --release`. In a debug desktop build, Shift+right-click and choose Inspect to open the DevTools.

## Check a change

| Command | When | What it runs |
| --- | --- | --- |
| `npm run verify` | Every change | Lint, format, types, version, unit and tooling tests, the web build, the browser UI tests at two pixel ratios and the web archive check. Install the browser once with `npm exec -- playwright install chromium` (add `--with-deps` on Linux). |
| `npm run verify:desktop` | Changes in `src-tauri/` | rustfmt, the desktop build, Rust tests and Clippy; on Windows also the native UI tests. |
| `npm run test:fonts` | Font or UI text changes, after `npm run build` | Small text in four languages at 100%, 125% and 150% scale and in every theme. |
| `npm run test:ipc` | IPC transport changes, Windows only | Checks the built app's IPC transport. It runs the app with your own application data, so use disposable app state. |

Physical controllers and native behavior on other systems need manual checks. Say in the pull request which checks you did not run.

## Branches and pull requests

`dev` is the default branch; `main` supplies the releases. Start from `dev` and open the pull request against `dev`. Any branch name works.

| Maintainer work | Start from | Route |
| --- | --- | --- |
| Feature or routine fix | `dev` | `feature/*` → `dev` → `main` |
| Fix that must reach a release first, also for CI | `main` | `hotfix/*` → `main`, then `main` → `dev` |

Describe the user-visible result and the checks that you ran. A commit message is one line, `genre(module): summary`; the commit-msg hook checks it. Opening a pull request does not publish packages or deploy the website.

[AGENTS.md](AGENTS.md) has the project rules. They apply to people and to coding agents. [docs/RELEASING.md](docs/RELEASING.md) describes releases.
