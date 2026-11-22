/**
 * Stable Testify public API.
 *
 * The root package exposes the engine contracts users program against:
 * Session creates and executes work, Plan shapes work, Result describes it.
 */
export {
  RunnerSession,
} from './runner-session.js';

export type {
  RunnerSessionAdapter,
  RunnerSessionOptions,
  RunnerSessionRefreshResult,
  RunnerSessionState,
  TestifyRunnerSession,
} from './runner-session.js';

export type {
  ExecutionPlan,
  ExecutionPlanOptions,
  ExecutionPlanPredicate,
  ExecutionPlanTest,
  PlannedExecution,
} from './execution-plan.js';

export type {
  ExecutionResult,
  ExecutionSpecResult,
} from './execution-result.js';

export type {
  TestSelector,
} from './test-selection.js';

export type {
  TestCatalog,
  TestCatalogSpec,
  TestCatalogSuite,
} from './test-catalog.js';
