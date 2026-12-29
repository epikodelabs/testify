# Testify

**Run Jasmine tests in Node.js or real browsers, with one consistent TypeScript testing workflow.**

Testify is a test execution engine built around Jasmine. It runs the same TypeScript test suites in Node.js, Chrome, Firefox, or WebKit, so you can choose the environment that best fits each test without changing how you write it.

Testify takes care of test discovery, execution planning, runtime control, watch mode, hot module replacement (HMR), coverage, and interactive browser debugging. Jasmine remains the test language, with the familiar `describe`, `it`, and `expect` APIs.

[Build Status](https://github.com/epikodelabs/testify/actions/workflows/build.yml) · [NPM Version](https://www.npmjs.com/package/@epikodelabs/testify) · [NPM Downloads](https://www.npmjs.com/package/@epikodelabs/testify)

## Why Testify?

Not every test needs a browser, but some tests need a real one. Testify lets you use both environments within a single workflow, without adopting a new testing syntax.

- **Choose the right runtime.** Run Jasmine specs in Chrome, Firefox, WebKit, or Node.js.
- **Keep fast tests fast.** Use Node.js for tests that don't depend on browser APIs.
- **Test actual browser behavior.** Use real browsers when the DOM or browser-specific behavior matters.
- **Work directly with TypeScript.** Use TypeScript and source maps without a separate test compilation workflow.
- **Stay in the flow.** Use watch mode and HMR while developing.
- **Understand coverage.** Generate HTML, LCOV, and text coverage reports.
- **Run only what matters.** Select tests by file or suite from the CLI.
- **Debug with familiar tools.** Debug individual specs in Node.js or explore tests interactively in the browser Playground.

## Installation

Add Testify as a development dependency:

```bash
npm install --save-dev @epikodelabs/testify
```

For browser testing, install the Playwright browser binaries:

```bash
npx playwright install
```

Testify doesn't run a postinstall script that modifies your project. Browser binaries are installed only when you explicitly request them.

## Quick Start

Run your test suite:

```bash
npx testify
```

Write tests using standard Jasmine syntax. No Testify-specific test API is required:

```typescript
// tests/calculator.spec.ts
import { Calculator } from '@contoso/calculator';

describe('Calculator', () => {
  it('should add', () => {
    expect(new Calculator().add(2, 3)).toBe(5);
  });
});
```

Choose how to run your tests:

```bash
# Headed browser
npx testify

# Headless browser
npx testify --headless

# Node.js
npx testify --browser node

# Browser coverage
npx testify --coverage

# Development watch mode
npx testify --watch
```

## Execution Modes

| Mode | Command | Best for |
|------|---------|----------|
| Headed browser | `npx testify` | Local development and browser debugging |
| Headless browser | `npx testify --headless` | Automated browser tests and CI |
| Headless Firefox | `npx testify --headless --browser firefox` | Firefox-specific testing |
| Headless WebKit | `npx testify --headless --browser webkit` | WebKit-specific testing |
| Node.js | `npx testify --browser node` | Fast tests without browser APIs |
| Watch | `npx testify --watch` | Interactive development with HMR |

### Mode restrictions

Watch mode requires a headed browser. You cannot combine `--watch` with `--headless`, `--coverage`, or `--browser node`.

Coverage and watch mode are mutually exclusive. For less console output in Node.js mode, use `--silent` or `--quiet`.

## Selecting Tests

You don't have to run the entire suite every time. Testify can narrow execution to a spec file, a suite, or both.

### Select a file

Use `--file` or its shorthand, `-f`:

```bash
npx testify --file forms.spec.ts
npx testify -f forms.spec.ts
```

Simple filenames don't need quotes:

```bash
npx testify --file "forms.spec.ts"
npx testify --file forms.spec.ts
```

Use standard shell quoting for filenames with spaces or shell-sensitive characters:

```bash
npx testify --file "forms (legacy).spec.ts"
```

You can specify source filenames such as `forms.spec.ts`. Testify resolves them to the corresponding built test artifacts internally.

When filenames repeat, provide a path relative to the working directory or an absolute path to target one file:

```bash
npx testify --file src/admin/login.spec.ts
```

A basename such as `login.spec.ts` selects all matching files. An explicit relative or absolute path selects only the specified file.

File resolution takes place before environment preparation or process-lock acquisition. If multiple files match, Testify lists their paths rather than prompting for a choice. This works the same way in interactive terminals and CI. An unmatched explicit selector exits with usage code `2`.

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

### Select a suite within a file

Combine file and suite selectors to narrow the test set further:

```bash
npx testify --file forms.spec.ts --suite Validation
npx testify -f "forms (legacy).spec.ts" -s "Form Validation"
```

A test must match both selectors to be included.

## Playground

In headed watch mode, Testify exposes a live `session` object in browser DevTools. The Playground lets you discover tests, build execution plans, run selected tests, and inspect results without leaving the browser.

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

Create a new plan from the failed results:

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

## Code Coverage

Enable coverage when running browser tests:

```bash
npx testify --coverage
```

Testify produces:

- `coverage/index.html`: an HTML report
- `coverage/lcov.info`: an LCOV report
- A text summary in the console

Coverage cannot be combined with watch mode.

## Single-Spec Debugging

Testify can configure VS Code to debug the current spec using its Node.js runner. Initialize editor support once:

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

This is useful when you need to step through one spec without executing the full suite.

For comparison, `npx jasmine init` creates a separate `Debug current spec (jasmine)` entry for the standalone Jasmine CLI, which remains available for single-spec runs using `--spec`.

## CLI Reference

| Flag | Description |
|------|-------------|
| `--headless` | Run in headless browser mode |
| `--browser <name>` | Select `chrome`, `firefox`, `webkit`, or `node` |
| `--watch` | Run a headed browser with watch mode and HMR |
| `--coverage` | Generate coverage reports |
| `--file <name>`, `-f <name>` | Run specs matching a filename |
| `--suite <name>`, `-s <name>` | Run a matching suite and its descendants |
| `--seed <value>` | Set the randomization seed |
| `--silent`, `--quiet` | Suppress console logs in Node.js mode |
| `--preserve` | Keep generated outputs instead of regenerating them |
| `--no-cache` | Rebuild all files and run the complete suite without caches |
| `--help` | Display CLI help |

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

### Redirecting output to a file

Use your shell's standard redirection syntax to capture console output:

```bash
# Save stdout and stderr (Bash, zsh, sh)
npx testify > testify-output.log 2>&1

# Append to an existing file
npx testify --browser node >> testify-output.log 2>&1

# Display and save output at the same time
npx testify --browser node 2>&1 | tee testify-output.log
```

In PowerShell:

```powershell
npx testify *> testify-output.log
```

Set `NO_COLOR=1` to disable ANSI styling in the output.

Testify also saves detailed diagnostics that don't appear in the console, including discovered files, per-spec results, suppressed console output, warnings, and skipped-spec details. These are written to the run's timestamped `.testify-result-cache-*.json` file in `outDir`.

## CI Example

A CI workflow can run fast Node.js tests first, followed by the browser suite with coverage:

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

## Troubleshooting

| Problem | What to try |
|---------|-------------|
| Browser executable is unavailable | Run `npx playwright install` |
| Configured port is already in use | Select another port with `--port` |
| No tests are discovered | Check test directories, `.spec.ts` / `.test.ts` filenames, and exclude patterns |
| TypeScript imports fail | Verify that the active TypeScript project resolves the imports |
| Watch mode does not start | Use headed browser mode without `--headless`, `--coverage`, or `--browser node` |
| Coverage is not generated | Run with `--coverage` and without `--watch` |

## License

MIT © 2026

[Install from NPM](https://www.npmjs.com/package/@epikodelabs/testify) · [View on GitHub](https://github.com/epikodelabs/testify)
