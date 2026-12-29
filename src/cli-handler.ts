import * as fs from 'node:fs';
import * as path from 'node:path';
import { Command, CommanderError } from 'commander';
import { ConfigManager } from "./config-manager";
import { logger } from './logger';
import { PackageResolver } from "./package-resolver";
import { ProcessLock } from "./process-lock";
import { ViteJasmineConfig } from "./vite-jasmine-config";
import { ViteJasmineRunner } from "./vite-jasmine-runner";
import { EXIT_CODES, ExitCodeError, getExitCode, getSignalExitCode } from "./exit-codes";
import { CLIMessages } from "./log-messages";
import { setAnsiMode } from "./symbols";
import { ProjectSetup } from "./project-setup";
import { printTestifyConsoleBanner } from './console-banner';

export function createViteJasmineRunner(config: ViteJasmineConfig): ViteJasmineRunner {
  return new ViteJasmineRunner(config);
}

// Keep runtime construction replaceable for tests. ESM namespace exports are
// read-only, so Jasmine cannot safely spy on `createViteJasmineRunner` itself.
export const cliDependencies = {
  createViteJasmineRunner,
};

// ─── argv parsing ───────────────────────────────────────────────────────────
// Commander defines the public command contract in one place. Validation that
// depends on multiple flags remains below, close to the runner configuration.

interface ParsedCli {
  helpRequested: boolean;
  versionRequested: boolean;
  initOnly: boolean;
  watch: boolean;
  headless: boolean;
  headed: boolean;
  coverage: boolean;
  exclusive: boolean;
  ansiFlag: boolean;
  silentLogs: boolean;
  preserveOutputsFlag: boolean;
  noCache: boolean;
  hasBrowserArg: boolean;
  hasProjectArg: boolean;
  browserName: string;
  seedValue?: number;
  projectValue?: string;
  portValue?: number;
  configFileName: string;
  bail: boolean;
  randomValue?: boolean;
  timeoutValue?: number;
  fileValue?: string;
  suiteValue?: string;
}

interface CLIRunOptions {
  printBanner?: boolean;
  ownsTerminal?: boolean;
}

export function listenForTerminalInterrupt(input: NodeJS.ReadStream, interrupt: () => void): () => void {
  if (!input.isTTY || input.isRaw || input.readableFlowing ||
      input.listenerCount('data') || input.listenerCount('readable')) return () => {};

  input.setRawMode(true);
  const onInput = (chunk: Buffer | string) => {
    const hasInterrupt = typeof chunk === 'string' ? chunk.includes('\x03') : chunk.includes(3);
    if (hasInterrupt) interrupt();
  };
  input.on('data', onInput);
  input.resume();
  return () => {
    input.removeListener('data', onInput);
    input.pause();
    input.setRawMode(false);
  };
}

/**
 * Reads a flag that requires a string value (e.g. `--browser chrome`).
 * Returns `undefined` when the flag was not passed at all, and throws an
 * ExitCodeError (with the supplied message) when the flag was passed but no
 * usable value followed it -- either because it was the last token, or
 * because the next token was itself another flag.
 */
function requireStringValue(value: string | boolean | undefined, missingMessage: () => string): string | undefined {
  if (value === undefined) return undefined;
  const normalized = typeof value === 'string' ? value.trim() : '';
  if (normalized.length === 0 || normalized.startsWith('-')) {
    logger.error(missingMessage());
    throw new ExitCodeError(EXIT_CODES.INVALID_USAGE, missingMessage());
  }
  return normalized;
}

export class CLIHandler {
  private static runner: ViteJasmineRunner | null = null;

  static async cleanup(): Promise<void> {
    if (this.runner) {
      await this.runner.cleanup();
      this.runner = null;
    }
  }

  private static parseCliArgs(argv: string[]): ParsedCli {
    const program = new Command()
      .name('testify')
      .helpOption(false)
      .allowUnknownOption(false)
      .allowExcessArguments(true)
      .option('-h, --help')
      .option('-v, --version')
      .option('-w, --watch')
      .option('--headless')
      .option('--headed')
      .option('-c, --coverage')
      .option('--exclusive')
      .option('-b, --browser <name>')
      .option('--ansi')
      .option('--seed <number>')
      .option('-p, --project <name>')
      .option('--port <number>')
      .option('--silent')
      .option('-q, --quiet')
      .option('--preserve')
      .option('--no-cache')
      .option('--config <path>')
      .option('--bail')
      .option('--random')
      .option('--no-random')
      .option('--timeout <ms>')
      .option('-f, --file <file>')
      .option('-s, --suite <name>')
      .exitOverride()
      .configureOutput({
        // CLIHandler owns diagnostics so its error format stays consistent.
        writeOut: () => undefined,
        writeErr: () => undefined,
      });

    try {
      program.parse(argv, { from: 'user' });
    } catch (error) {
      const detail = error instanceof CommanderError ? error.message : String(error);
      logger.error(CLIMessages.invalidArguments(detail));
      throw new ExitCodeError(EXIT_CODES.INVALID_USAGE, 'Invalid command line arguments');
    }

    const v = program.opts<Record<string, string | boolean | undefined>>();
    const positionals = program.args as string[];

    const hasBrowserArg = v.browser !== undefined;
    const browserRaw = requireStringValue(v.browser, CLIMessages.browserArgMissing);
    // Normalize once: every downstream node-mode check compares raw strings,
    // so `--browser NODE` must not reach the headed browser dispatch path.
    const browserName = (browserRaw ?? 'chrome').toLowerCase();

    const hasProjectArg = v.project !== undefined;
    const projectValue = requireStringValue(v.project, CLIMessages.projectArgMissing);

    const configFileName = requireStringValue(v.config, CLIMessages.configArgMissing) ?? 'testify.json';
    const fileValue = requireStringValue(v.file, CLIMessages.fileArgMissing);
    const suiteValue = requireStringValue(v.suite, CLIMessages.suiteArgMissing);

    const unknownPositionals = positionals.filter((value) => value !== 'init');
    if (unknownPositionals.length > 0) {
      logger.error(CLIMessages.unknownCommand(unknownPositionals[0]));
      throw new ExitCodeError(EXIT_CODES.INVALID_USAGE, 'Unknown command');
    }
    if (positionals.length > 1) {
      // `testify init init`: init is known, so blaming it as an unknown
      // command was a misleading diagnostic.
      logger.error(CLIMessages.duplicateInitCommand());
      throw new ExitCodeError(EXIT_CODES.INVALID_USAGE, 'Duplicate init command');
    }

    const seedRaw = requireStringValue(v.seed, CLIMessages.invalidSeed);
    let seedValue: number | undefined;
    if (seedRaw !== undefined) {
      const parsed = Number(seedRaw);
      if (!Number.isFinite(parsed)) {
        logger.error(CLIMessages.invalidSeed());
        throw new ExitCodeError(EXIT_CODES.INVALID_USAGE, 'Invalid seed value');
      }
      seedValue = parsed;
    }

    const portRaw = requireStringValue(v.port, CLIMessages.portArgMissing);
    let portValue: number | undefined;
    if (portRaw !== undefined) {
      const parsed = Number(portRaw);
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 65535 || !Number.isInteger(parsed)) {
        logger.error(CLIMessages.invalidPort());
        throw new ExitCodeError(EXIT_CODES.INVALID_USAGE, 'Invalid port value');
      }
      portValue = parsed;
    }

    const timeoutRaw = requireStringValue(v.timeout, CLIMessages.timeoutArgMissing);
    let timeoutValue: number | undefined;
    if (timeoutRaw !== undefined) {
      const parsed = Number(timeoutRaw);
      if (!Number.isFinite(parsed) || parsed <= 0 || !Number.isInteger(parsed)) {
        logger.error(CLIMessages.invalidTimeout());
        throw new ExitCodeError(EXIT_CODES.INVALID_USAGE, 'Invalid timeout value');
      }
      timeoutValue = parsed;
    }

    // `--no-random` is declared as commander's negation of `--random`, so an
    // unset flag pair leaves `random` undefined; only a value set from the
    // command line should override the config file.
    const randomSource = program.getOptionValueSource('random');
    const randomValue = randomSource === 'cli' ? v.random === true : undefined;

    return {
      helpRequested: v.help === true,
      versionRequested: v.version === true,
      initOnly: positionals.includes('init'),
      watch: v.watch === true,
      headless: v.headless === true,
      headed: v.headed === true,
      coverage: v.coverage === true,
      exclusive: v.exclusive === true,
      ansiFlag: v.ansi === true,
      silentLogs: v.silent === true || v.quiet === true,
      preserveOutputsFlag: v.preserve === true,
      noCache: v.cache === false,
      hasBrowserArg,
      hasProjectArg,
      browserName,
      seedValue,
      projectValue,
      portValue,
      configFileName,
      bail: v.bail === true,
      randomValue,
      timeoutValue,
      fileValue,
      suiteValue,
    };
  }

  private static printVersion(): void {
    const packageFiles = [
      new URL('../package.json', import.meta.url),
      new URL('../../package.json', import.meta.url),
    ];
    const packageFile =
      packageFiles.find((candidate) =>
        fs.existsSync(candidate),
      );

    if (!packageFile) {
      logger.printlnRaw('testify (version unknown)');
      return;
    }

    try {
      const pkg = JSON.parse(
        fs.readFileSync(
          packageFile,
          'utf8',
        ),
      );
      logger.printlnRaw(`testify ${pkg.version}`);
    } catch (error) {
      logger.error(`${error instanceof Error ? error.stack ?? error.message : String(error)}`);
      logger.printlnRaw('testify (version unknown)');
    }
  }

  static async run(options: CLIRunOptions = {}): Promise<number> {
    // Arg parsing and pure-output modes never run anything; resolve them
    // before taking over signal handling.
    const rawArgs = process.argv.slice(2);

    let parsed: ParsedCli;
    try {
      parsed = this.parseCliArgs(rawArgs);
    } catch (error) {
      return getExitCode(error);
    }

    if (parsed.helpRequested) {
      this.printHelp();
      return EXIT_CODES.SUCCESS;
    }

    if (parsed.versionRequested) {
      this.printVersion();
      return EXIT_CODES.SUCCESS;
    }

    const {
      initOnly,
      watch,
      headless,
      headed,
      coverage,
      exclusive,
      browserName,
      ansiFlag,
      seedValue,
      projectValue: initialProjectValue,
      portValue,
      configFileName,
      bail,
      randomValue,
      timeoutValue,
      fileValue,
      suiteValue,
    } = parsed;
    let projectValue = initialProjectValue;

    const preserveOutputsArg = parsed.preserveOutputsFlag ? true : undefined;

    if (initOnly) {
      try {
        ConfigManager.initViteJasmineConfig(configFileName);
        ProjectSetup.configure(process.cwd());
        return EXIT_CODES.SUCCESS;
      } catch (error) {
        logger.error(CLIMessages.failedToInitializeProject(error));
        return getExitCode(error);
      }
    }

    if (headless && headed) {
      logger.error(CLIMessages.conflictingHeadlessFlags());
      return EXIT_CODES.INVALID_USAGE;
    }

    if (watch) {
      const invalidFlags: string[] = [];
      if (headless) invalidFlags.push('--headless');
      if (coverage) invalidFlags.push('--coverage');
      if (browserName === 'node') invalidFlags.push('--browser node');

      if (invalidFlags.length > 0) {
        logger.error(CLIMessages.watchIncompatibleFlags(invalidFlags));
        return EXIT_CODES.INVALID_USAGE;
      }
    }

    let shuttingDown = false;
    let signalCount = 0;
    // Handlers are removed when the run settles: CLIHandler is exported for
    // programmatic use, and stacked handlers would fire every historical run's
    // cleanup (and process.exit) on one Ctrl+C.
    const signalHandler = async (signal: NodeJS.Signals) => {
      signalCount += 1;
      if (signalCount > 1) {
        // Second Ctrl+C: cleanup is hung or too slow, force exit now.
        process.exit(getSignalExitCode(signal));
        return;
      }
      if (shuttingDown) return;
      shuttingDown = true;

      // A signal can arrive while the live preparation card is still growing.
      // Freeze its completed frame before teardown clears terminal output.
      logger.flushPreparation();
      const exitCode = this.runner?.abort(signal) ?? getSignalExitCode(signal);
      logger.stopOutput();
      // stopOutput() gates logger panels, so cleanup diagnostics must go
      // straight to stderr or a hung browser + 5s cleanup timeout exits 130
      // with zero indication of what went wrong.
      const reportCleanupFailure = (error: unknown) => {
        process.stderr.write(`Signal cleanup failed: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
      };
      let cleanupTimer: NodeJS.Timeout | undefined;
      try {
        await Promise.race([
          (async () => {
            try {
              await this.cleanup();
            } catch (error) {
              reportCleanupFailure(error);
            }
            // Windows TTY writes can still be queued when process.exit() runs.
            await Promise.all([
              new Promise<void>(resolve => process.stdout.write('', () => resolve())),
              new Promise<void>(resolve => process.stderr.write('', () => resolve())),
            ]);
          })(),
          new Promise<void>((_, reject) => {
            cleanupTimer = setTimeout(() => reject(new Error('cleanup timeout')), 5000);
          })
        ]);
      } catch (error) {
        reportCleanupFailure(error);
        // Cleanup timed out or failed; force exit anyway.
      } finally {
        clearTimeout(cleanupTimer);
      }
      process.exit(exitCode);
    };
    const handleSignal = (signal: NodeJS.Signals) => {
      signalHandler(signal).catch((error) => {
        // Even a failure in abort()/logging must preserve the signal outcome.
        process.stderr.write(`Signal cleanup failed: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
        process.exit(getSignalExitCode(signal));
      });
    };
    const onSigint = () => handleSignal('SIGINT');
    const onSigterm = () => handleSignal('SIGTERM');
    process.on('SIGINT', onSigint);
    // SIGTERM (kill <pid>) deserves the same orderly shutdown and its own
    // exit code instead of bypassing cleanup entirely.
    process.on('SIGTERM', onSigterm);
    const removeSignalHandlers = () => {
      process.removeListener('SIGINT', onSigint);
      process.removeListener('SIGTERM', onSigterm);
    };
    let restoreTerminal: (() => void) | undefined;
    const restoreTerminalOnExit = () => restoreTerminal?.();

    let activeLock: ProcessLock | undefined;
    let releaseLock: (() => void) | undefined;
    this.runner = null;
    try {
      if (options.ownsTerminal && process.platform === 'win32' &&
          process.env.npm_lifecycle_event === 'npx' && process.stdout.isTTY) {
        // Keep Ctrl+C in Testify instead of broadcasting it to npm's batch
        // launcher, which can interrupt the shell while the runner still writes.
        restoreTerminal = listenForTerminalInterrupt(process.stdin, onSigint);
        process.once('exit', restoreTerminalOnExit);
      }
      const normalizeDirConfig = (
        dirConfig: string | string[] | undefined,
        fallback: string,
      ): string[] => {
        if (!dirConfig) return [fallback];
        if (Array.isArray(dirConfig)) {
          return dirConfig.length > 0 ? dirConfig : [fallback];
        }
        return [dirConfig];
      };

      let config = ConfigManager.loadViteJasmineBrowserConfig(configFileName);

      if (projectValue) {
        const resolver = new PackageResolver();
        const resolved = await resolver.resolve(projectValue, config.tsconfig);
        if (resolved) {
          projectValue = resolved;
          if (!config.tsconfig) {
            const projectTsconfig = this.findProjectTsconfig(projectValue);
            if (projectTsconfig) {
              config = {
                ...config,
                tsconfig: projectTsconfig,
              };
            }
          }
        } else {
          logger.error(CLIMessages.couldNotResolveProject(projectValue));
          return EXIT_CODES.INVALID_USAGE;
        }
      }

      if (ansiFlag) {
        setAnsiMode();
      }

      const effectiveBrowser = (parsed.hasBrowserArg ? browserName : (config.browser || 'chrome')).toLowerCase();
      if (watch && effectiveBrowser === 'node') {
        logger.error(CLIMessages.watchIncompatibleFlags(['--browser node']));
        return EXIT_CODES.INVALID_USAGE;
      }
      if (headed && effectiveBrowser === 'node') {
        logger.error(CLIMessages.headedNodeIncompatible());
        return EXIT_CODES.INVALID_USAGE;
      }

      config = {
        ...config,
        headless:
          effectiveBrowser === 'node'
            ? true
            : watch
              ? false
              : headed
                ? false
                : headless
                  ? true
                  : (config.headless || false),
        coverage: coverage ? true : (config.coverage || false),
        browser: effectiveBrowser,
        // CLI contract: plain `testify` always performs a one-shot run.
        // Watch/HMR is opt-in through `--watch`; a stale `watch` value in
        // testify.json must not change the default CLI behavior.
        watch,
        suppressConsoleLogs: parsed.silentLogs ? true : config.suppressConsoleLogs,
        srcDirs: normalizeDirConfig(config.srcDirs, './src'),
        testDirs: normalizeDirConfig(config.testDirs, './tests'),
        preserveOutputs: preserveOutputsArg ?? !!config.preserveOutputs,
        noCache: parsed.noCache ? true : !!config.noCache,
        project: projectValue ?? config.project,
        port: portValue ?? config.port,
        ansi: ansiFlag ? true : config.ansi,
        fileFilter: fileValue ?? config.fileFilter,
        selector:
          suiteValue
            ? { suite: suiteValue }
            : config.selector,
      };

      // Coverage from testify.json must not sneak into watch mode: the run
      // would instrument every module (slowing each HMR rebuild) yet never
      // generate a report. The --coverage FLAG combination already exits 2
      // above; a config-file value gets disabled with a warning instead.
      if (watch && config.coverage) {
        logger.warn(CLIMessages.watchDisablesConfigCoverage());
        config = { ...config, coverage: false };
      }

      if (config.ansi) {
        setAnsiMode();
      }

      // Seed randomization for random runs without a seed is owned by the
      // ViteJasmineRunner constructor, the single funnel for CLI and
      // programmatic use alike.
      if (seedValue !== undefined || randomValue !== undefined || bail || timeoutValue !== undefined) {
        const env = config.jasmineConfig?.env ?? {};
        config.jasmineConfig = {
          ...config.jasmineConfig,
          env: {
            ...env,
            ...(seedValue !== undefined ? { seed: seedValue } : {}),
            ...(randomValue !== undefined ? { random: randomValue } : {}),
            ...(bail ? { stopSpecOnExpectationFailure: true } : {}),
            ...(timeoutValue !== undefined ? { timeout: timeoutValue } : {}),
          },
        };
      }

      if (options.printBanner === true) {
        await printTestifyConsoleBanner();
      }

      const resolvedOutDir = path.resolve(config.outDir ?? path.join(process.cwd(), 'dist/.vite-jasmine-build/'));
      const lock = new ProcessLock(config.project, config.port ?? 8888, resolvedOutDir);
      const runner = cliDependencies.createViteJasmineRunner({
        ...config,
        lockFilePath: lock.getPidFilePath(),
      });
      await runner.selectSpecFiles();

      // Begin this before the process lock is acquired so any ordinary setup
      // notices are retained in the preparation card.
      logger.preparationStart('');

      if (config.preserveOutputs) {
        logger.println(CLIMessages.preserveOutputsEnabled());
      }

      await lock.acquire(exclusive, () => handleSignal('SIGTERM'));
      activeLock = lock;
      releaseLock = () => lock.releaseSync();
      process.on('exit', releaseLock);

      this.runner = runner;

      const exitCode = watch ? await runner.watch() : await runner.start();

      return exitCode;
    } catch (error) {
      // The runner logs its specific failures into the card itself; only the
      // backstop speaks up when nothing was recorded, so one failure never
      // renders twice.
      if (!logger.hasPreparationErrors()) {
        logger.error(CLIMessages.failedToStartTestRunner(error));
      }
      // While the preparation card is open, logger.error buffers into it
      // instead of printing. A failed start never reaches the execution
      // boundary that flushes the card, so flush here or a redirected run
      // exits with nothing visible but its exit code.
      logger.flushPreparation();
      return getExitCode(error);
    } finally {
      try {
        await this.cleanup();
      } catch (error) {
        logger.error(`Failed to clean up the test runner: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
      }
      activeLock?.releaseSync();
      if (releaseLock) process.removeListener('exit', releaseLock);
      if (!shuttingDown) {
        removeSignalHandlers();
        process.removeListener('exit', restoreTerminalOnExit);
        restoreTerminal?.();
      }
      this.runner = null;
    }
  }

  private static printHelp(): void {
    for (const line of CLIMessages.helpLines()) {
      logger.println(line);
    }
  }

  private static findProjectTsconfig(projectDir: string): string | undefined {
    const candidates = [
      'tsconfig.spec.json',
      'tsconfig.test.json',
      'tsconfig.jasmine.json',
      'tsconfig.json',
      'tsconfig.lib.json',
      'tsconfig.app.json',
    ];

    for (const candidate of candidates) {
      const candidatePath = path.join(projectDir, candidate);
      if (fs.existsSync(candidatePath)) {
        return candidatePath;
      }
    }

    return undefined;
  }
}
