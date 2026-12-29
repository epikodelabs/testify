// ─── Emoji/symbol placeholders ────────────────────────────────────────────────
// Replace these with actual emoji or terminal symbols at render time if desired.
// They are intentionally kept as plain ASCII placeholders so the strings remain
// portable and easy to localise / override.
import { toConsoleSafe } from './ascii-sanitizer';
import { ExitCodeError } from './exit-codes';
import { TEST_SERVER_HOST } from './local-test-server';

// %checked%       → ✅  (success / done)
// %cross%         → x  (error / failure)
// %error%         → ERROR prompt (logger-resolved)
// %warn%          → WARN prompt (logger-resolved)
// %info%          → 💡  (informational)
// %globe%         → 🌐  (browser / network)
// %doc%           → 📄  (file / document)
// %puzzle%        → 🧩  (suite tree)
// %stop%          → 🛑  (abort / halt)
// %bulb%          → 📌  (tip / hint)
// %rocket%        → 🚀  (launch / start)
// %hourglass%     → ⏳  (waiting / retry)
// %circle_green%  → 🟢  (process ready)
// %plus%          → ➕  (added)
// %minus%         → ➖  (removed)
// %folder%        → 📁  (directory)
// %box%           → 📦  (build / package)
// %refresh%       → 🔄  (reload / restart)
// %broom%         → 🧹  (cleanup / stale)
// %lock%          → 🔒  (lock / terminate)
// %fire%          → 🔥  (HMR)
// %satellite%     → 📡  (server ready)
// %ok%            → 👌  (ready / hint)
// %eyes%          → 👀  (watch mode)
// %plug%          → 🔌  (connected)

// ─── browser-manager.ts ───────────────────────────────────────────────────────

export const BrowserMessages = {
  // Neutral wording on purpose: checkBrowser does not itself fall back. The
  // caller decides — headless runs fail with "unavailable", headed runs fall
  // back to Chrome in openBrowser (which logs that separately).
  unknownBrowser: (name: string) =>
    `%warn% Unknown browser "${name}"`,

  playwrightNotInstalled: (name: string) =>
    `%info% Playwright runtime not available. Browser "${name}" not available.`,

  playwrightInstallTip: () =>
    `%bulb% Tip: Reinstall dependencies, then install browsers explicitly:\n   npx playwright install`,

  browserExecutionFailed: (name: string, message: string) =>
    `%error% Browser execution failed for "${name}": ${message}`,

  browserCloseFailed: (error: unknown) =>
    `Failed to close browser: ${error instanceof Error ? error.message : String(error)}`,
  browserCloseCallbackFailed: (error: unknown) =>
    `Browser close callback failed: ${error instanceof Error ? error.message : String(error)}`,
  browserConsoleError: (text: string) =>
    `%error% ${text}`,

  browserConsoleWarn: (text: string) =>
    `%warn% ${text}`,

  pageError: (message: string) =>
    `%error% Page error: ${message}`,

  pageErrorDuringPassingRun: (message: string) =>
    `%warn% Page error during an otherwise passing run: ${message}`,

  requestFailed: (url: string, errorText: string | undefined) =>
    `%error% ${url}, ${errorText}`,

  unknownBrowserFallbackToChrome: (name: string) =>
    `%warn%  Unknown browser "${name}", using Chrome instead`,

  installingBrowserRevision: (name: string) =>
    `Installing missing ${name} revision (this can take a minute)...`,

  installedBrowserRevision: (name: string) =>
    `Installed missing ${name} revision`,

  failedToOpenBrowser: (message: string) =>
    `%error% Failed to open browser: ${message}`,

  failedToCloseBrowser: (error: unknown) =>
    `%error% Failed to close browser: ${error}`,
};

// ─── cli-handler.ts ───────────────────────────────────────────────────────────

export const CLIMessages = {
  invalidSeed: () =>
    `%error% Invalid --seed value (expected a number).`,

  failedToInitializeProject: (error: unknown) =>
    `%error% Failed to initialize testify config: ${error}`,

  browserArgMissing: () =>
    `%error% --browser requires a browser name (chrome|chromium|firefox|webkit|node).`,

  projectArgMissing: () =>
    `%error% --project requires a package name or path.`,

  portArgMissing: () =>
    `%error% --port requires a number between 1 and 65535.`,

  invalidPort: () =>
    `%error% Invalid --port value (expected an integer between 1 and 65535).`,

  configArgMissing: () =>
    `%error% --config requires a path to a config file.`,

  timeoutArgMissing: () =>
    `%error% --timeout requires a number of milliseconds.`,

  invalidTimeout: () =>
    `%error% Invalid --timeout value (expected a positive integer, in milliseconds).`,

  fileArgMissing: () =>
    `%error% --file / -f requires a spec filename.`,

  suiteArgMissing: () =>
    `%error% --suite / -s requires a suite name.`,

  unknownCommand: (command: string) =>
    `%error% Unknown command: ${command}`,

  duplicateInitCommand: () =>
    `%error% The init command may be passed only once.`,

  watchDisablesConfigCoverage: () =>
    `%warn% Watch mode does not support coverage; ignoring "coverage" from the config file.`,

  invalidArguments: (error: unknown) =>
    `%error% Invalid command line arguments: ${error instanceof Error ? error.message : String(error)}`,

  watchIncompatibleFlags: (flags: string[]) =>
    `%error% The --watch flag cannot be used with: ${flags.join(', ')}`,

  conflictingHeadlessFlags: () =>
    `%error% The --headless and --headed flags cannot be combined.`,

  headedNodeIncompatible: () =>
    `%error% The --headed flag cannot be used with --browser node.`,

  couldNotResolveProject: (name: string) =>
    `%error% Could not resolve project "${name}". It is not a directory and not a known package name.`,

  preserveOutputsEnabled: () =>
    `%info% Preserve outputs enabled (skip regenerating index.html and test-runner.mjs when present).`,

  failedToStartTestRunner: (error: unknown) => {
    // The backstop for unexpected internal failures: this is exactly where a
    // stack matters, so keep it for anything that is not a classified
    // ExitCodeError (those carry their own user-facing message).
    if (error instanceof ExitCodeError) {
      return `%error% Failed to start test runner: ${toConsoleSafe(error.message)}`;
    }
    const stack = error instanceof Error ? error.stack : undefined;
    return toConsoleSafe(`%error% Failed to start test runner: ${stack ?? String(error)}`);
  },

  // Help text — kept as a single block so the caller can println() each line
  helpLines: (): string[] => [
    'testify - simple test execution for real browsers and Node.js.',
    '',
    'Usage:',
    '  npx testify [options]',
    '  npx testify init               # prepare editor and debugging support',
    '',
    'Options:',
    '  --headless           Run tests in the default Playwright browser without UI',
    '  --headed             Run in a visible browser window (overrides testify.json)',
    '  --browser, -b <name> Target browser (chrome|chromium|firefox|webkit|node)',
    '  --watch, -w          Launch browser mode + HMR for rapid feedback (cannot be headless)',
    '  --coverage, -c       Generate Istanbul coverage reports after the run',
    '  --file, -f <file>    Run specs from the matching spec filename',
    '  --suite, -s <name>   Run the matching suite (descendants included)',
    '  --seed <number>      Seed used for randomization order',
    '  --random             Force randomized spec order (overrides testify.json)',
    '  --no-random          Force sequential spec order (overrides testify.json)',
    '  --bail               Stop on the first expectation failure',
    '  --timeout <ms>       Per-spec timeout, in milliseconds',
    '  --port <number>      Override the runner port',
    '  --silent, --quiet, -q  Suppress console logs when running in Node.js mode',
    '  --preserve           Skip regenerating index.html and test-runner.mjs when outputs exist',
    '  --no-cache           Rebuild all files and run the complete suite without caches',
    '  --ansi               Use plain ASCII output (no colors, emoji, or cursor control)',
    '  --project, -p <name> Run tests only for the specified package or directory',
    '  --config <path>      Use a config file other than ./testify.json',
    '  --exclusive          Close any previously running testify instance before starting',
    '  --version, -v        Print the installed testify version',
    '  --help, -h           Show this help message',
    '',
    'Smart defaults:',
    '  Testify handles the usual setup path without much ceremony.',
    '  Use --preserve when you want to inspect generated assets by hand.',
    '',
    'Tip:',
    '  npx testify --browser node              # fastest route for non-DOM specs',
    '  npx testify --watch                     # fast feedback with HMR',
    '  npx testify --headless                  # quiet browser run for CI',
    '  npx testify -f forms.spec.ts            # run one spec file',
    '  npx testify -s "Validation"            # run one suite',
    '  npx testify --bail --seed 42            # stop on first failure, reproducible order',
    '  npx testify --config ci.testify.json    # run with an alternate config file',
    '',
    'Playwright Browsers:',
    '  npx playwright install                         # install all supported browsers',
    '  npx playwright install chromium                # install only Chromium',
  ],
};

// ─── config-manager.ts ────────────────────────────────────────────────────────

export const ConfigMessages = {
  failedToParseConfig: (error: unknown) =>
    `%error% Failed to parse existing testify.json: ${error}`,

  failedToCreateConfig: (error: unknown) =>
    `%error% Failed to create default testify.json: ${error}`,

  createdDefaultConfig: (path: string) =>
    `%info% Created default test runner config at ${path}`,

  configAlreadyExists: (path: string) =>
    `%info% Config already exists at ${path}`,

  failedToWriteConfig: (error: unknown) =>
    `%error% Failed to write testify.json: ${error}`,

  generatedDefaultConfig: (path: string) =>
    `%info% Generated default Vite Jasmine config at ${path}`,
};

// ─── console-reporter.ts ─────────────────────────────────────────────────────

export const ReporterMessages = {
  testsIncomplete: () =>
    `[WARN] TESTS INCOMPLETE`,

};

// ─── coverage-report-generator.ts ────────────────────────────────────────────

export const CoverageMessages = {
  rawCoverageSaved: (path: string) =>
    `%doc% Raw coverage saved to ${path}`,

  failedToWriteCoverage: (error: unknown) =>
    `%error% Failed to write coverage file: ${error}`,

};

// ─── file-discovery-service.ts ───────────────────────────────────────────────

export const FileDiscoveryMessages = {
  browserCompatibilityExcluded: (
    specCount: number,
    srcCount: number,
    summary: string[],
  ) =>
    `%warn% Browser compatibility excluded ${specCount} spec file(s) and ${srcCount} source file(s) from this browser run${summary.length > 0 ? ` (${summary.join(', ')})` : ''}.`,
};

// ─── host-adapter.ts ─────────────────────────────────────────────────────────

export const HostAdapterMessages = {
  ipcEventError: (message: string) =>
    `%error% Error processing IPC event: ${message}`,

  childProcessReady: () =>
    `%circle_green% Child test process ready`,

  unknownMessageType: (type: string) =>
    `%warn% Unknown message type: ${type}`,
};

// ─── http-server-manager.ts ──────────────────────────────────────────────────

export const HttpServerMessages = {
  portAcquired: (port: number) =>
    `%checked% ${port} open`,

  staticFileReadFailed: (filePath: string, error: unknown) =>
    `%error% Failed to read ${filePath} while serving the test page: ${error}`,

  serverError: (error: unknown) =>
    `%error% ${error}`,
};

// ─── hmr-manager.ts ──────────────────────────────────────────────────────────

export const HmrMessages = {
  fileFilterUpdated: (filter: unknown) =>
    `%checked% File filter updated: ${filter}`,

  rebuildModeSet: (mode: string) =>
    `%checked% Rebuild mode set to: ${mode}`,

  sourceChangeStrategySet: (strategy: string) =>
    `%checked% Source change strategy set to: ${strategy}`,

  watchingFiles: (count: number, mode: string, strategy: string) =>
    `%checked% HMR watching ${count} files (mode: ${mode}, strategy: ${strategy})`,

  fileAdded: (type: string, output: string) =>
    `%plus% ${type} file added: ${output}`,

  fileRemoved: (type: string, output: string) =>
    `%minus% ${type} file removed: ${output}`,

  directoryAdded: (type: string, output: string) =>
    `%folder% ${type} directory added: ${output}`,

  directoryRemoved: (type: string, output: string) =>
    `%folder% ${type} directory removed: ${output}`,

  foundFilesInDirectory: (count: number, type: string) =>
    `%box% Found ${count} ${type} files in new directory`,

  errorInHandleFileAdd: (error: unknown) =>
    `%error% Error in handleFileAdd: ${error}`,

  errorInHandleFileRemove: (error: unknown) =>
    `%error% Error in handleFileRemove: ${error}`,

  errorInHandleDirectoryAdd: (error: unknown) =>
    `%error% Error in handleDirectoryAdd: ${error}`,

  errorInHandleDirectoryRemove: (error: unknown) =>
    `%error% Error in handleDirectoryRemove: ${error}`,

  skippingRebuildNonExistent: (filePath: string) =>
    `%warn%  Skipping rebuild for non-existent file: ${filePath}`,

  rebuildFailed: (error: unknown) =>
    `%error% Rebuild failed: ${toConsoleSafe(String(error))}`,

  skippingDeletedFileFromQueue: (file: string) =>
    `%warn%  Skipping deleted file from rebuild queue: ${file}`,

  skippingDeletedFileFromDirectChanges: (file: string) =>
    `%warn%  Skipping deleted file from direct changes: ${file}`,

  allQueuedFilesDeleted: () =>
    `%warn%  All queued files were deleted, skipping rebuild`,

  noValidFilesToRebuild: () =>
    `%warn%  No valid files to rebuild after filtering`,

  noAffectedTestFiles: () =>
    `%warn%  No specs affected by the changed files, skipping rebuild`,

  rebuildSummary: (changed: number, total: number, source: number, test: number) => {
    const fileCount = (count: number) => `${count} file${count === 1 ? '' : 's'}`;
    const categories = [`${source} source`, `${test} test`];
    const other = total - source - test;
    if (other > 0) categories.push(`${other} other`);
    return `%box% Changed: ${fileCount(changed)} → Rebuilding: ${fileCount(total)} (${categories.join(', ')})`;
  },

  watcherError: (error: unknown) =>
    `%error% File watcher error: ${error}`,

  retryingWithFilteredEntries: () =>
    `%refresh% Retrying build with filtered entry points...`,

  allEntryPointsDeleted: () =>
    `%warn%  All entry points were deleted, skipping build`,

  viteBuildCompleted: (ms: number) =>
    `%box% Vite rebuild completed in ${ms}ms`,

  rebuildComplete: (type: string, count: number, ms: number) =>
    `%checked% Rebuild complete (${type}): ${count} files in ${ms}ms`,

  watcherStopped: () =>
    `%checked% HMR watcher stopped`,
};

// ─── html-generator.ts ───────────────────────────────────────────────────────

export const HtmlMessages = {
  noJsFilesForHtml: () =>
    `%warn%  No JS files found for HTML generation.`,

  generatedTestPage: (relativePath: string) =>
    `%doc% Generated test page: ${relativePath}`,

  generatedHmrTestPage: (relativePath: string) =>
    `%doc% Generated HMR-enabled test page: ${relativePath}`,

};

// ─── node-test-runner.ts ─────────────────────────────────────────────────────
// Note: these keys are used inside the generated JS runner template via
// logger.log('key', ...args) calls embedded as string literals.

export const NodeRunnerMessages = {
  noJsFilesForRunner: () =>
    `%warn%  No JS files found to generate test runner.`,

  generatedInProcessRunner: (path: string) =>
    `%doc% Generated Node test runner: ${path}`,

  startingTestRunner: () =>
    `%rocket% starting Node test runner...`,

  testExecutionError: (message: string) =>
    `%error% Test execution error: ${message}`,

  testProcessAlreadyRunning: () =>
    `%error% Test process is already running`,

  caughtSignal: (signal: string) =>
    `%stop% Caught signal: ${signal}`,

};

// ─── process-lock.ts ─────────────────────────────────────────────────────────

export const ProcessLockMessages = {
  couldNotTerminate: (pid: number) =>
    `%error% Could not terminate previous testify instance (PID ${pid}).`,

};

// ─── ts-jasmine-cli.ts ────────────────────────────────────────────────────────

export const JasmineCLIMessages = {
  unknownCommand: (command: string) =>
    `%error% Unknown command: ${command}`,

  missingSpecArg: () =>
    `%error% Missing required --spec <path>`,

  specFileNotFound: (spec: string) =>
    `%error% Spec file not found: ${spec}`,

  invalidSeedValue: (value: string) =>
    `%error% Invalid --seed value: ${value}`,

  createdVsCodeLaunchConfig: () =>
    `%info% Created VS Code launch config`,

  addedVsCodeConfiguration: (name: string) =>
    `Added configuration: ${name}`,

  failedToParseVsCodeConfig: (path: string) =>
    `%error% Failed to parse existing VS Code launch config: ${path}`,

  addConfigManually: () =>
    `%info% Add this configuration manually:`,

  updatedVsCodeLaunchConfig: () =>
    `%info% Updated VS Code launch config`,

  failedToRunJasmine: (stack: string) =>
    `%error% Failed to run jasmine: ${stack}`,
};

// ─── vite-config-builder.ts ──────────────────────────────────────────────────

export const ViteConfigMessages = {
  tsconfigParseFailed: (error: unknown) =>
    `%error% tsconfig parse failed: ${error}`,
};

// ─── vite-jasmine-runner.ts ──────────────────────────────────────────────────

export const RunnerMessages = {
  startingHeadless: () =>
    `%rocket% Starting Jasmine Test Runner (Headless)...`,

  startingServer: () =>
    `%rocket% Starting Jasmine Test Server...`,

  noTestFilesFound: (locations: string) =>
    `%warn% No matching spec files found in ${locations}. Nothing to run.`,

  selectorMatchedNoTests: (selector: string) =>
    `%error% Selector ${selector} matched no tests. Check the suite/spec name; an unmatched selector is a usage error (exit 2), not a green run.`,

  preprocessFailed: (error: unknown) =>
    `%error% Preprocessing failed: ${toConsoleSafe(String(error))}`,

  invalidNodeHeadedMode: () =>
    `%error% Invalid configuration: Node.js runner cannot run in headed mode.`,

  watchOnlyHeaded: () =>
    `%error% --watch mode is only supported in headed browser environments.`,

  startingHmrWatcher: () =>
    `%fire% Starting HMR file watcher...`,

  webSocketReady: () =>
    `%satellite% WebSocket server ready`,

  pressCtrlCToStop: () =>
    `%ok% press Ctrl+C to stop the server`,

  browserWindowClosed: () =>
    `%refresh% Browser window closed`,

  sessionExitRequested: () =>
    `%stop% Testify Playground requested session exit`,

  sessionExitCleanupFailed: (error: unknown) =>
    `%error% Session exit requested, but cleanup after it failed: ${error}`,

  browserTestExecutionFailed: (error: unknown) =>
    `%error% Browser test execution failed: ${toConsoleSafe(String(error))}`,

  coverageGenerationFailed: (error: unknown) =>
    `%error% Tests finished, but coverage generation failed: ${error}`,

  browserWindowClosedPrematurely: () =>
    `%refresh% Browser window closed prematurely`,

  finishHeadedRunFailed: (error: unknown) =>
    `%error% Failed to finish headed browser run: ${error}`,

  preservingExistingHtml: () =>
    `%info% Preserving existing index.html (no regeneration).`,

  preservingExistingRunner: () =>
    `%info% Preserving existing test-runner.mjs (no regeneration).`,

  buildingFiles: (count: number) =>
    `%box% building ${count} ${count === 1 ? 'file' : 'files'}...`,

  builtFiles: (count: number) =>
    `%checked% built ${count} ${count === 1 ? 'file' : 'files'}`,

  reusingCachedBuild: (count: number) =>
    `%box% ${count} unchanged ${count === 1 ? 'file' : 'files'} (cached)`,

  reusingCachedOutput: () =>
    `%folder% reusing cached files...`,

  cleaningOutputDirectory: () =>
    `%broom% clearing old output...`,

  discoveringTestFiles: (specCount: number, sourceCount: number) =>
    `%search% ${specCount} ${specCount === 1 ? 'spec' : 'specs'}, ${sourceCount} ${sourceCount === 1 ? 'source' : 'sources'}`,

  preparingBuildConfiguration: () =>
    `%gear% loading config...`,

  instrumentingModules: (count: number) =>
    `%tool% instrumenting ${count} ${count === 1 ? 'module' : 'modules'}...`,

  instrumentedModules: (count: number) =>
    `%checked% instrumented ${count} ${count === 1 ? 'module' : 'modules'}`,

  generatedTestPage: () =>
    `%page% index.html generated`,

  generatedHmrTestPage: () =>
    `%doc% HMR index.html generated`,

  testServerRunning: (port: number) =>
    `%rocket% http://${TEST_SERVER_HOST}:${port}`,

  startingBrowserTestSession: () =>
    `%rocket% launching browser...`,

  testsCompletedTimeout: (message: string) =>
    `%error% ${message}`,
};

// ─── websocket-manager.ts ────────────────────────────────────────────────────

export const WebSocketMessages = {
  failedToParseMessage: (error: unknown) =>
    `%error% Failed to parse WebSocket message: ${error}`,

  hmrScanFailed: (error: unknown) =>
    `%error% Could not scan output directory for the HMR spec list: ${error}`,

  coverageParseFailed: (error: unknown) =>
    `%error% Test run passed, but its coverage payload could not be parsed: ${error}`,

  websocketError: (error: unknown) =>
    `%error% WebSocket error: ${error}`,

  hmrClientReady: () =>
    `%fire% Client HMR runtime ready`,

  hmrClientError: (message: string) =>
    `%error% HMR error on client: ${message}`,

  unknownMessageType: (type: string) =>
    `%warn%  Unknown WebSocket message type: ${type}`,

  errorHandlingMessage: (error: unknown) =>
    `%error% Error handling WebSocket message: ${error}`,

  hmrEnabled: () =>
    `%fire% HMR enabled on WebSocket server`,

  errorClosingClient: (error: unknown) =>
    `%error% Error closing WebSocket client: ${error}`,
};
