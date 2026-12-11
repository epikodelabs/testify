import {
  JasmineConsoleReporter,
} from './jasmine-console-reporter';

describe('JasmineConsoleReporter global errors', () => {
  it('draws only the TEST RUN panel with counters in rich mode', () => {
    const messages: string[] = [];
    const reporter = new JasmineConsoleReporter();
    reporter.setOptions({ showColors: false, print: message => messages.push(message) });
    spyOn<any>(reporter, 'useRichUi').and.returnValue(true);

    const order = { random: false } as jasmine.Order;
    reporter.jasmineStarted({ totalSpecsDefined: 2, order });
    reporter.specDone({ status: 'passed' } as jasmine.SpecResult);
    reporter.specDone({ status: 'pending' } as jasmine.SpecResult);
    reporter.jasmineDone({
      overallStatus: 'passed',
      totalTime: 0.5,
      failedExpectations: [],
      incompleteReason: '',
      deprecationWarnings: [],
      order,
    });

    const output = messages.join('');
    expect(output).toContain('TEST RUN');
    expect(output).toContain('.*');
    expect(output).toContain('1 passed');
    expect(output).toContain('0 failed');
    expect(output).toContain('1 skipped');
    expect(output).not.toContain('Started');
    expect(output).not.toContain('Finished in');
  });

  it('keeps passing specs in the rich summary when a suite fails', () => {
    const messages: string[] = [];
    const reporter = new JasmineConsoleReporter();
    reporter.setOptions({ showColors: false, print: message => messages.push(message) });
    spyOn<any>(reporter, 'useRichUi').and.returnValue(true);

    const order = { random: false } as jasmine.Order;
    reporter.jasmineStarted({ totalSpecsDefined: 2, order });
    reporter.specDone({ status: 'passed' } as jasmine.SpecResult);
    reporter.specDone({ status: 'passed' } as jasmine.SpecResult);
    reporter.suiteDone({
      fullName: 'suite',
      failedExpectations: [{ message: 'afterAll failed' }],
    } as jasmine.SuiteResult);
    reporter.jasmineDone({
      overallStatus: 'failed',
      totalTime: 1,
      failedExpectations: [],
      incompleteReason: '',
      deprecationWarnings: [],
      order,
    });

    expect(messages.join('')).toContain('2 passed');
    expect(messages.join('')).toContain('1 failed');
  });

  it('defers an externally captured promise rejection into the completed report', () => {
    const messages: string[] = [];
    const reporter =
      new JasmineConsoleReporter();

    reporter.setOptions({
      showColors: false,
      print: (message) => {
        messages.push(message);
      },
    });

    reporter.recordGlobalFailure({
      globalErrorType:
        'unhandledRejection',
      message:
        'authorization service unavailable',
      stack:
        'Error: authorization service unavailable',
    });

    reporter.jasmineStarted({
      totalSpecsDefined: 0,
      order: {
        random: false,
      },
    } as any);

    const result = {
      overallStatus: 'passed',
      failedExpectations: [],
      totalTime: 0,
      order: {
        random: false,
      },
    } as any;

    reporter.jasmineDone(result);

    expect(result.overallStatus)
      .toBe('failed');
    expect(result.failedExpectations)
      .toHaveSize(1);
    expect(messages.join(''))
      .toContain(
        'authorization service unavailable',
      );
  });

  it('defers an externally captured uncaught exception into the completed report', () => {
    const messages: string[] = [];
    const reporter =
      new JasmineConsoleReporter();

    reporter.setOptions({
      showColors: false,
      print: (message) => {
        messages.push(message);
      },
    });

    reporter.recordGlobalFailure({
      globalErrorType:
        'uncaughtException',
      message:
        'background callback exploded',
      stack:
        'Error: background callback exploded',
    });

    reporter.jasmineStarted({
      totalSpecsDefined: 0,
      order: {
        random: false,
      },
    } as any);

    const result = {
      overallStatus: 'passed',
      failedExpectations: [],
      totalTime: 0,
      order: {
        random: false,
      },
    } as any;

    reporter.jasmineDone(result);

    expect(result.overallStatus)
      .toBe('failed');
    expect(result.failedExpectations)
      .toHaveSize(1);
    expect(messages.join(''))
      .toContain(
        'background callback exploded',
      );
  });

});
