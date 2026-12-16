# Repository instructions

These are the rules that the checks cannot enforce. `npm run verify` runs the checks. Do not change a rule or a check to allow your own change; ask the user first.

## Compatibility

- The `.wos` format and the original Windows BMHelper beta 4′ `.bmh` format are locked: their layout, field encoding and read/write results must not change. The pinned `wos-file` and `bmh-file` packages implement them; the [bmh-file repository](https://github.com/gumi-conqueror/bmh-file) keeps the format contract in `FORMAT.md`.
- If a request would change `.wos` or `.bmh` compatibility, explain the exact change and its effects, and get explicit confirmation before you implement it. The request itself is not confirmation. Continue unrelated work meanwhile.
- `.wosdx` projects, recovery data and stored preferences are internal formats. Change them when that makes the code simpler: increase their version and write in the changelog what older data loses. Do not add compatibility layers for them.
- The two locked formats are the only fixed rules. All other rules here are defaults that can change for user goals and human maintenance.

## Product model

These rules come from woslicerIII, BMHelper beta 4′ and the BMS tools downstream (BMSE, beatoraja). New features stay inside them.

- The timeline is the chart grid: 192 ticks per 4/4 measure at one constant BPM. BPM and Shift fit the audio to the grid. Shift is a fine trim in ticks that keeps its fraction; the original default is −0.1.
- Slice _n_ starts at marker _n_ and ends at marker _n_ + 1; the last slice ends at the audio end. The marker index is the slice file number and the #WAV number. An export never skips or renumbers a slice inside the audio.
- A player starts a slice at its note time, so a slice starts at its marker. Before the audio start, a slice begins with silence; a slice that lies fully before the audio still exports. Markers after the audio end do not export.
- One #WAV number plays one sound at a time, so each slice has its own number. A chart has 1295 numbers (01–ZZ), or 3843 with `#BASE 62`, for all its tracks.
- A project is one song. Its tracks are stems that share BPM, Shift and the grid. A BMHelper recording uses recording positions and reaches the song through BMHelper definitions; do not mix stems and BMHelper recordings in one project.
- Out of scope: tempo and meter changes, bmson output, a Shift for each track, free placement of audio clips.

## Product boundaries

- The application works offline and keeps user data local. Do not add telemetry, uploads, update checks, remote assets or cloud services. The only external links are the fixed About links and the problem report forms. They open after a click, and their addresses carry no user data.
- Audio processing stays in the audio Worker. File access goes through host grants. Exported audio does not change unless the user asks for it.
- Project code uses MIT. Put credits in NOTICE. Take dependency licenses from npm and Cargo metadata; do not copy them into the repository.
- A request that crosses one of these boundaries needs the same explicit confirmation as a change to a locked format.

## Code

- Give each fact one owner. A format rule, unit conversion, limit, default or naming scheme lives in the module named after its domain concept, and other code reads it there. Keep code separate when it only looks similar and changes for different reasons.
- Write the main flow of a feature in one function, in the order of its steps, even when it is long. Extract a function or file only when it has a second user, owns state or a lifecycle, crosses a boundary (platform, file format, Worker), or names one of several independent parts, such as one gesture or one drawing layer. Remove layers that only rename and forward. Size and smell metrics find candidates; they are not a reason to refactor.
- When two code paths implement one rule differently, make them the same. Do not add a parameter to keep the difference.
- Validate unknown values once, at the boundary that owns them, and pass typed values inward. Do not check again what a schema, constructor or type already guarantees.
- Catch an error only where the caller can recover or report it.
- Before you add complexity for an unlikely race or security edge case, tell the user the failure mode, its likelihood and its cost, and get agreement.
- Between valid implementations, choose the one that is easier for people to maintain. These rules take precedence over generic skill advice.
- To change `wos-file`, `bmh-file` or `audio-decode`, change and test it in its own repository and push it first. Then update the pin here and run the checks.

## Tests

- Test algorithm units and business units. An algorithm unit is a pure computation (`tests/algorithm/`). A business unit is one user task from input to result, through the driver in `tests/support/app.ts` (`tests/business/`).
- Take expected values from hand calculations, format specifications or files from the original programs. Do not compare with a second implementation of the rule, and do not repeat its formula.
- Do not test code that only tests use, internal call counts or private state. Do not set a coverage target. Delete tests that break these rules.
- Run `npm run verify` before you report a change as complete. Also run `npm run verify:desktop` after changes in `src-tauri/`, and `npm run test:fonts` after font or UI text changes. Report the platform and the checks that did not run.

## Git

- Branch `feature/*` from `dev`. Pull requests target `dev`. Fixes that must reach `main` before the next feature release use `hotfix/*` from `main`; then `main` merges into `dev`.
- A commit message is one line, `genre(module): summary` in the imperative mood, with no body and no footers such as co-author lines. The commit-msg hook checks the form.
- Push, merge, tag or publish only with explicit authorization. Do not add CI workflows or deployment steps unless the user asks.

## Text

- Add each change that users notice and care about to both changelogs, English and Chinese, as one short line about the effect on everyday use. If you are not sure that users care, omit it. Leave out implementation, dependencies, tooling, refactors and documentation. Use the history to put a change in the release where it first appeared. [docs/RELEASING.md](docs/RELEASING.md) has the version and release steps.
- The README exists in English, Chinese, Japanese and Korean with the same content and the terms of the UI. Technical text, such as this file, docs and code comments, is in English only.
- Write English in ASD-STE100 style: short sentences, explicit actors, consistent terms. In Japanese and Korean UI text, use plain forms, nominal endings and established localized terms. When you shorten text, keep its conditions, placeholders and data-loss warnings.
- A menu command ends with `…` when it needs more input before it finishes, such as a file or calibration taps. A command that only shows a window has none.