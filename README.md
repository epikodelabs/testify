<h1 align="center">
  <img src="assets/favicon.ico" alt="Testify logo" width="48" height="48" valign="middle"> Testify
</h1>

**Write tests. Get feedback. Ship with confidence.**

Testify brings Jasmine and TypeScript together in a flexible testing workflow that runs in Node.js and real browsers.

Keep writing the tests you already know. Run them where they make the most sense. Get fast feedback during development, verify real browser behavior when it matters, and debug failures without fighting your testing infrastructure.

Testify handles the execution workflow so you can focus on what matters most: building software that works.

<p align="center">
  <a href="https://github.com/epikodelabs/testify/actions/workflows/build.yml"><img src="https://github.com/epikodelabs/testify/actions/workflows/build.yml/badge.svg?branch=main" alt="Build Status"></a>
  <a href="https://www.npmjs.com/package/@epikodelabs/testify"><img src="https://img.shields.io/npm/v/@epikodelabs/testify.svg?style=flat-square" alt="NPM Version"></a>
  <a href="https://www.npmjs.com/package/@epikodelabs/testify"><img src="https://img.shields.io/npm/dt/@epikodelabs/testify.svg?style=flat-square" alt="NPM Downloads"></a>
</p>

## Why Testify?

Great testing is about more than finding bugs. It's about making changes with confidence, understanding your code, and keeping development moving.

Testify gives you the flexibility to choose the right environment without splitting your tests across different tools or learning a new testing API.

- **Fast feedback.** Run tests in Node.js when you don't need browser APIs, keeping your development loop quick.
- **Real browser confidence.** Test actual browser behavior in Chrome, Firefox, or WebKit when it matters.
- **One familiar API.** Use standard Jasmine `describe`, `it`, and `expect` across environments.
- **TypeScript without ceremony.** Work directly with TypeScript and source maps instead of maintaining a separate test compilation workflow.
- **Stay in the flow.** Watch mode and hot module replacement (HMR) help you get feedback as your code changes.
- **Know your coverage.** Generate HTML, LCOV, and text reports to understand what your tests exercise.
- **Focus on what matters.** Run individual specs or suites instead of waiting for your entire test collection.
- **Debug with confidence.** Step through individual specs in Node.js or explore and execute tests interactively in the browser Playground.

You don't have to choose between fast tests and real browser tests. You can have both.

## Get Started

### Installation

Install Testify as a development dependency:

```bash
npm install --save-dev @epikodelabs/testify
```

For browser testing, install the Playwright browser binaries:

```bash
npx playwright install
```

Testify doesn't run a postinstall script that modifies your project. Browser binaries are installed only when you explicitly request them.

### Your first test

Run your test suite:

```bash
npx testify
```

Write tests using standard Jasmine syntax. There's no Testify-specific test API to learn:

```typescript
// tests/calculator.spec.ts
import { Calculator } from '@contoso/calculator';

describe('Calculator', () => {
  it('should add', () => {
    expect(new Calculator().add(2, 3)).toBe(5);
  });
});
```

That's it. Your Jasmine tests are ready to run.

### Choose your environment

```bash
# Run in a headed browser
npx testify

# Force a headed browser even when testify.json sets headless
npx testify --headed

# Run in a headless browser
npx testify --headless

# Run in Node.js
npx testify --browser node

# Generate browser coverage
npx testify --coverage

# Start development watch mode
npx testify --watch
```

Start with the environment you need. Switch whenever your testing needs change.

## Choose Your Runtime

Different tests have different needs. Testify lets you choose the environment that makes the most sense for each run.

| Mode | Command | Best for |
|------|---------|----------|
| Headed browser | `npx testify` or `npx testify --headed` | Local development and browser debugging |
| Headless browser | `npx testify --headless` | Automated browser tests and CI |
| Headless Firefox | `npx testify --headless --browser firefox` | Firefox-specific behavior |
| Headless WebKit | `npx testify --headless --browser webkit` | WebKit-specific behavior |
| Node.js | `npx testify --browser node` | Fast tests without browser APIs |
| Watch | `npx testify --watch` | Interactive development with HMR |

### Mode restrictions

Watch mode requires a headed browser. It cannot be combined with `--headless`, `--coverage`, or `--browser node`.

`--headless` and `--headed` are opposites and cannot be combined. `--headed` overrides `headless: true` in `testify.json` and cannot be used with `--browser node`.

Coverage and watch mode are mutually exclusive.

In Node.js mode, use `--silent` or `--quiet` to reduce console output.

## Run the Tests You Need

You don't always need the entire suite to answer a question.

Testify lets you select tests by file, suite, or both. Narrow your run, get feedback sooner, and return to the work you're doing.

### Select a file

Use `--file` or its shorthand, `-f`:

```bash
npx testify --file forms.spec.ts
npx testify -f forms.spec.ts
```

Simple filenames don't need quotes:

```bash
npx testify --file forms.spec.ts
```

For filenames containing spaces or shell-sensitive characters, use standard shell quoting:

```bash
npx testify --file "forms (legacy).spec.ts"
```

You can specify source filenames such as `forms.spec.ts`. Testify resolves them to the corresponding built test artifacts internally.

If filenames repeat, provide a relative path or an absolute path to select a specific file:

```bash
npx testify --file src/admin/login.spec.ts
```

A basename such as `login.spec.ts` selects all matching files. An explicit relative or absolute path selects only the specified file.

File resolution happens before environment preparation or process-lock acquisition. If multiple files match, Testify lists their paths instead of prompting for a choice. This works the same way in interactive terminals and CI.

An unmatched explicit selector exits with usage code `2`.

### Select a suite

Use `--suite` or `-s`:

```bash
npx testify --suite Validation
npx testify -s Validation
```

Quote suite names containing spaces or shell-sensitive characters:

```bash
npx testify --suite "Form Validation"
npx testify -s "Validation (async)"
```

Selecting a suite also includes its descendant suites.

### Combine selectors

Select a suite within a specific file:

```bash
npx testify --file forms.spec.ts --suite Validation
npx testify -f "forms (legacy).spec.ts" -s "Form Validation"
```

A test must match both selectors to be included.

## Browser Playground

Testing doesn't have to be a black box.

In headed watch mode, Testify exposes a live `session` object in browser DevTools. The Playground lets you discover tests, build execution plans, run selected tests, and inspect results without leaving the browser. The watch browser window shows a live status page with these commands while you work.

Explore the current test catalog:

```js
session.tests()
session.suites()
session.files()
```

Build a plan that selects matching tests:

```js
const plan = session
  .plan()
  .filter(test => /validation/i.test(test.fullName));
```

Execute the plan:

```js
const result = await session.execute(plan);
```

Create a new plan from failed results:

```js
const failed = plan.where(result, 'failed');
```

Repeat the previous run or retry its failures:

```js
await session.rerun()
await session.retry()
```

Explore the interactive API or close the session:

```js
session.help()
await session.exit()
```

The Playground gives you a closer look at your tests and lets you take control of what runs next.

## Understand Your Coverage

Coverage helps you see which parts of your code are exercised by your tests.

Run browser tests with coverage enabled:

```bash
npx testify --coverage
```

Testify produces:

- `coverage/index.html` — an interactive HTML report
- `coverage/lcov.info` — an LCOV report for compatible tools
- A text summary in the console

Coverage cannot be combined with watch mode.

## Debug a Single Spec

Sometimes you don't need a full test run. You just need to understand one failure.

Testify can configure VS Code to debug the current spec using its Node.js runner.

Initialize editor support once:

```bash
npx testify init
```

The generated launch configuration runs the current file through the Testify CLI:

```bash
node --enable-source-maps \
  ./node_modules/@epikodelabs/testify/bin/testify \
  --browser node \
  --file ./tests/example.spec.ts
```

Testify automatically uses `tsx` and the nearest TypeScript project configuration. It also resolves extensionless relative imports and directory indexes consistently with its browser runner.

Set your breakpoints, step through the test, and investigate the failure without executing the entire suite.

For comparison, `npx jasmine init` creates a separate `Debug current spec (jasmine)` entry for the standalone Jasmine CLI, which remains available for single-spec runs using `--spec`.

## Continuous Integration

A useful CI workflow can start with fast Node.js tests and then verify browser behavior with coverage.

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
      - run: npx testify --headless --browser chrome --coverage
```

Use the runtime that fits each stage of your workflow. Fast feedback first, browser verification when you need it.

## CLI Reference

| Flag | Description |
|------|-------------|
| `--headless` | Run in headless browser mode |
| `--headed` | Run in a visible browser window (overrides `headless` in `testify.json`) |
| `--browser <name>` | Select `chrome`, `chromium`, `firefox`, `webkit`, or `node` |
| `--watch`, `-w` | Run a headed browser with watch mode and HMR |
| `--coverage`, `-c` | Generate coverage reports |
| `--file <name>`, `-f <name>` | Run specs matching a filename |
| `--suite <name>`, `-s <name>` | Run a matching suite and its descendants |
| `--seed <value>` | Set the randomization seed |
| `--random`, `--no-random` | Enable or disable spec-order randomization |
| `--bail` | Stop the run on the first spec failure |
| `--timeout <ms>` | Per-spec timeout in milliseconds |
| `--silent`, `--quiet`, `-q` | Suppress console logs in Node.js mode |
| `--preserve` | Keep generated outputs instead of regenerating them |
| `--no-cache` | Rebuild all files and run the complete suite without caches |
| `--exclusive` | Acquire the run lock and ask any other active run to shut down |
| `--project <name>`, `-p <name>` | Run against a named project configuration |
| `--config <path>` | Load configuration from a specific file (default `testify.json`) |
| `--port <number>` | Use a specific test server port |
| `--ansi` | Use plain ASCII output (no colors, emoji, or cursor control) |
| `--help`, `-h` | Display CLI help |
| `--version`, `-v` | Display the Testify version |

### Exit codes

| Code | Meaning |
|------|---------|
| `0` | Success, including runs with skipped tests and no failures |
| `1` | Test failures |
| `2` | Invalid CLI usage |
| `3` | Configuration error |
| `4` | Internal error |
| `130` | Interrupted with SIGINT |
| `143` | Terminated with SIGTERM |

Skipped tests do not cause a run to fail. Coverage diagnostics do not change the test result. A missing completion message is treated as an infrastructure error (`4`).

### Save console output

Use your shell's standard redirection syntax to capture console output.

Bash, zsh, or sh:

```bash
# Save stdout and stderr
npx testify > testify-output.log 2>&1

# Append to an existing file
npx testify --browser node >> testify-output.log 2>&1

# Display and save output at the same time
npx testify --browser node 2>&1 | tee testify-output.log
```

PowerShell:

```powershell
npx testify *> testify-output.log
```

Set `NO_COLOR=1` to disable ANSI styling in the output.

Testify stores structured run results in a `.testify-result-cache-*.json` file in `outDir`; the latest file is reused across runs, so its timestamp names when it was created. The test summary links to it when one is available. No cache file is written for `--coverage`, `--watch`, or `--bail` runs, for runs with global errors, or with `--no-cache`.

## Troubleshooting

Most issues come down to runtime setup or test discovery. Here's where to start.

| Problem | What to try |
|---------|-------------|
| Browser executable is unavailable | Run `npx playwright install` |
| Configured port is already in use | Select another port with `--port` |
| No tests are discovered | Check test directories, `.spec.ts` / `.test.ts` filenames, and exclude patterns |
| TypeScript imports fail | Verify that the active TypeScript project resolves the imports |
| Watch mode does not start | Use headed browser mode (`--headed` if config sets `headless`) without `--headless`, `--coverage`, or `--browser node` |
| Coverage is not generated | Run with `--coverage` and without `--watch` |

## Keep Testing. Keep Building.

Testify is here to make testing a natural part of development: familiar APIs, flexible runtimes, and tools that help you get from a change to confidence.

**Your code deserves good tests. Your workflow deserves to feel good, too.**

MIT © 2026

[Install from NPM](https://www.npmjs.com/package/@epikodelabs/testify) · [View on GitHub](https://github.com/epikodelabs/testify)
