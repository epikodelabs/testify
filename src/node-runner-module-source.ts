import type { ViteJasmineConfig } from './vite-jasmine-config';
import {
  getEmbeddedNodeJasmineRuntimeSource,
} from './jasmine-node-runtime';
import {
  getEmbeddedExecutionPlanSource,
} from './execution-plan';
import {
  getEmbeddedTestSelectionSource,
} from './test-selection';
import {
  getEmbeddedTestCatalogIndexSource,
} from './test-catalog-index';
import {
  getEmbeddedNodeExecutionAdapterSource,
} from './node-execution-adapter';
import {
  getEmbeddedRunnerSessionSource,
} from './runner-session';
import {
  getEmbeddedCatalogStateSource,
} from './catalog-state';
import {
  getEmbeddedPlanningEngineSource,
} from './planning-engine';
import {
  getEmbeddedCatalogQuerySource,
} from './catalog-query';
import {
  getEmbeddedNameHelperSource,
} from './embedded-source';

export interface NodeRunnerModuleSourceOptions {
  jasmineCoreUrl: string;
  imports: string;
  config: ViteJasmineConfig;
}

export function createNodeRunnerModuleSource(
  options: NodeRunnerModuleSourceOptions,
): string {
  const {
    jasmineCoreUrl,
    imports,
    config,
  } = options;

  const perSpecTimeout =
    config.jasmineConfig?.env?.timeout;
  const perSpecTimeoutLine =
    typeof perSpecTimeout === 'number' &&
    Number.isFinite(perSpecTimeout) &&
    perSpecTimeout > 0
      ? `\n  jasmineRuntime.jasmineInstance.DEFAULT_TIMEOUT_INTERVAL = ${perSpecTimeout};\n`
      : '';

  const jasmineRuntimeSource =
    getEmbeddedNodeJasmineRuntimeSource();

  const nameHelperSource =
    getEmbeddedNameHelperSource();

  const catalogIndexSource =
    getEmbeddedTestCatalogIndexSource();

  const testSelectionSource =
    getEmbeddedTestSelectionSource();

  const executionPlanSource =
    getEmbeddedExecutionPlanSource();

  const nodeExecutionAdapterSource =
    getEmbeddedNodeExecutionAdapterSource();

  const catalogQuerySource =
    getEmbeddedCatalogQuerySource();

  const catalogStateSource =
    getEmbeddedCatalogStateSource();

  const planningEngineSource =
    getEmbeddedPlanningEngineSource();

  const runnerSessionSource =
    getEmbeddedRunnerSessionSource();

  return `// Auto-generated in-process Jasmine test runner
${nameHelperSource}

${jasmineRuntimeSource}

${catalogIndexSource}

${testSelectionSource}

${executionPlanSource}

${nodeExecutionAdapterSource}

${catalogQuerySource}

${catalogStateSource}

${planningEngineSource}

${runnerSessionSource}

export async function run(reporter, selector) {
  const jasmineCore =
    await import(
      ${JSON.stringify("JASMINE_CORE_URL_PLACEHOLDER")}
    );

  const jasmineRequire =
    jasmineCore.default;

  const jasmineRuntime =
    initializeNodeJasmineEnvironment(
      jasmineRequire,
      { reporter },
    );

  const {
    jasmineEnv,
    utils,
  } = jasmineRuntime;
${perSpecTimeoutLine}
  // Cache-bust relative spec imports with this runner's own load query.
  // NodeRunnerHost imports this file with a '?t=<timestamp>' query; a bare
  // relative specifier does not inherit that query, so a second run in the
  // same process (NodeTestRunner.restart()) would re-evaluate this runner
  // while every spec module resolves to its cached instance and registers
  // nothing.
  const runNonce =
    new URL(import.meta.url).search;

${imports}

  const catalog =
    utils.getCatalog();

  if (
    typeof reporter?.setCatalog ===
    'function'
  ) {
    reporter.setCatalog(catalog);
  } else if (
    typeof reporter?.userAgent ===
    'function'
  ) {
    reporter.userAgent(
      undefined,
      catalog,
    );
  }

  const session =
    new RunnerSession(
      () => catalog,
      {
        execute: (plan) =>
          executeNodePlan(
            jasmineEnv,
            plan,
          ),
      },
      () => ({
        random:
          ${config.jasmineConfig?.env?.random ?? false},
        seed:
          ${(config.jasmineConfig?.env as any)?.seed ?? 0},
        stopOnFailure:
          ${config.jasmineConfig?.env?.stopSpecOnExpectationFailure ?? false}
      }),
    );

  try {
    return await session.run(
      selector,
    );
  } finally {
    await session.close();
  }
}
`
    .replace(
      'JASMINE_CORE_URL_PLACEHOLDER',
      jasmineCoreUrl,
    );
}
