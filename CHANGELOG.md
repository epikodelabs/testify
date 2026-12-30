# Changelog

## 1.0.66 - 2026-12-29

### Added

- Use the Jeronimo binary codec for WebSocket communication, with chunked encoding for large strings. JSON text frames are not part of the protocol and are rejected with a clear diagnostic.
- Improve HMR and watch mode with consistent dependency analysis, cleaner status output, a visible browser status page, and a new `--headed` option.
- Format `jasmine` CLI durations with integer units, matching the testify summary convention.

### Fixed

- Warm-cache runs no longer crash with `ERR_MODULE_NOT_FOUND` after a browser-mode build overwrote node-mode artifacts with unhashed chunk imports.
- The browser page marks a run finished only after `jasmineDone` reached the socket; a queued completion is flushed on reconnect instead of being stranded behind the no-reconnect guard.
- A reporter exception during `jasmineDone` no longer skips the `testsCompleted` emit (which turned finished runs into completion-timeout internal errors).
- `hmr:error` broadcasts are surfaced in the browser page console.
- `--timeout` applies in watch mode: the per-spec timeout script waits for the asynchronously booting Jasmine namespace instead of throwing a silent ReferenceError.
- Preparation-card diagnostics are flushed on every early-return exit path, so redirected/CI runs no longer exit 3 or 4 with zero output.
- `--ansi`/`NO_COLOR` disables the live result table's cursor control, as the flag documents.
- Generated runner code interpolates filenames and env values via `JSON.stringify`, so spec filenames with quotes or odd config values no longer break every run.
- The isolated Node child captures `unhandledRejection`/`uncaughtException` as global failures (like the in-process runner) instead of dying and discarding all results.
- Result-cache replay matches cached results by `fullName` first, preventing duplicate descriptions from cross-binding results between files; cached failures outside the active selection no longer flip the reported verdict.
- `testify init init` reports a duplicate-command error instead of "Unknown command: init".
- Watch mode ignores `coverage: true` from testify.json (with a warning) instead of instrumenting every rebuild and discarding the results.
- Signal-cleanup failures are written directly to stderr instead of being dropped after output shutdown.
- Unknown-browser warnings no longer claim a Node.js fallback that never happens.
- `mergeUserConfig` honors explicit falsy overrides such as `sourcemap: false`.
- Dependency graphs resolve `./foo.js` specifiers from TypeScript importers to `foo.ts` when it exists, matching the bundler.

## 1.0.65 - 2026-12-29

### Added

- Add `--no-cache` CLI flag to force a full rebuild and complete test run.
- Write structured run-log JSON with durations, CRC32 hashes, and results per spec and file.
- Cache compiled files and test results by CRC32 with transitive dependency invalidation.

### Changed

- Replace the separate per-run log file with the result-cache JSON; the test summary links to it.

## 1.0.64 - 2026-12-28

### Fixed

- Correct the source output base for projects with separate test directories.

### Changed

- Use `node:` protocol for built-in imports and resolve lint findings across the codebase and test specs.
- Refresh dependencies (rollup 5, and the npm-minor-patch group).

## 1.0.63 - 2026-12-18

### Added

- Support `.test.ts`, `.test.js`, and `.test.mjs` spec filenames alongside `.spec.*`.
- Write detailed run logs to timestamped `testify-<date>_<time>.log` files in `outDir`.

### Changed

- Run logs include discovered files, per-spec results, suppressed console output, warnings, and skipped specs; the summary links to the log.
- Document shell output redirection in the README.
- Environment panel values are right-aligned, collapse to one fact per line on narrow terminals, and format memory as `88MB`.

### Fixed

- Log HMR watcher and Node runner stop failures instead of leaving rejections unhandled.
- Use deterministic sorting and safer regular expressions, and remove unused logging APIs.

## 1.0.62 - 2026-12-11

### Fixed

- Node-mode spec console output is buffered while the live results table is visible, preventing desynchronized redraws.
- The live results table keeps its footer and suite rows aligned when the first suite completes.
- Aborting a run stops the isolated Node process, and cleanup tolerates partially initialized runners.
- Isolated Node failures preserve the child stack, removing the doubled `Error: Error:` prefix.
- Static file paths are validated, terminal scanning uses linear patterns, and CI workflows use read-only tokens.
- `testify init` works with Commander 14's stricter positional parsing.

### Changed

- Node runs use an isolated child process; messages say "Node test runner".
- Incomplete runs print a plain status line; interrupts print no banner and report through the exit code.
- The `jasmine` reporter draws only a live TEST RUN panel with dot progress and counters, and omits per-spec skipped entries.
- Preparation warnings and skipped-spec details go to `testify.log`; terminals show short summaries.
- `testify init` runs the current file through the Testify CLI in VS Code; `jasmine init` keeps its jasmine entry.
- Runtime and build dependencies updated; `copyfiles` and unused `rollup-plugin-copy` removed.

## 1.0.61 - 2026-11-22

### Fixed

- Discover source and spec files from both absolute and relative directories on Windows and Linux. Absolute Linux paths keep their leading slash when building glob patterns.
- Remove colons from PID lock filenames while retaining drive letters to distinguish projects on different Windows drives.

## 1.0.59 - 2026-10-26

### Fixed

- In-process Node runs buffer spec console output while the live result table is on screen and flush it after the table closes. Interleaved writes (for example the Angular dev-mode banner printed by the specs themselves) used to desynchronize the reporter's cursor-tracked redraw, stacking duplicate progress and suite rows.
- Live panels (preparation and the result table) write every frame with auto-wrap (DECAWM) disabled and restore it before returning. When the reported terminal width overstates the real window — a Windows console whose buffer stays wider than its window after a resize — a row's trailing character used to land on the physical last column and advance the cursor an extra line per row, so successive frames interleaved instead of replacing: step rows stranded mid-list, duplicate borders, split entries.
- The live preparation panel stops cursor-based redraws when its card reaches the terminal viewport height — a long diagnostic block, or the window shrinking mid-run. Cursor-up sequences cannot reach rows that have scrolled into scrollback, so edits used to clamp at the viewport's top row: step updates overwrote one visible line while the rest of the panel went stale, and replacement frames stacked under leftover fragments. The panel now degrades to the narrow-terminal behavior — no live surface, one complete card printed at the execution boundary — and short viewports skip the live surface entirely.

### Changed

- `testify init` now creates and updates `.vscode/launch.json` with the current single-spec debug configuration, the same entry `jasmine init` writes. Existing jasmine-style configurations are replaced in place — including legacy ones that still register the removed `esm-loader.mjs` — while unrelated launch configurations are preserved. The launch-config logic moved out of the Jasmine CLI into a shared `vscode-launch-config` module so both init commands stay consistent.

## 1.0.58 - 2026-10-24

### Fixed

- Coverage instrumentation skips vendor chunks (`vendor.mjs`, `vendor2.mjs`, …) that the browser build routes from `node_modules`. Instrumenting these multi-megabyte bundles exhausted the V8 heap during preparation, so a large dependency graph (for example a bundled TypeScript compiler) aborted the runner with `JavaScript heap out of memory` before any test ran.
- Browser runs exclude spec files that import Node-only modules (`node:fs`, `node:path`, Node globals) directly or through the sources they import, and report every exclusion with its reason instead of failing the session inside the browser.
- `-f` file filters now resolve before preparation, locking, and building start, and a basename filter runs every matching spec file instead of an arbitrary one.
- Preparation failures render once as a standardized error block (bright-red headline, indented detail, `↳ Hint:` row) with hints resolved automatically from the failure, and the CLI start backstop prints full stack traces for unclassified errors.
- Failed preparation cards and runtime error panels are routed to stderr while success output stays on stdout, so piped runs keep their diagnostics and exit codes stay meaningful.
- Runs containing skipped, disabled, or incomplete specs exit 0, and original errors are preserved as `cause` through wrapped exit-code errors.
- Configuration and lifecycle failures surface as single attributed diagnostics: tsconfig `extends` resolution, port conflicts (`EADDRINUSE`), and process-lock failures report their cause instead of warn-and-ignore or per-poll stack dumps.
- Cancellation shuts down deterministically: one shared SIGINT/SIGTERM handler, idempotent server and browser cleanup, aborted installs kill their child processes, and buffered page errors surface as warnings on otherwise green runs.


## 1.0.57 - 2026-10-12

### Improved

- Testify now checks the selected Playwright browser during preparation and installs its required Chromium, Firefox, or WebKit revision automatically when it is missing.


## 1.0.56 - 2026-09-28

### Fixed

- Browser reports now show Jasmine's actual randomized order and seed.
- Static browser pages consistently apply configured Jasmine randomization, seed, and stop-on-failure settings.
- Final summaries identify specs that were disabled, incomplete, skipped, or not run instead of presenting an incomplete run as fully passed.
- Narrow terminals render the preparation section once after wrapping, preventing duplicate live-panel frames.
- Browser catalog counts no longer treat empty suites as executable specs.

## 1.0.54 - 2026-09-24

### Fixed

- Refined terminal output with mode-aware preparation stages and stable live results.
- Added Testify version and compact two-column environment details.
- Added responsive banner rendering for narrower terminals.
- Fixed preparation/output overlap and terminal ownership issues.

## 1.0.53 - 2026-09-23

### Improved

* Added a live, color-coded test progress meter for interactive terminals at the bottom of the results panel, with a divider and the same bar style used by coverage output.

### Fixed

* Restored per-spec execution dots in the live TEST RESULTS table: suite rows were four cells wider than the Ink panel body, so the right-aligned glyph column wrapped onto a row that the table never reads.

## 1.0.52 - 2026-09-20

### Improved

* Restyled interactive test preparation, live execution, results, summaries, coverage, and diagnostics with consistent Ink terminal panels.
* Kept browser test output isolated from host-only Ink dependencies and reduced repeated playground startup messages in browser DevTools.
* Improved watch-mode lifecycle reporting, HMR change classification, and clean Ctrl+C shutdown behavior.

### Fixed

* Prevented terminal panels from wrapping, duplicating, or leaving unfinished borders during live output updates.
* Added browser-safe global and environment shims for generated test pages.

## 1.0.51 - 2026-08-29

### Fixed

* Removed self-test progress noise from intentional BrowserManager failure fixtures and stopped reporting undefined suite-tree counts when reporter tests start without catalog data.

* Replaced exception-driven file and module existence probes with non-throwing checks in relative resolution, browser asset discovery, file discovery, project setup, and Vite input classification.
* Kept unexpected browser cleanup failures observable without using empty promise rejection handlers.
* Removed false `ERROR` output for normal missing-path and missing-package probe results.

## 1.0.50 - 2026-08-29

### Fixed

* Ensured caught errors are always logged instead of being silently swallowed.
* Added error logging to cleanup, fallback, file discovery, package resolution, configuration, browser, and process-management paths.
* Replaced empty `catch` and promise rejection handlers with explicit error logging while preserving existing recovery behavior.
* Added regression coverage to prevent silent error handling from being reintroduced.
* Avoided exception-driven package/version probing when the local build layout has no `dist/package.json`.
* Kept intentional negative-path tests quiet while preserving production error logging, and removed the config-builder false error for an intentionally empty input set.
* Updated the headed-browser startup regression test to verify logging, cleanup, and the internal-error result without depending on a bare `catch` shape.

## 1.0.42 - 2026-08-29

### Fixed

* Routed warning output through `logger.warn()` and error output through `logger.error()` consistently across browser, HMR, HTTP/WebSocket, process-lock, host-adapter, and runner paths.
* Added regression coverage to enforce logger severity routing for `%warn%` and `%error%` messages.


## 1.0.41 - 2026-08-21

### Fixed

* Improved formatting for errors output.


## 1.0.40 - 2026-08-17

### Added

* Added `--file, -f <spec filename>` and `--suite, -s <suite name>` CLI selection.
* `--file` and `--suite` can be combined; selectors are intersected.
* Added `--version` and `-v` CLI version output.


## 1.0.39 - 2026-08-13

### Improved

* Major core rework: stabilized the main engine, simplified the public API, and streamlined test execution.
* Added tests for the reworked core and runtime behavior.
* Catch and report global exceptions during test runs, including `unhandledRejection` and `uncaughtException`.


## 1.0.37 - 2026-08-07

### Added

* Added suite IDs to runner.listTests() for easier execution with runner.runSuite().
* Added testify init and jasmine init commands for explicit project setup.

### Improved

* Improved standalone Jasmine CLI and VS Code debugging.
* Improved compatibility with Node.js 22 and TypeScript projects.
* Improved runtime module resolution for relative TypeScript imports.

### Changed

* Replaced the legacy ESM loader with a tsx-based runtime.
* Removed automatic project setup during package installation.
* Project configuration is now performed explicitly via testify init or jasmine init.

### Fixed

* Fixed multiple issues affecting standalone Jasmine execution and debugging.
* Fixed CLI bundling and Node runtime compatibility.

### Breaking Changes

* Removed the legacy `esm-loader.mjs` runtime.
* Removed automatic `postinstall` project configuration.
* Project initialization is now explicit and should be performed with:

```bash
npx testify init
```

or

```bash
npx jasmine init
```


## [1.0.36] - 2026-07-31

### Fixed
- **CLI startup on Node.js 22**: Replaced the `minimatch` import used during Vite config discovery with `picomatch`, so `npx testify` no longer fails at startup with `Named export 'minimatch' not found`.

## [1.0.35] - 2026-07-30

### Fixed
- **Peer dependency declaration**: `@types/jasmine` is now declared as a peer dependency so consumer projects get an explicit type requirement instead of relying on testify's internal dev dependency.
- **Install-time tsconfig registration**: The published package now updates the consumer project's `tsconfig.json` during `postinstall` to ensure `compilerOptions.types` includes `"jasmine"`.

### Changed
- **Simplified init command**: `testify init` now only scaffolds `testify.json`, while Jasmine type setup is handled during package installation.

## [1.0.34] - 2026-07-29

### Fixed
- **Published package assembly**: The packaged CLI now reliably includes `postinstall.mjs` and bundled assets such as `assets/favicon.ico`, so installs no longer fail because declared package files are missing from the published artifact.
- **`init` project setup**: `testify init` now installs `@types/jasmine` into the consumer project, updates the relevant tsconfig to include `"jasmine"` in `compilerOptions.types`, and creates an explicit `types` array when one was missing.
- **Windows init installs**: Project dependency installation during `testify init` now launches the package manager in a Windows-safe way, avoiding `spawnSync npm.cmd EINVAL` failures.
- **Path alias resolution**: Vite path aliases now resolve correctly when tsconfig settings are inherited through `extends`, with `baseUrl` and `paths` interpreted relative to the tsconfig file that defines them.
- **Rolldown compatibility**: The invalid incremental build cache option is no longer passed through to Rolldown, removing the `Invalid key: "cache"` warning during test preprocessing.
- **Vite build packaging**: CLI packaging no longer depends on the incompatible `rollup-plugin-copy` target shape, and the deprecated `inlineDynamicImports` usage has been replaced with current Vite/Rolldown-compatible output settings.

### Changed
- **Playwright runtime dependency**: Replaced `playwright-core` with `playwright` for browser automation, simplifying runtime dependency handling and aligning the package with Playwright's standard install surface.
- **Init config scaffold**: Newly generated `testify.json` files now write `viteBuildOptions.preserveModulesRoot` as `"."` instead of an absolute filesystem path.

## [1.0.33] - 2026-07-24

### Fixed
- **Browser bootstrap loading**: The generated browser runner page no longer eagerly imports every built source entry before specs start. It now imports spec entries only and relies on normal ESM dependency loading to pull source modules on demand.
- **HMR startup loading**: Watch-mode startup no longer preloads all built source modules when the browser connects. It now loads only spec entries during initial HMR bootstrap.
- **Node bootstrap loading**: The generated Node runner no longer eagerly imports every built source entry before Jasmine starts. It now imports configured preludes first and then loads only compiled spec entries.
- **`.mjs` module serving**: The built-in HTTP server now serves `.mjs` files with a JavaScript module MIME type.
- **Workspace package serving**: Browser requests for `/node_modules/...` now prefer the consumer workspace's `node_modules` directory, so application dependencies such as Angular packages resolve correctly instead of being limited to `testify`'s bundled dependencies.
- **Dependency installation scope**: Installing `testify` no longer downloads Playwright browser binaries as part of `npm install`. Browser installation is now an explicit separate step.

### Added
- **HTML prelude modules**: Added `htmlOptions.preludeModules` for explicitly loading browser-side setup modules before specs without relying on HTML injection workarounds.
- **Angular JIT support option**: Added `angularOptions.enableJitCompiler` to preload `@angular/compiler` for partially compiled Angular libraries without requiring manual HTML prelude configuration.

## [1.0.30] - 2026-07-09

### Fixed
- **Test filename generation**: Test filenames in the `dist` folder are now generated with a flattened path and a hash (e.g., `my__testfile__${hash}.spec.js`). This approach reduces the possibility of filename collisions in the output directory, ensuring unique and predictable names for test bundles.

## [1.0.29] - 2026-06-20

### Fixed
- **Jasmine CLI error reporting**: Errors and rejected values in the `jasmine` CLI are now safely stringified before logging, preventing crashes when handling non-Error objects or circular structures.
- **Abort signal handling**: A single `Ctrl+C` now more reliably aborts running tests. The CLI tracks repeated `SIGINT`s and force-exits on the second press, the runner propagates the abort signal to the browser manager, and spec result counting uses client-side status values to avoid misreporting failures or pending specs.
- **Headless browser interruption**: The headless browser is now tracked in `BrowserManager.currentBrowser` so `abort()` closes it immediately, stopping long-running navigation or test execution on the first `Ctrl+C`.

## [1.0.28] - 2026-06-11

### Fixed
- **Jasmine CLI runner**: The `jasmine` CLI no longer fails with a `TypeError` in Node.js ESM mode when resolving its own package dependencies.

## [1.0.27] - 2026-06-11

### Fixed
- **Restored Unicode box drawing in TTY mode**: The console reporter once again uses proper Unicode box-drawing borders (┌─┐│└─┘) when running in a TTY, while `--ansi` mode correctly keeps ASCII boxes.
- **Coverage report output**: Coverage text reports now bypass prompt detection by using raw output, preventing formatting artifacts in printed reports.

## [1.0.26] - 2026-06-11

### Changed
- **Real 8-bit mode**: By popular demand, the `--ansi` flag now truly commits to the bit. No more Unicode box-drawing borders, no more emoji checkmarks — just honest ASCII `+---+ | ... | +---+` boxes and plain `[OK] / [ERROR] / [WARN] / [STOP]` labels. All carriage-return trickery and live status lines have been removed; only final suite results are printed once per suite. Colors are also properly disabled when `--ansi` is active.

## [1.0.25] - 2026-06-10

### Added
- **Browser Lifecycle Management**: Improved browser process handling in `BrowserManager` to gracefully manage user interruptions (Ctrl+C) and prevent orphaned processes.
- **Test Interruption Handling**: The new reporter can now gracefully handle `SIGINT` and `SIGTERM` signals, aborting the test run and providing a summary of executed, failed, and incomplete tests.

## [1.0.24] - 2026-06-01

Fixed a broad set of runtime and reporting bugs: coverage now remaps through registered source maps so original source paths appear in reports, the Istanbul instrumenter is recreated per file to avoid counter mutation, HMR rebuild races and graph leaks are resolved, console output width calculations account for all gaps so lines no longer overflow, signal handling and browser lifecycle leaks are cleaned up, `--browser node` implies `--headless`, and `MAX_WIDTH` is now dynamic. Also removed unused dependencies and condensed the README.

## [1.0.23] - 2026-05-27

Added `--project <name>` to run tests scoped to a specific package (resolved via `tsconfig.json` references or workspace definitions) and `--exclusive` to terminate any previously running testify instance before starting a new one. `srcDirs` and `testDirs` are now automatically scoped under the resolved project directory when `--project` is provided.

## [1.0.22] - 2026-05-21

Resolved a broad set of runtime bugs, ESM compatibility issues, and internal regressions. Revised exit codes for clearer CLI failure interpretation and improved console wrapping so long output stays readable.

## [1.0.20] - 2026-02-14

Single `Ctrl+C` now aborts the current run and exits cleanly, double `Ctrl+C` handling during interrupted runs was fixed, and line merging in console output was corrected. Suite labels now always use exactly one space before dot fill and respect `MAX_WIDTH`.

## [1.0.11] - 2025-10-03

Initial public release of `testify` with browser-based Jasmine runner, CLI binaries with shebang support, watch mode with hot module reloading, WebSocket-based event forwarding, Istanbul coverage support, and VS Code debug integration.
