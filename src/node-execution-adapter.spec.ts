import {
  executeNodePlan,
} from './node-execution-adapter';
import type {
  ExecutionPlan,
} from './execution-plan';

describe('NodeExecutionAdapter', () => {
  it('configures Jasmine from an execution plan', async () => {
    let configured:
      Record<string, unknown> | undefined;

    let executed = false;

    const env = {
      configure(
        options: Record<string, unknown>,
      ) {
        configured = options;
      },

      async execute() {
        executed = true;
      },
    };

    const plan: ExecutionPlan = {
      specIds: ['spec2'],
      random: true,
      seed: 123,
      stopOnFailure: true,
      source: {
        kind: 'spec',
      },
    };

    await executeNodePlan(
      env,
      plan,
    );

    expect(executed).toBeTrue();
    expect(configured?.random).toBeTrue();
    expect(configured?.seed).toBe(123);
    expect(
      configured?.stopOnSpecFailure,
    ).toBeTrue();

    const specFilter =
      configured?.specFilter as
        | ((spec: { id: string }) => boolean)
        | undefined;

    expect(
      specFilter?.({ id: 'spec2' }),
    ).toBeTrue();

    expect(
      specFilter?.({ id: 'spec1' }),
    ).toBeFalse();
  });

  it('collects nested afterAll failures reported via suiteDone', async () => {
    let reporter:
      | Record<string, ((result?: any) => void) | undefined>
      | undefined;

    const env = {
      configure() {},

      addReporter(registered: Record<string, ((result?: any) => void) | undefined>) {
        reporter = registered;
      },

      async execute() {
        // jasmine-core reports nested afterAll failures only through
        // suiteDone(); the spec itself stays passed.
        reporter?.jasmineStarted?.();
        reporter?.specDone?.({
          id: 'spec1',
          description: 'one',
          status: 'passed',
        });
        reporter?.suiteDone?.({
          id: 'suite1',
          fullName: 'outer suite',
          failedExpectations: [
            { message: 'afterAll boom', globalErrorType: 'afterAll' },
          ],
        });
        reporter?.jasmineDone?.({
          overallStatus: 'failed',
          failedExpectations: [],
        });
      },
    };

    const plan: ExecutionPlan = {
      specIds: ['spec1'],
      random: false,
      seed: 12345,
      source: { kind: 'spec' },
    };

    const result = await executeNodePlan(
      env,
      plan,
    );

    expect(result.failed).toBe(0);
    expect(result.passed).toBe(1);
    expect(result.globalFailures)
      .toHaveSize(1);
    expect(result.globalFailures?.[0].message)
      .toBe('afterAll boom');
  });

  it('appends jasmineDone failures without discarding suite failures', async () => {
    let reporter:
      | Record<string, ((result?: any) => void) | undefined>
      | undefined;

    const env = {
      configure() {},

      addReporter(registered: Record<string, ((result?: any) => void) | undefined>) {
        reporter = registered;
      },

      async execute() {
        reporter?.jasmineStarted?.();
        reporter?.suiteDone?.({
          id: 'suite1',
          fullName: 'outer suite',
          failedExpectations: [{ message: 'nested afterAll boom' }],
        });
        reporter?.jasmineDone?.({
          overallStatus: 'failed',
          failedExpectations: [{ message: 'global afterAll boom' }],
        });
      },
    };

    const plan: ExecutionPlan = {
      specIds: [],
      random: false,
      seed: 12345,
      source: { kind: 'spec' },
    };

    const result = await executeNodePlan(
      env,
      plan,
    );

    expect(result.globalFailures)
      .toHaveSize(2);
  });
});
