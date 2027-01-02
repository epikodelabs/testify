# Changelog

## 1.0.69 - 2027-01-02

- Browser test report now shows running suites and failures live, defaults to failed specs, and adds sortable summary metrics and verdict stickers.
- Browser runs are skipped when cached results are current, cached Node runs improved, and cached replay reports current elapsed time.
- Result cache now stores a compact dependency graph shared with inspection.
- Browser Jasmine runtime now runs in a hidden iframe, isolated from the page.
- Replaced `tsx` with Node module hooks and Oxc.
- Fixed oversized Jeronimo strings being truncated and normalized skipped-test reporting in summaries.
- Refreshed the CLI preparation card layout.

## 1.0.66 - 2026-12-29

- Browser test pages and the CLI now communicate using the Jeronimo binary format, including support for very large values.
- Watch mode now detects changes more reliably, shows a clearer browser status page, and adds `--headed`; also fixed bugs in caching, timeouts, Node test failures, terminal output, and TypeScript import resolution.

## 1.0.65 - 2026-12-29

- Testify now caches compiled files and previous test results, rebuilding only what changed; use `--no-cache` to force a full rebuild and complete run.
- Run results are saved as a timestamped JSON file with durations and per-spec results, linked from the test summary.

## 1.0.64 - 2026-12-28

- Fixed output paths when source and test files live in separate directories.

## 1.0.63 - 2026-12-18

- Added support for `.test.ts`, `.test.js`, and `.test.mjs` test filenames alongside `.spec.*`.
- Added timestamped run logs with discovered files, test results, console output, warnings, and skipped tests.

## 1.0.62 - 2026-12-11

- Node.js tests now run in a separate child process, so crashes or global errors in tests do not take down the runner.
- `testify init` now sets up VS Code to debug the current spec through the Testify CLI; `jasmine init` keeps the standalone Jasmine debug entry.
- Fixed terminal progress glitches, Ctrl+C cleanup, and error messages.

## 1.0.61 - 2026-11-22

- Fixed test discovery for absolute and relative test directories on Windows and Linux.
- Fixed lock files on Windows so projects on different drives do not collide.

## 1.0.59 - 2026-10-26

- `testify init` now creates and updates `.vscode/launch.json` with the single-spec debug configuration, replacing old entries while keeping unrelated ones.
- Fixed garbled terminal progress in narrow or short windows and when tests print console output.

## 1.0.58 - 2026-10-24

- Browser runs now skip Node-only specs with an explanation, and coverage no longer runs out of memory on large dependency graphs.
- `--file` filters now run before preparation and execute every matching spec file.
- Improved error messages, Ctrl+C cleanup, and exit codes for skipped or incomplete runs.

## 1.0.57 - 2026-10-12

- Testify now downloads the required Playwright browser automatically when the selected browser is not installed.

## 1.0.56 - 2026-09-28

- Browser reports now show the real random order and seed, and summaries identify skipped, disabled, incomplete, and not-run specs.
- Fixed narrow-terminal layout and empty suites being counted as tests.

## 1.0.54 - 2026-09-24

- Terminal output now shows clearer mode-aware preparation steps, Testify version, and environment details, and adapts to narrow windows.

## 1.0.53 - 2026-09-23

- Added a live color-coded progress meter for test runs and restored per-test progress dots.

## 1.0.52 - 2026-09-20

- Redesigned terminal output with consistent panels for preparation, results, coverage, and errors.
- Watch mode now reports file changes and shutdown more clearly, and Ctrl+C exits cleanly.

## 1.0.51 - 2026-08-29

- Reduced false error output during normal file and package lookups.

## 1.0.50 - 2026-08-29

- Errors during cleanup, discovery, configuration, browser, and process handling are now logged instead of silently ignored.

## 1.0.42 - 2026-08-29

- Warnings and errors now appear consistently across all runner components.

## 1.0.41 - 2026-08-21

- Error messages are easier to read.

## 1.0.40 - 2026-08-17

- Added `--file` and `--suite` to run selected spec files or suites, combinable with AND matching.
- Added `--version` to print the Testify version.

## 1.0.39 - 2026-08-13

- Reworked and stabilized the test engine and public API.
- Uncaught exceptions and unhandled promise rejections during tests are now reported as test failures.

## 1.0.37 - 2026-08-07

- Project setup is now explicit via `testify init` and `jasmine init`; automatic setup during `npm install` was removed.
- Replaced the legacy `esm-loader.mjs` with a `tsx`-based runtime and improved Node.js 22, TypeScript, relative-import, and VS Code debugging support.

## 1.0.36 - 2026-07-31

- Fixed startup failure on Node.js 22 caused by a `minimatch` import.

## 1.0.35 - 2026-07-30

- `@types/jasmine` is now a peer dependency, and Jasmine types are added to `tsconfig.json` during install.
- `testify init` now only creates `testify.json`.

## 1.0.34 - 2026-07-29

- Fixed published package contents, Windows setup during `testify init`, inherited tsconfig path aliases, and Vite/Rolldown build compatibility.
- Switched browser automation to the standard `playwright` package and stopped writing machine-specific paths into `testify.json`.

## 1.0.33 - 2026-07-24

- Browser, watch, and Node runners now load only test files and their imports instead of every source file upfront.
- Added options for loading setup modules before tests and for Angular JIT support, and improved `.mjs` and workspace package serving.
- Playwright browsers are no longer downloaded during `npm install`.

## 1.0.30 - 2026-07-09

- Generated test filenames now include a hash to prevent collisions.

## 1.0.29 - 2026-06-20

- Ctrl+C now reliably stops test runs, including headless browsers, and the `jasmine` CLI no longer crashes when logging non-Error values.

## 1.0.28 - 2026-06-11

- Fixed a `jasmine` CLI crash in Node.js ESM mode when resolving its own dependencies.

## 1.0.27 - 2026-06-11

- Restored proper box-drawing characters in terminal output and fixed coverage text formatting.

## 1.0.26 - 2026-06-11

- `--ansi` now produces plain ASCII output with no colors, emoji, cursor control, or live status lines.

## 1.0.25 - 2026-06-10

- Improved browser cleanup so Ctrl+C and SIGTERM do not leave browser processes running, and interrupted runs print a summary.

## 1.0.24 - 2026-06-01

- Fixed coverage source mapping, watch-mode rebuild races, terminal width calculation, cleanup, and made `--browser node` run headless.

## 1.0.23 - 2026-05-27

- Added `--project` to run tests for one package or directory and `--exclusive` to stop a previously running Testify instance.

## 1.0.22 - 2026-05-21

- Fixed module loading and runtime errors, clarified exit codes, and improved long-line wrapping in console output.

## 1.0.20 - 2026-02-14

- Single Ctrl+C now aborts the run cleanly; fixed double Ctrl+C handling and console line merging.

## 1.0.11 - 2025-10-03

- Initial public release with a browser-based Jasmine runner, CLI binaries, watch mode with hot reload, coverage, and VS Code debugging.
