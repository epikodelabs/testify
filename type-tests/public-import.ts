import {
  RunnerSession,
  type ExecutionPlan,
  type ExecutionResult,
  type TestCatalog,
  type TestSelector,
  type TestifyRunnerSession,
} from '@epikodelabs/testify';

const catalog: TestCatalog = {
  suites: [],
  specs: [],
};

const selector: TestSelector =
  'spec1';

declare const execute: (plan: ExecutionPlan) => Promise<ExecutionResult>;

const session: TestifyRunnerSession = new RunnerSession(() => catalog, { execute });
const plan: ExecutionPlan = session.plan(selector);
const result: Promise<ExecutionResult> = session.execute(plan);

void result;
