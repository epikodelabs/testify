import {
  panelContentWidth,
  renderTerminalPanel,
  renderTerminalText,
  startLiveTerminalView,
  type LiveTerminalView,
} from './ink-output';
import { ANSI_FULL_REGEX, isAnsiMode, supportsColor } from './ansi-constants';
import { formatDurationWithUnit, wrapLine } from './utils';
import {
  installConsoleCapture,
  type ConsoleCapture,
} from './console-capture';

export interface ConsoleReporterOptions {
  print?: (message: string) => void;
  showColors?: boolean;
  stackFilter?: (stack: string) => string;
  randomSeedReproductionCmd?: (seed: number | string) => string;
}

type FailureResult = {
  failedExpectations: Array<{ message: string; stack: string }>;
  passedExpectations?: Array<unknown>;
};

/**
 * A reporter that prints spec and suite results to the console.
 * A ConsoleReporter is installed by default.
 */
export class JasmineConsoleReporter implements jasmine.CustomReporter {
  private output: (message: string) => void = (message) => process.stdout.write(message);
  private buffer = '';
  private showColors = true;
  private specCount = 0;
  private executableSpecCount = 0;
  private passedSpecCount = 0;
  private failureCount = 0;
  private failedSpecs: jasmine.SpecResult[] = [];
  private pendingSpecs: jasmine.SpecResult[] = [];
  private externalGlobalFailures: Array<{
    message: string;
    stack?: string;
    globalErrorType?: string;
  }> = [];

  private get separator(): string {
    return isAnsiMode() || !process.stdout.isTTY ? '*' : '•';
  }
  private failedSuites: jasmine.SuiteResult[] = [];
  private stackFilter: (stack: string) => string = (stack) => stack;
  private liveView: LiveTerminalView | null = null;
  private consoleCapture: ConsoleCapture | null = null;
  private progressSymbols: string[] = [];
  private runStartedAt = 0;
  private usesDefaultOutput = true;

  randomSeedReproductionCmd(seed: number | string) {
    // Must match the flags ts-jasmine-cli actually parses: --random is a
    // boolean flag and --seed takes the number as its value.
    return 'jasmine --random --seed=' + seed;
  }

  recordGlobalFailure(failure: {
    message: string;
    stack?: string;
    globalErrorType?: string;
  }): void {
    const signature = [
      failure.globalErrorType ?? '',
      failure.message,
      failure.stack ?? '',
    ].join('\n@@\n');

    const duplicate =
      this.externalGlobalFailures.some(
        (candidate) =>
          [
            candidate.globalErrorType ?? '',
            candidate.message,
            candidate.stack ?? '',
          ].join('\n@@\n') === signature,
      );

    if (!duplicate) {
      this.externalGlobalFailures.push(
        failure,
      );
    }
  }

  private mergeExternalGlobalFailures(
    result: jasmine.JasmineDoneInfo,
  ): void {
    if (this.externalGlobalFailures.length === 0) {
      return;
    }

    const current =
      Array.isArray(result.failedExpectations)
        ? [...result.failedExpectations]
        : [];
    const normalizeMessage = (value: unknown) =>
      String(value ?? '')
        .replace(
          /^Unhandled promise rejection:\s*/i,
          '',
        )
        .replace(
          /^Uncaught exception:\s*/i,
          '',
        )
        .replace(
          /^Error:\s*/i,
          '',
        )
        .trim();

    for (const failure of this.externalGlobalFailures) {
      const message =
        normalizeMessage(
          failure.message,
        );
      const duplicate =
        current.some((candidate: any) => {
          const candidateMessage =
            normalizeMessage(
              candidate?.message ??
                String(candidate),
            );

          return (
            candidateMessage === message ||
            (message.length > 0 &&
              candidateMessage.includes(message)) ||
            (candidateMessage.length > 0 &&
              message.includes(candidateMessage))
          );
        });

      if (!duplicate) {
        current.push(
          failure as any,
        );
      }
    }

    this.externalGlobalFailures = [];
    (result as any).failedExpectations = current;
    if (current.length > 0 && result.overallStatus !== 'failed') {
      (result as any).overallStatus = 'failed';
    }
  }

  /**
   * Configures the reporter.
   */
  setOptions(options: ConsoleReporterOptions) {
    if (options.print) {
      this.output = options.print;
      this.usesDefaultOutput = false;
    }

    this.showColors = options.showColors ?? this.showColors;
    if (options.stackFilter) {
      this.stackFilter = options.stackFilter;
    }
    if (options.randomSeedReproductionCmd) {
      this.randomSeedReproductionCmd = options.randomSeedReproductionCmd;
    }
  }

  jasmineStarted(options: jasmine.JasmineStartedInfo) {
    this.specCount = 0;
    this.executableSpecCount = 0;
    this.passedSpecCount = 0;
    this.failureCount = 0;
    this.failedSpecs = [];
    this.pendingSpecs = [];
    this.failedSuites = [];
    this.progressSymbols = [];
    this.runStartedAt = Date.now();
    this.liveView = null;
    this.consoleCapture?.restore();
    this.consoleCapture = null;
    if (this.useRichUi()) {
      if (this.useLiveView()) {
        // Spec console writes would land inside the cursor-managed frame.
        this.consoleCapture = installConsoleCapture();
        this.liveView = startLiveTerminalView(this.renderRunSummary(0));
      }
      return;
    }
    if (options?.order?.random) {
      this.print('Randomized with seed ' + options.order.seed);
      this.printNewline();
    }
    this.print('Started');
    this.printNewline();
  }

  jasmineDone(result: jasmine.JasmineDoneInfo) {
    this.mergeExternalGlobalFailures(
      result,
    );

    if (result.failedExpectations) {
      this.failureCount += result.failedExpectations.length;
    }

    let summaryShown = false;
    if (this.liveView) {
      const view = this.liveView;
      this.liveView = null;
      summaryShown = view.update(this.renderRunSummary(result.totalTime / 1000));
      view.stop(summaryShown);
      this.printNewline();
    } else {
      this.flush(true);
      this.printNewline();
      this.printNewline();
    }
    this.flushCapturedConsole();
    if (this.failedSpecs.length > 0 && !this.useRichUi()) {
      this.print('Failures:');
    }
    for (let i = 0; i < this.failedSpecs.length; i++) {
      this.specFailureDetails(this.failedSpecs[i], i + 1);
    }

    for (let i = 0; i < this.failedSuites.length; i++) {
      this.suiteFailureDetails(this.failedSuites[i]);
    }

    if (result.failedExpectations?.length > 0) {
      this.suiteFailureDetails({
        fullName: 'top suite',
        failedExpectations: result.failedExpectations,
      });
    }

    if (this.useRichUi()) {
      if (!summaryShown) this.printRichSummary(result);
      this.flush(true);
      return;
    }

    if (this.specCount > 0) {
      this.printNewline();

      if (this.executableSpecCount !== this.specCount) {
        this.print(
          'Ran ' +
            this.executableSpecCount +
            ' of ' +
            this.specCount +
            this.plural(' spec', this.specCount),
        );
        this.printNewline();
      }
      let specCounts =
        this.executableSpecCount +
        ' ' +
        this.plural('spec', this.executableSpecCount) +
        ', ' +
        this.failureCount +
        ' ' +
        this.plural('failure', this.failureCount);

      if (this.pendingSpecs.length) {
        specCounts +=
          ', ' +
          this.pendingSpecs.length +
          ' skipped ' +
          this.plural('spec', this.pendingSpecs.length);
      }

      this.print(specCounts);
    } else {
      this.print('No specs found');
    }

    this.printNewline();

    // Integer-unit durations, matching the terminal summary and run-log JSON
    // convention (formatDurationWithUnit) instead of raw decimal seconds.
    this.print('Finished in ' + formatDurationWithUnit(result ? result.totalTime : 0));
    this.printNewline();

    if (result && result.overallStatus === 'incomplete') {
      this.print('Incomplete: ' + result.incompleteReason);
      this.printNewline();
    }

    if (result.order?.random) {
      this.print('Randomized with seed ' + result.order.seed);
      this.print(' (' + this.randomSeedReproductionCmd(result.order.seed) + ')');
      this.printNewline();
    }
  }

  specDone(result: jasmine.SpecResult) {
    this.specCount++;

    if (result.status == 'pending') {
      this.pendingSpecs.push(result);
      this.executableSpecCount++;
      this.recordProgress(this.colored('yellow', '*'));
      this.refreshLiveView();
      return;
    }

    if (result.status == 'passed') {
      this.executableSpecCount++;
      this.passedSpecCount++;
      this.recordProgress(this.colored('green', '.'));
      this.refreshLiveView();
      return;
    }

    if (result.status == 'failed') {
      this.failureCount++;
      this.failedSpecs.push(result);
      this.executableSpecCount++;
      this.recordProgress(this.colored('red', 'F'));
      this.refreshLiveView();
    }
  }

  suiteDone(result: jasmine.SuiteResult) {
    if (result.failedExpectations && result.failedExpectations.length > 0) {
      this.failureCount++;
      this.failedSuites.push(result);
      this.refreshLiveView();
    }
  }

  reporterCapabilities = { parallel: true };

  private printNewline() {
    this.print('\n');
  }

  /** Batch dot fragments while still flushing complete lines immediately. */
  private print(message: string): void {
    this.buffer += message;
    this.flush();
  }

  private flush(force = false): void {
    if (!this.buffer) return;

    const completeLength = this.buffer.lastIndexOf('\n') + 1;
    if (completeLength > 0) {
      this.output(this.buffer.slice(0, completeLength));
      this.buffer = this.buffer.slice(completeLength);
    }

    const visibleBuffer = this.buffer.replace(ANSI_FULL_REGEX, '');
    if (force || visibleBuffer.length >= (process.stdout.columns ?? 80)) {
      this.output(this.buffer);
      this.buffer = '';
    }
  }

  private useRichUi(): boolean {
    return this.showColors && supportsColor();
  }

  private useLiveView(): boolean {
    return (
      this.useRichUi() &&
      this.usesDefaultOutput &&
      process.stdout.isTTY === true
    );
  }

  private recordProgress(symbol: string): void {
    if (this.useRichUi()) {
      this.progressSymbols.push(symbol);
      return;
    }
    this.print(symbol);
  }

  private refreshLiveView(): void {
    if (!this.liveView) return;
    const seconds = (Date.now() - this.runStartedAt) / 1000;
    if (!this.liveView.update(this.renderRunSummary(seconds))) {
      this.liveView = null;
    }
  }

  private flushCapturedConsole(): void {
    const capture = this.consoleCapture;
    this.consoleCapture = null;
    if (!capture) return;
    capture.restore();
    const lines = capture.flush();
    if (lines.length === 0) return;
    this.flush(true);
    this.print(lines.join('\n') + '\n');
    this.flush(true);
  }

  private renderRunSummary(seconds: number): string {
    const progress = this.progressSymbols.join('');
    const progressLines = progress.length > 0
      ? wrapLine(progress, panelContentWidth(), 0, 'char')
      : [];
    const counters = `${this.colored('green', `✓ ${this.passedSpecCount} passed`)}  ${this.colored('red', `✕ ${this.failureCount} failed`)}  ${this.colored('yellow', `◌ ${this.pendingSpecs.length} skipped`)}`;
    return renderTerminalPanel(
      `TEST RUN ${this.separator} ${formatDurationWithUnit(seconds * 1000)}`,
      [...progressLines, counters],
      this.failureCount > 0 ? 'red' : 'green',
      this.showColors,
    );
  }

  private colored(color: 'green' | 'red' | 'yellow', str: string) {
    return this.showColors ? renderTerminalText(str, { color }) : str;
  }

  private plural(str: string, count: number) {
    return count == 1 ? str : str + 's';
  }

  private repeat(thing: string, times: number) {
    return Array.from({ length: times }, () => thing);
  }

  private indent(str: string, spaces: number) {
    const lines = (str || '').split('\n');
    return lines.map((line) => this.repeat(' ', spaces).join('') + line).join('\n');
  }

  private specFailureDetails(result: jasmine.SpecResult, failedSpecNumber: number) {
    if (this.useRichUi()) {
      this.flush(true);
      const expectation = result.failedExpectations?.[0];
      const message = expectation?.message?.split('\n')[0] || 'Spec failed without an expectation message.';
      const stack = expectation?.stack
        ? this.stackFilter(expectation.stack).split('\n').slice(0, 5)
        : [];
      this.print(renderTerminalPanel(
        `✕ ${result.fullName}`,
        [this.colored('red', message), ...stack.map(line => renderTerminalText(line, { dimColor: true }))],
        'red',
      ) + '\n');
      this.flush(true);
      return;
    }

    this.printNewline();
    this.print(failedSpecNumber + ') ');
    this.print(result.fullName);
    this.printFailedExpectations(result);

    if (result.debugLogs?.length) {
      this.printNewline();
      this.print(this.indent('Debug logs:', 2));
      this.printNewline();

      for (const entry of result.debugLogs) {
        this.print(this.indent(`${entry.timestamp}ms: ${entry.message}`, 4));
        this.printNewline();
      }
    }
  }

  private suiteFailureDetails(result: jasmine.SuiteResult | (FailureResult & { fullName: string })) {
    if (this.useRichUi()) {
      this.flush(true);
      const expectation = result.failedExpectations[0];
      const message = expectation?.message?.split('\n')[0] || 'Suite failed without an expectation message.';
      const stack = expectation?.stack
        ? this.stackFilter(expectation.stack).split('\n').slice(0, 5)
        : [];
      this.print(renderTerminalPanel(
        `✕ Suite error: ${result.fullName}`,
        [this.colored('red', message), ...stack.map(line => renderTerminalText(line, { dimColor: true }))],
        'red',
      ) + '\n');
      this.flush(true);
      return;
    }

    this.printNewline();
    this.print('Suite error: ' + result.fullName);
    this.printFailedExpectations(result);
  }

  private printFailedExpectations(result: FailureResult) {
    for (let i = 0; i < result.failedExpectations.length; i++) {
      const failedExpectation = result.failedExpectations[i];
      this.printNewline();
      this.print(this.indent('Message:', 2));
      this.printNewline();
      this.print(this.colored('red', this.indent(failedExpectation.message, 4)));
      this.printNewline();
      this.print(this.indent('Stack:', 2));
      this.printNewline();
      this.print(this.indent(this.stackFilter(failedExpectation.stack), 4));
    }

    // When failSpecWithNoExpectations = true and a spec fails because of no expectations found,
    // jasmine-core reports it as a failure with no message.
    //
    // Therefore we assume that when there are no failed or passed expectations,
    // the failure was because of our failSpecWithNoExpectations setting.
    //
    // Same logic is used by jasmine.HtmlReporter, see https://github.com/jasmine/jasmine/blob/main/src/html/HtmlReporter.js
    if (
      result.failedExpectations.length === 0 &&
      Array.isArray(result.passedExpectations) &&
      result.passedExpectations.length === 0
    ) {
      this.printNewline();
      this.print(this.indent('Message:', 2));
      this.printNewline();
      this.print(this.colored('red', this.indent('Spec has no expectations', 4)));
    }

    this.printNewline();
  }

  private printRichSummary(result: jasmine.JasmineDoneInfo): void {
    this.print(this.renderRunSummary(result.totalTime / 1000) + '\n');
  }
}

export class AwaitableJasmineConsoleReporter extends JasmineConsoleReporter {
  private resolveComplete?: (result: jasmine.JasmineDoneInfo) => void;
  readonly complete: Promise<jasmine.JasmineDoneInfo>;

  constructor() {
    super();
    this.complete = new Promise<jasmine.JasmineDoneInfo>((resolve) => {
      this.resolveComplete = resolve;
    });
  }

  jasmineDone(result: jasmine.JasmineDoneInfo) {
    super.jasmineDone(result);
    this.resolveComplete?.(result);
  }
}
