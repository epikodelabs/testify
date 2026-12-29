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
import {
  getEmbeddedResultCacheRuntimeSource,
} from './result-cache';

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

  const resultCacheRuntimeSource =
    getEmbeddedResultCacheRuntimeSource();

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

${resultCacheRuntimeSource}

export async function run(reporter, selector, resultCache) {
  const jasmineCore =
    await import(
      ${JSON.stringify("JASMINE_CORE_URL_PLACEHOLDER")}
    );

  const jasmineRequire =
    jasmineCore.default;

  const cachedState = {
    cachedById: {},
    cachedResults: [],
    activeSpecIds: null,
  };
  const effectiveReporter =
    createCachedResultReporter(
      reporter,
      cachedState,
    );

  const jasmineRuntime =
    initializeNodeJasmineEnvironment(
      jasmineRequire,
      { reporter: effectiveReporter },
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

  const specFileOwnership = {};
  const __testifyCaptureSpecFile = async (file, load) => {
    const before = new Set(
      utils.getCatalog().specs.map((spec) => spec.id),
    );
    await load();
    for (const spec of utils.getCatalog().specs) {
      if (!before.has(spec.id)) {
        specFileOwnership[spec.id] = file;
      }
    }
  };

${imports}

  const rawCatalog =
    utils.getCatalog();
  const catalog = {
    ...rawCatalog,
    specs: rawCatalog.specs.map((spec) =>
      specFileOwnership[spec.id]
        ? { ...spec, file: specFileOwnership[spec.id] }
        : spec,
    ),
  };

  Object.assign(
    cachedState,
    mapCachedResultsToCatalog(
      catalog,
      resultCache,
    ),
  );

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
        execute: async (plan) => {
          cachedState.activeSpecIds = new Set(plan.specIds);
          const cachedResults = cachedState.cachedResults.filter(
            (cached) => cachedState.activeSpecIds.has(cached.id),
          );
          const cachedIds = new Set(
            Object.keys(cachedState.cachedById).filter(
              (id) => cachedState.activeSpecIds.has(id),
            ),
          );
          const livePlan =
            cachedIds.size === 0
              ? plan
              : {
                  ...plan,
                  specIds: plan.specIds.filter(
                    (id) => !cachedIds.has(id),
                  ),
                };
          const liveResult =
            await executeNodePlan(
              jasmineEnv,
              livePlan,
            );
          const combinedSpecResults =
            cachedResults.length === 0
              ? liveResult.specResults
              : [
                  ...liveResult.specResults,
                  ...cachedResults,
                ];
          const result =
            cachedResults.length === 0
              ? liveResult
              : summarizeExecutionResults(
                  combinedSpecResults,
                  {
                    duration: liveResult.duration,
                    globalFailures: liveResult.globalFailures,
                    exitCode: liveResult.exitCode,
                  },
                );
          result.__testifyResultCacheEntries =
            collectResultCacheEntries(
              catalog,
              combinedSpecResults,
            );
          return result;
        },
      },
      () => ({
        random:
          ${JSON.stringify(config.jasmineConfig?.env?.random ?? false)},
        seed:
          ${JSON.stringify((config.jasmineConfig?.env as any)?.seed ?? 0)},
        stopOnFailure:
          ${JSON.stringify(config.jasmineConfig?.env?.stopSpecOnExpectationFailure ?? false)}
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
      // Function replacement: a URL containing $& or $' would otherwise be
      // expanded as a replacement pattern.
      () => jasmineCoreUrl,
    );
}
