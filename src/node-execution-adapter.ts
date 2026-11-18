import type { ExecutionPlan } from './execution-plan';
import {
  summarizeExecutionResults,
  type ExecutionResult,
  type ExecutionGlobalFailure,
  type ExecutionSpecResult,
} from './execution-result';

export interface NodeExecutionEnvironment {
  configure(
    options: Record<string, unknown>,
  ): void;

  addReporter?(
    reporter: {
      jasmineStarted?(): void;
      specDone?(
        result: ExecutionSpecResult,
      ): void;
      suiteDone?(
        result?: {
          failedExpectations?: ExecutionGlobalFailure[];
        },
      ): void;
      jasmineDone?(
        result?: {
          failedExpectations?: ExecutionGlobalFailure[];
        },
      ): void;
    },
  ): void;

  execute(): void | Promise<void>;
}

export async function executeNodePlan(
  env: NodeExecutionEnvironment,
  plan: ExecutionPlan,
): Promise<ExecutionResult> {
  const specIdSet =
    new Set(plan.specIds);

  const specResults:
    ExecutionSpecResult[] = [];
  let globalFailures:
    ExecutionGlobalFailure[] =
      [];

  env.addReporter?.({
    jasmineStarted() {
      specResults.length = 0;
      globalFailures = [];
    },

    specDone(result) {
      if (specIdSet.has(result.id)) {
        specResults.push(result);
      }
    },

    suiteDone(result) {
      // jasmine reports nested afterAll failures only through
      // suiteDone().failedExpectations (top-level afterAll failures ride
      // jasmineDone); without this collector they would be silently dropped
      // and the run would exit 0.
      if (
        Array.isArray(
          result?.failedExpectations,
        )
      ) {
        globalFailures.push(
          ...result.failedExpectations,
        );
      }
    },

    jasmineDone(result) {
      // Append rather than replace: suiteDone() may already have collected
      // nested afterAll failures by the time jasmineDone fires.
      if (
        Array.isArray(
          result?.failedExpectations,
        )
      ) {
        globalFailures.push(
          ...result.failedExpectations,
        );
      }
    },
  });

  env.configure({
    random: plan.random,
    seed: plan.seed,
    stopOnSpecFailure:
      plan.stopOnFailure ?? false,
    specFilter: (
      spec: { id: string },
    ) => specIdSet.has(spec.id),
  });

  const startedAt =
    Date.now();

  await env.execute();

  return summarizeExecutionResults(
    specResults,
    {
      duration:
        Date.now() - startedAt,
      globalFailures,
    },
  );
}

export function getEmbeddedNodeExecutionAdapterSource():
  string {
  return [
    summarizeExecutionResults,
    executeNodePlan,
  ]
    .map((fn) => fn.toString())
    .join('\n\n');
}
