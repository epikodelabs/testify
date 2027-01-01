# testify

A test runner for Jasmine that runs tests in **real browsers** (Chromium, Firefox, WebKit/Safari) or **Node.js**, with TypeScript, HMR, an interactive browser report, and code coverage out of the box.

<p align="center">
  <a href="https://github.com/epikodelabs/testify/actions/workflows/build.yml"><img src="https://github.com/epikodelabs/testify/actions/workflows/build.yml/badge.svg?branch=main" alt="Build Status"></a>
  <a href="https://www.npmjs.com/package/@epikodelabs/testify"><img src="https://img.shields.io/npm/v/@epikodelabs/testify.svg?style=flat-square" alt="NPM Version"></a>
  <a href="https://www.npmjs.com/package/@epikodelabs/testify"><img src="https://img.shields.io/npm/dt/@epikodelabs/testify.svg?style=flat-square" alt="NPM Downloads"></a>
</p>

---

## Highlights

- 🌐 Real browser testing via Playwright — Chromium/Chrome, Firefox, WebKit/Safari, not JSDOM
- ⚡ Node.js mode for fast unit tests in an isolated child process
- 🔥 Hot Module Reload in headed watch mode
- 🧭 Live Playground `session` API in browser DevTools — discover, plan, shard, run, retry
- 📊 Interactive browser test report — live suite progress, failure stacks, performance tab, clickable and sortable summary metrics
- 📦 TypeScript + source maps, zero config, `tsconfig` path aliases and workspace projects
- 🎯 Run selected specs, suites, or files; control randomization, `--bail`, and per-spec timeouts
- 📈 Istanbul coverage (HTML, LCOV, text) with source-map remapping
- ⚡ Incremental build and result caches; `--no-cache` to bypass them
- 🐞 VS Code debugging for single specs via `testify init`

---

## Installation

Requires Node.js 22.15 or newer.

```bash
npm install --save-dev @epikodelabs/testify
npx playwright install        # optional: preinstall browser binaries
```

`npm install` only installs JavaScript dependencies — browser binaries are not downloaded during install. Before a browser run, Testify checks the selected Playwright browser and automatically installs its required Chromium, Firefox, or WebKit revision when it is missing.

---

## Quick Start

```bash
npx testify init              # creates testify.json and configures editor/debug support
```

Write tests as normal `.spec.ts` or `.test.ts` Jasmine specs (`.js` and `.mjs` work too):

```typescript
// tests/calculator.spec.ts
import { Calculator } from '../src/calculator';

describe('Calculator', () => {
  it('should add', () => {
    expect(new Calculator().add(2, 3)).toBe(5);
  });
});
```

Run:

```bash
npx testify                   # headed browser (Chrome by default)
npx testify --headed          # force a headed browser even if testify.json sets headless
npx testify --headless        # headless browser (CI)
npx testify --browser node    # fastest, Node.js only
npx testify --coverage        # with code coverage
npx testify --watch           # HMR watch mode (headed only)
```

`testify init` creates `testify.json` when missing, adds `"jasmine"` to `compilerOptions.types` in your `tsconfig.json` (or `tsconfig.spec.json` / `tsconfig.test.json` / `tsconfig.jasmine.json`), and creates or updates `.vscode/launch.json`. If `@types/jasmine` is not installed, it prints the install command.

---

## Execution Modes

| Mode | Command | Best For |
|------|---------|----------|
| Browser (headed) | `npx testify` or `npx testify --headed` | Development, debugging |
| Headless browser | `npx testify --headless [--browser chromium\|firefox\|webkit]` | CI/CD |
| Node.js | `npx testify --browser node` | Fast unit tests |
| Watch | `npx testify --watch` | Rapid iteration with HMR |

**Notes:**
- `--watch` requires headed browser mode; it cannot be combined with `--headless`, `--coverage`, or `--browser node`.
- `--headless` and `--headed` are opposites and cannot be combined. `--headed` overrides `headless: true` in `testify.json` and cannot be used with `--browser node`.
- `--browser node` implies headless mode.
- Plain `npx testify` always performs a one-shot run; watch mode is opt-in via `--watch` (a `watch` value in `testify.json` is ignored by the CLI).
- `--coverage` and watch mode are mutually exclusive; coverage from `testify.json` is disabled with a warning in watch mode.
- In Node.js mode, suppress spec console output with `--silent`, `--quiet`, `-q`, or `"suppressConsoleLogs": true`.
- Browser runs automatically exclude specs whose dependency graph imports Node-only modules or globals, and report the reason for each exclusion. Run those specs with `--browser node`.
- Test files are discovered by `testDirs` as `*.spec.{ts,js,mjs}` and `*.test.{ts,js,mjs}`; source files are discovered by `srcDirs`.

---

## Run the Tests You Need

Use `--file` (`-f`) to select spec files and `--suite` (`-s`) to select suites and their descendants:

```bash
npx testify --file forms.spec.ts
npx testify -s Validation
npx testify --file forms.spec.ts --suite Validation
```

Selectors combine with AND. A basename such as `login.spec.ts` selects every matching file; `--file login` matches `login.spec.ts` and `login.test.ts`. An explicit relative or absolute path selects only that file. Multiple matching files run together and are listed before preparation. An unmatched explicit selector exits with usage code `2`.

Other run controls:

```bash
npx testify --random --seed 42       # reproducible randomized order
npx testify --no-random              # declaration order
npx testify --bail                   # stop on the first expectation failure
npx testify --timeout 30000          # per-spec timeout in milliseconds
```

---

## Playground and Session API

In headed watch mode, Testify exposes a live `session` object in browser DevTools. The watch page shows the live status and available commands while HMR keeps the catalog current.

```js
session.tests()
session.suites()
session.files()

const plan = session
  .plan()
  .filter(test => /validation/i.test(test.fullName));

const result = await session.execute(plan);
const failed = plan.where(result, 'failed'); // 'passed' | 'failed' | 'unresolved'
await session.rerun();
await session.retry();
```

Plans can be shaped with `filter`, `slice`, `add`, `subtract`, `intersect`, `not`, and `where`. Session also supports `run`, `runSpec`, `runSuite`, `runFile`, deterministic `shard`/`partition`, `setSeed`/`resetSeed`, `stats`, `revision`, `changes`, `refresh`, searchable `session.help()`, and `await session.exit()`.

The same stable `RunnerSession` API is available programmatically from `@epikodelabs/testify`; low-level building blocks (`CatalogState`, `PlanningEngine`) live under `@epikodelabs/testify/internals`.

---

## Browser Test Report

Browser runs display a report in the runner page:

- **Live progress** while suites and specs are running.
- **Summary** with finish time, randomization seed/order, and clickable metric counts (`suites`, `passed`, `failed`, `skipped`, `excluded`).
- **Metric lists** showing suites or specs for the selected metric, sortable by column headers (for example suite name, spec count, spec name, or duration).
- **Tabs** for the nested spec list, failure details with messages and stack traces (selected automatically when failures exist), and performance statistics with the slowest specs.

---

## Code Coverage

```bash
npx testify --coverage
```

Generates `coverage/index.html`, `coverage/lcov.info`, `coverage/coverage.txt`, and a console text summary. Coverage is remapped through source maps, skips spec files and vendor chunks, and is unavailable in watch mode.

---

## Caching

Testify caches compiled files and test results by content hashes of each source file and its dependencies. Changed files invalidate their dependents; unchanged specs can replay cached results.

Structured run results are stored in `.testify-result-cache-<date>_<time>.json` in `outDir`; the latest file is reused and linked from the test summary. The resolved dependency graph and browser-compatibility inspections are stored once in `.testify-dependency-cache.json` in `outDir`; result cache entries store only their closure fingerprint. The result cache is disabled for `--coverage`, `--watch`, `--bail`, and runs with global errors. `--no-cache` bypasses both caches and forces a full rebuild and complete run.

---

## Single Spec Debugging

Configure editor support once:

```bash
npx testify init
```

This creates or updates `.vscode/launch.json` with a **Debug current spec (testify)** entry that runs the current file through the Testify CLI in Node.js mode:

```bash
node --enable-source-maps \
  ./node_modules/@epikodelabs/testify/bin/testify \
  --browser node \
  --file ./tests/example.spec.ts
```

Set breakpoints in VS Code and press F5. Testify uses Node.js module hooks with Oxc and the nearest TypeScript project configuration, including path aliases and relative TypeScript imports.

The standalone `jasmine` CLI remains available for single-spec Node.js runs, and `npx jasmine init` writes or updates a separate **Debug current spec (jasmine)** entry:

```bash
npx jasmine --spec ./tests/example.spec.ts
```

---

## Configuration (`testify.json`)

```json
{
  "srcDirs": ["./src"],
  "testDirs": ["./tests"],
  "exclude": ["**/node_modules/**"],
  "outDir": "./dist/.vite-jasmine-build",
  "browser": "chrome",
  "headless": false,
  "port": 8888,
  "coverage": false,
  "suppressConsoleLogs": false,
  "preserveOutputs": false,
  "noCache": false,
  "tsconfig": "tsconfig.json",
  "jasmineConfig": {
    "env": {
      "random": true,
      "seed": 0,
      "stopSpecOnExpectationFailure": false,
      "timeout": 120000
    }
  },
  "viteBuildOptions": {
    "target": "es2022",
    "sourcemap": true,
    "minify": false,
    "preserveModules": false,
    "preserveModulesRoot": "."
  },
  "htmlOptions": {
    "title": "Jasmine Test Runner",
    "preludeModules": []
  }
}
```

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `srcDirs` | `string[]` | `["./src"]` | Source directories |
| `testDirs` | `string[]` | `["./tests"]` | Test directories (`*.spec.*`, `*.test.*`) |
| `exclude` | `string[]` | `["**/node_modules/**"]` | Exclude patterns for discovery |
| `outDir` | `string` | `"./dist/.vite-jasmine-build"` | Build output directory |
| `browser` | `string` | `"chrome"` | `chrome`, `chromium`, `firefox`, `webkit`, or `node` |
| `headless` | `boolean` | `false` | Headless browser mode |
| `port` | `number` | `8888` | Dev server port |
| `coverage` | `boolean` | `false` | Enable coverage |
| `suppressConsoleLogs` | `boolean` | `false` | Hide spec console output (Node) |
| `preserveOutputs` | `boolean` | `false` | Skip regenerating `index.html` and `test-runner.mjs` when outputs exist |
| `noCache` | `boolean` | `false` | Rebuild everything and run without caches |
| `ansi` | `boolean` | `false` | Use plain ASCII output (no colors, emoji, or cursor control) |
| `tsconfig` | `string` | `"tsconfig.json"` | TypeScript config path (default and `extends` path aliases are resolved) |
| `jasmineConfig` | `object` | see above | Jasmine env options: `random`, `seed`, `stopSpecOnExpectationFailure`, `timeout` |
| `viteBuildOptions` | `object` | see above | `target`, `sourcemap`, `minify`, `preserveModules`, `preserveModulesRoot` |
| `viteConfig` | `object` | — | Custom Vite config (aliases, plugins, build options) |
| `htmlOptions` | `object` | `{ "title": "Jasmine Test Runner", "preludeModules": [] }` | Browser runner title and modules imported before specs |
| `angularOptions` | `object` | — | `{ "enableJitCompiler": true }` preloads `@angular/compiler` for partially compiled Angular libraries |
| `project` | `string` | — | Project directory path; CLI `--project <name>` resolves package names via `tsconfig.json` references or workspace definitions |

`htmlOptions.preludeModules` imports setup modules before specs run in both browser and Node runners. `testify init` generates a working `testify.json`; CLI flags override matching config values.

---

## CLI Reference

| Flag | Description |
|------|-------------|
| `--headless` | Run in headless browser mode |
| `--headed` | Run in a visible browser window (overrides `headless` in `testify.json`) |
| `--browser <name>`, `-b <name>` | Select `chrome`, `chromium`, `firefox`, `webkit`, or `node` |
| `--watch`, `-w` | Run a headed browser with watch mode and HMR |
| `--coverage`, `-c` | Generate Istanbul coverage reports |
| `--file <name>`, `-f <name>` | Run specs matching a filename |
| `--suite <name>`, `-s <name>` | Run a matching suite and its descendants |
| `--seed <number>` | Set the randomization seed |
| `--random`, `--no-random` | Enable or disable spec-order randomization |
| `--bail` | Stop the run on the first expectation failure |
| `--timeout <ms>` | Per-spec timeout in milliseconds |
| `--silent`, `--quiet`, `-q` | Suppress console logs in Node.js mode |
| `--preserve` | Skip regenerating `index.html` and `test-runner.mjs` when outputs exist |
| `--no-cache` | Rebuild all files and run the complete suite without caches |
| `--exclusive` | Ask any previously running Testify instance to shut down |
| `--project <name>`, `-p <name>` | Run tests only for the specified package or directory |
| `--config <path>` | Load configuration from a specific file (default `testify.json`) |
| `--port <number>` | Use a specific test server port |
| `--ansi` | Use plain ASCII output (no colors, emoji, or cursor control) |
| `--version`, `-v` | Display the Testify version |
| `--help`, `-h` | Display CLI help |

**Exit codes:** `0` success (including skipped/disabled/incomplete specs with no failures), `1` test failures, `2` invalid CLI usage, `3` configuration error, `4` internal error, `130` interrupted with SIGINT, `143` terminated with SIGTERM. A missing completion message is treated as an infrastructure error (`4`).

### Save console output

Use standard shell redirection:

```bash
npx testify --browser node > testify-output.log 2>&1
npx testify --browser node 2>&1 | tee testify-output.log
```

PowerShell: `npx testify *> testify-output.log`. Set `NO_COLOR=1` or use `--ansi` to disable ANSI styling.

---

## CI/CD Example

```yaml
name: Tests
on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '22'
      - run: npm ci
      - run: npx playwright install --with-deps
      - run: npx testify --browser node
      - run: npx testify --headless --browser chromium --coverage
```

---

## Comparison

| Feature | testify | Jest | Vitest | Karma |
|---------|---------|------|--------|-------|
| Real browser testing | ✅ | ❌ | ❌ | ✅ |
| Node.js execution | ✅ | ✅ | ✅ | ❌ |
| HMR | ✅ | ✅ | ✅ | ❌ |
| TypeScript (zero config) | ✅ | ✅ | ✅ | ⚠️ Plugin |
| Code coverage | ✅ | ✅ | ✅ | ✅ |
| Jasmine framework | ✅ | ❌ | ❌ | ✅ |

---

## Troubleshooting

| Issue | Fix |
|-------|-----|
| Browser executable is unavailable | Testify installs the selected Playwright browser automatically; preinstall with `npx playwright install` |
| Port is already in use | Change `"port"` in `testify.json` or pass `--port` |
| No tests are discovered | Check `testDirs`, `.spec.*` / `.test.*` filenames, and `exclude` patterns |
| TypeScript imports fail | Verify `tsconfig.json` and the `tsconfig` path; path aliases are resolved from it |
| Watch mode does not start | Use headed browser mode (`--headed` if config sets `headless`) without `--headless`, `--coverage`, or `--browser node` |
| Coverage is not generated | Run with `--coverage` and without `--watch` |
| Node-only spec in browser mode | Run it with `--browser node`; browser runs exclude such specs and report why |
| Stale results or build output | Run with `--no-cache` |

---

## Development

```bash
npm install
npm run dev          # preview server at http://localhost:3000 (override with PORT)
npm test             # Node.js test suite
npm run typecheck    # TypeScript check
npm run build        # build the publishable package under dist/testify
npm run verify:release  # typecheck, build, smoke-test, and verify the package
```

The preview server runs the repository's test suite and serves the live watch and report pages (`/`, `/test-run`, `/runner`).

---

## License

MIT © 2026

<p align="center">
  <a href="https://www.npmjs.com/package/@epikodelabs/testify">Install from NPM</a> •
  <a href="https://github.com/epikodelabs/testify">View on GitHub</a>
</p>
