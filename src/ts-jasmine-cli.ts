import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import util from 'node:util';
import { registerTestifyRelativeResolver } from './node-relative-resolver';
import { logger } from './logger';
import { JasmineCLIMessages } from './log-messages';
import { AwaitableJasmineConsoleReporter } from './jasmine-console-reporter';
import { initializeNodeJasmineEnvironment } from './jasmine-node-runtime';
import { norm } from './utils';
import { EXIT_CODES } from './exit-codes';
import { ProjectSetup } from './project-setup';
import {
  configureVsCodeLaunchConfig,
  jasmineVsCodeLaunchConfigName,
} from './vscode-launch-config';

const packageRequire = createRequire(import.meta.url);

// Keep runtime imports opaque to Vite. These paths are selected at runtime and
// must be handled by Node/tsx rather than Vite's browser preload transform.
const nativeImport = new Function(
  'specifier',
  'return import(specifier);',
) as (specifier: string) => Promise<any>;

interface RunnerArgs {
  spec: string;
  random: boolean;
  stopOnFail: boolean;
  seed?: number;
  help: boolean;
  initLaunchConfig: boolean;
}

function printHelp(): void {
  logger.println('jasmine: run a single Jasmine spec in Node');
  logger.println('');
  logger.println('Usage:');
  logger.println('  npx jasmine --spec <path-to-spec>');
  logger.println('  npx jasmine init');
  logger.println('');
  logger.println('Commands:');
  logger.println('  init                Configure Jasmine types and create/update .vscode/launch.json');
  logger.println('');
  logger.println('Options:');
  logger.println('  --spec <path>        Path to a single spec file');
  logger.println('  --random             Randomize spec order');
  logger.println('  --seed <number>      Seed used for randomization');
  logger.println('  --stop-on-fail       Stop on first expectation failure');
  logger.println('  --help               Show this help');
  logger.println('');
  logger.println('TypeScript specs are loaded through tsx using the nearest tsconfig.json.');
  logger.println('');
  logger.println('VS Code debug config name:');
  logger.println(`  ${jasmineVsCodeLaunchConfigName}`);
}

function parseArgs(argv: string[]): RunnerArgs | undefined {
  const args = argv.slice(2);
  const get = (flag: string) => {
    const index = args.indexOf(flag);
    if (index === -1) return undefined;
    return args[index + 1];
  };

  const help = args.includes('--help') || args.includes('-h');
  const command = args[0];
  const initLaunchConfig = args.includes('--init-launch-config') || command === 'init';
  const hasFlag = (flag: string) => args.includes(flag);
  const specRaw = get('--spec');
  const seedRaw = get('--seed');
  const specMissingOrFlag = !specRaw || !specRaw.trim() || specRaw.startsWith('-');
  const validSpecRaw = specMissingOrFlag ? undefined : specRaw;

  if (help) {
    return {
      spec: validSpecRaw ? norm(path.resolve(process.cwd(), validSpecRaw)) : '',
      random: hasFlag('--random'),
      stopOnFail: hasFlag('--stop-on-fail'),
      seed: seedRaw !== undefined && seedRaw.trim() !== '' && Number.isFinite(Number(seedRaw))
        ? Number(seedRaw)
        : undefined,
      help: true,
      initLaunchConfig,
    };
  }

  if (command && !command.startsWith('-') && command !== 'init') {
    logger.error(JasmineCLIMessages.unknownCommand(command));
    logger.println('');
    printHelp();
    process.exitCode = EXIT_CODES.INVALID_USAGE;
    return;
  }

  if (initLaunchConfig) {
    return {
      spec: validSpecRaw ? norm(path.resolve(process.cwd(), validSpecRaw)) : '',
      random: hasFlag('--random'),
      stopOnFail: hasFlag('--stop-on-fail'),
      seed: seedRaw !== undefined && seedRaw.trim() !== '' && Number.isFinite(Number(seedRaw))
        ? Number(seedRaw)
        : undefined,
      help: false,
      initLaunchConfig: true,
    };
  }

  if (specMissingOrFlag) {
    logger.error(JasmineCLIMessages.missingSpecArg());
    logger.println('');
    printHelp();
    process.exitCode = EXIT_CODES.INVALID_USAGE;
    return;
  }

  const spec = norm(path.resolve(process.cwd(), specRaw));
  if (!fs.existsSync(spec)) {
    logger.error(JasmineCLIMessages.specFileNotFound(spec));
    process.exitCode = EXIT_CODES.CONFIG_ERROR;
    return;
  }

  if (hasFlag('--seed') && (seedRaw === undefined || seedRaw.trim() === '' || !Number.isFinite(Number(seedRaw)))) {
    logger.error(JasmineCLIMessages.invalidSeedValue(seedRaw ?? ''));
    process.exitCode = EXIT_CODES.INVALID_USAGE;
    return;
  }

  return {
    spec,
    random: hasFlag('--random'),
    stopOnFail: hasFlag('--stop-on-fail'),
    seed: seedRaw !== undefined ? Number(seedRaw) : undefined,
    help: false,
    initLaunchConfig: false,
  };
}

function safeStringify(value: unknown): string {
  if (value instanceof Error) {
    return value.stack ?? safeStringify(value.message);
  }

  try {
    const str = String(value);
    if (str !== '[object Object]') {
      return str;
    }
  } catch (error) {
    logger.error(`${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    // fall through to inspect/JSON fallback
  }

  if (value && typeof value === 'object') {
    const constructor = (value as object).constructor?.name ?? 'Object';
    try {
      const inspected = util.inspect(value, { depth: 5, showHidden: true });
      return constructor === 'Object' ? inspected : `${constructor} ${inspected}`;
    } catch (error) {
      logger.error(`${error instanceof Error ? error.stack ?? error.message : String(error)}`);
      try {
        return JSON.stringify(value, null, 2);
      } catch (error) {
        logger.error(`${error instanceof Error ? error.stack ?? error.message : String(error)}`);
        // fall through
      }
    }
  }

  try {
    return JSON.stringify(value);
  } catch (error) {
    logger.error(`${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    return '[object Object]';
  }
}



function findNearestTsconfig(startDir: string): string | null {
  let current = norm(path.resolve(startDir));
  while (true) {
    const candidate = norm(path.join(current, 'tsconfig.json'));
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

async function loadJasmine() {
  const jasmineCorePath = norm(packageRequire.resolve('jasmine-core/lib/jasmine-core/jasmine.js'));
  const jasmineCore = await nativeImport(pathToFileURL(jasmineCorePath).href);
  const jasmineRequire = jasmineCore.default;
  return initializeNodeJasmineEnvironment(jasmineRequire, { resetReporters: false });
}

async function registerSpecRuntime(
  specPath: string,
): Promise<() => Promise<void>> {
  const tsconfig =
    findNearestTsconfig(
      path.dirname(
        specPath,
      ),
    );

  type TsxRegister = (
    options: {
      tsconfig: string | false;
    },
  ) =>
    | (() => void)
    | (() => Promise<void>);

  const tsxApi =
    await nativeImport(
      'tsx/esm/api',
    ) as {
      register: TsxRegister;
    };

  // Register tsx first. It installs its own CommonJS resolver; Testify then
  // wraps that resolver to add bundler-style relative path compatibility.
  const unregisterTsx =
    tsxApi.register({
      tsconfig:
        tsconfig ?? false,
    });

  const unregisterRelativeResolver =
    registerTestifyRelativeResolver();

  return async () => {
    try {
      unregisterRelativeResolver();
    } finally {
      await unregisterTsx();
    }
  };
}

async function loadSpec(specPath: string): Promise<void> {
  await nativeImport(pathToFileURL(specPath).href);
}

async function main() {
  const args = parseArgs(process.argv);
  if (!args) return;
  if (args.help) {
    printHelp();
    return;
  }

  if (args.initLaunchConfig) {
    ProjectSetup.configure(process.cwd(), 'jasmine');
    configureVsCodeLaunchConfig(process.cwd(), 'jasmine');

    return;
  }


  const { jasmineEnv } = await loadJasmine();
  const reporter = new AwaitableJasmineConsoleReporter();
  let capturedProcessFailure = false;
  // Once the reporter has rendered its final summary, buffered global failures
  // would never be shown (the merge into `jasmineDone` already ran). From that
  // point on, failures are written straight to stderr so a non-zero exit code
  // is never produced without any explanation.
  let runCompleted = false;

  const reportLateFailure = (
    type: 'unhandledRejection' | 'uncaughtException',
    message: string,
    stack?: string,
  ) => {
    process.stderr.write(
      `\n${type} after the test run completed: ${message}\n${stack ? `${stack}\n` : ''}`,
    );
  };

  const onUnhandledRejection = (error: unknown) => {
    capturedProcessFailure = true;

    const details =
      error instanceof Error
        ? {
            message: error.message || String(error),
            stack: error.stack,
          }
        : {
            message: safeStringify(error),
          };

    if (runCompleted) {
      reportLateFailure('unhandledRejection', details.message, (details as { stack?: string }).stack);
      return;
    }

    reporter.recordGlobalFailure({
      ...details,
      globalErrorType: 'unhandledRejection',
    });
  };

  const onUncaughtException = (error: Error) => {
    capturedProcessFailure = true;

    if (runCompleted) {
      reportLateFailure(
        'uncaughtException',
        error.message || String(error),
        error.stack,
      );
      return;
    }

    reporter.recordGlobalFailure({
      message:
        error.message || String(error),
      stack: error.stack,
      globalErrorType: 'uncaughtException',
    });
  };

  process.on('unhandledRejection', onUnhandledRejection);
  process.on('uncaughtException', onUncaughtException);

  jasmineEnv.configure({
    random: args.random,
    stopSpecOnExpectationFailure: args.stopOnFail,
    seed: args.seed,
  });

  jasmineEnv.addReporter(reporter);

  const unregisterRuntime =
    await registerSpecRuntime(
      args.spec,
    );
  let result: Awaited<typeof reporter.complete> | undefined;

  try {
    await loadSpec(args.spec);
    await jasmineEnv.execute();
    result = await reporter.complete;
    runCompleted = true;
  } finally {
    runCompleted = true;
    try {
      // Keep the handlers installed while the runtime is torn down so a late
      // failure in that window is still reported (see runCompleted above).
      await unregisterRuntime();
    } finally {
      process.off(
        'unhandledRejection',
        onUnhandledRejection,
      );
      process.off(
        'uncaughtException',
        onUncaughtException,
      );
    }
  }

  let exitCode: number;
  if (capturedProcessFailure) {
    exitCode = EXIT_CODES.INTERNAL_ERROR;
  } else if (result?.overallStatus === 'failed') {
    exitCode = EXIT_CODES.TEST_FAILURES;
  } else if (result?.overallStatus === 'incomplete') {
    exitCode = EXIT_CODES.SUCCESS;
  } else {
    exitCode = EXIT_CODES.SUCCESS;
  }
  process.exitCode = exitCode;
}

main().catch((error) => {
  if (error instanceof Error) {
    logger.error(JasmineCLIMessages.failedToRunJasmine(safeStringify(error)));
  } else {
    const stack = new Error().stack ?? '';
    const value = safeStringify(error);
    logger.error(
      JasmineCLIMessages.failedToRunJasmine(
        `thrown non-Error value: ${value}\n${stack}`,
      ),
    );
  }
  process.exitCode = EXIT_CODES.INTERNAL_ERROR;
});
