import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ConsoleReporter,
} from './console-reporter';
import { ANSI_FULL_REGEX } from './utils';
import { setResultCacheDisplayPath } from './result-cache';
import { renderTerminalPanel } from './ink-output';
import { SYMBOLS } from './symbols';
import { setAnsiMode } from './ansi-constants';

describe('ConsoleReporter output sink', () => {
  it('prints the environment panels once for watch-mode startup notices', () => {
    const messages: string[] = [];
    const reporter = new ConsoleReporter({
      showColors: false,
      print: (...args) => messages.push(args.join('')),
    });

    reporter.printEnvironmentNotice();
    reporter.userAgent({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120.0.0.0 Safari/537.36',
      appName: 'Netscape',
      appVersion: '5.0',
      platform: 'Win32',
      vendor: 'Google Inc.',
      language: 'en-US',
      languages: ['en-US'],
    }, undefined, undefined);
    reporter.printEnvironmentNotice();
    reporter.jasmineStarted({ totalSpecsDefined: 1 });

    const output = messages.join('');
    expect(output.match(/ENVIRONMENT/g) ?? []).toHaveSize(1);
    expect(output.match(/BROWSER \/ NAVIGATOR/g) ?? []).toHaveSize(1);
    expect(output.indexOf('ENVIRONMENT')).toBeLessThan(output.indexOf('BROWSER / NAVIGATOR'));
  });

  it('uses the injected print sink for the completed run report', () => {
    const messages: string[] = [];

    const reporter =
      new ConsoleReporter({
        showColors: false,
        print: (...args) => {
          messages.push(
            args.join(''),
          );
        },
      });

    reporter.jasmineStarted({
      totalTime: 0,
    });

    reporter.jasmineDone({
      overallStatus: 'passed',
      totalTime: 0,
    });

    expect(
      messages.join(''),
    ).toContain(
        'TEST RESULTS',
    );
  });

  it('wraps global failure messages and counts them in the run summary', () => {
    const messages: string[] = [];
    const message = 'This test suite is not yet implemented.\nIt is a placeholder for future tests that will verify the behavior of the listenForTerminalInterrupt function and related terminal interrupt handling logic.';

    const reporter =
      new ConsoleReporter({
        showColors: false,
        print: (...args) => {
          messages.push(
            args.join(''),
          );
        },
      });

    reporter.jasmineStarted({
      totalTime: 0,
    });

    reporter.jasmineDone({
      overallStatus: 'passed',
      failedExpectations: [{
        message,
        globalErrorType:
          'unhandledRejection',
      }],
      totalTime: 0,
    });

    const output = messages.join('');
    const detailStart = output.indexOf('GLOBAL ERRORS');
    const summaryStart = output.indexOf('TEST SUMMARY');
    expect(detailStart).toBeGreaterThanOrEqual(0);
    expect(summaryStart).toBeGreaterThan(detailStart);
    const details = output.slice(detailStart, summaryStart).split('\n')
      .map(line => /^\| (.*) \|$/.exec(line)?.[1] ?? '');
    expect(details.map(line => line.trim()).filter(Boolean).join(' '))
      .toContain(message.replace(/\n/g, ' '));
    const start = details.find(line => line.includes('This test suite')) ?? '';
    const continuation = details.find(line => line.includes('It is a placeholder')) ?? '';
    expect(continuation.indexOf('It is a placeholder')).toBe(start.indexOf('This test suite'));
    expect(output.slice(summaryStart)).toContain('1 global error');
  });

  it('lists pending specs with their reasons and prints the final status', () => {
    const messages: string[] = [];
    const pendingName = `sample awaits a fixture ${'with a long description '.repeat(12)}at the end`;
    const pendingReason = `Waiting for fixture data ${'from a dependent service '.repeat(12)}to arrive`;
    const reporter = new ConsoleReporter({
      showColors: false,
      print: (...args) => messages.push(args.join('')),
    });

    reporter.jasmineStarted({ totalSpecsDefined: 2 });
    reporter.specDone({
      id: 'spec1',
      description: 'passes',
      fullName: 'sample passes',
      status: 'passed',
    });
    reporter.specDone({
      id: 'spec2',
      description: 'awaits a fixture',
      fullName: pendingName,
      status: 'pending',
      pendingReason,
    });
    reporter.jasmineDone({ overallStatus: 'passed', totalTime: 10 });

    const output = messages.join('');
    const panel = messages.find(message => message.includes('SKIPPED SPECS')) ?? '';
    expect(panel).toContain('TEST SUMMARY');
    const detailText = panel.replace(/[|\s]/g, '');
    expect(detailText).toContain(pendingName.replace(/\s/g, ''));
    expect(detailText).toContain(pendingReason.replace(/\s/g, ''));
    const rows = panel.split('\n').map(row => /^\| (.*) \|$/.exec(row)?.[1] ?? '');
    const titleRow = rows.findIndex(row => row.includes('sample awaits a fixture'));
    const reasonRow = rows.findIndex(row => row.includes('Waiting for fixture data'));
    const titleIndent = rows[titleRow + 1].search(/\S/);
    expect(titleIndent).toBe(2);
    expect(rows[reasonRow].search(/\S/)).toBe(titleIndent);
    expect(rows[reasonRow + 1].search(/\S/)).toBe(titleIndent);
    expect(output).toContain('TEST SUMMARY');
    expect(output).not.toContain('ALL TESTS PASSED');
  });

  it('lists skipped specs with their reasons in the console', () => {
    const messages: string[] = [];
    const reporter = new ConsoleReporter({
      showColors: false,
      print: (...args) => messages.push(args.join('')),
    });

    reporter.jasmineStarted({ totalSpecsDefined: 2 });
    reporter.specDone({
      id: 'spec1',
      description: 'first',
      fullName: 'suite first pending',
      status: 'pending',
      pendingReason: 'Waiting for fixture data',
    });
    reporter.specDone({
      id: 'spec2',
      description: 'second',
      fullName: 'suite second pending',
      status: 'pending',
      pendingReason: 'Waiting for fixture data',
    });
    reporter.jasmineDone({ overallStatus: 'passed', totalTime: 10 });

    const output = messages.join('');
    expect(output).toContain('SKIPPED SPECS');
    expect(output).toContain('suite first pending');
    expect(output).toContain('suite second pending');
    expect(output).toContain('Waiting for fixture data');
  });

  it('keeps environment facts on one line in narrow terminals', () => {
    const originalColumns = Object.getOwnPropertyDescriptor(process.stdout, 'columns');
    Object.defineProperty(process.stdout, 'columns', { value: 50, configurable: true });
    try {
      const messages: string[] = [];
      const reporter = new ConsoleReporter({
        showColors: false,
        print: (...args) => messages.push(args.join('')),
      });
      reporter.jasmineStarted({ totalSpecsDefined: 1 });
      reporter.specDone({
        id: 'spec1',
        description: 'passes',
        fullName: 'suite passes',
        status: 'passed',
      });
      reporter.jasmineDone({ overallStatus: 'passed', totalTime: 10 });

      const nodeRow = messages
        .join('')
        .split('\n')
        .find((line) => line.includes('Node.js'));
      expect(nodeRow).toBeDefined();
      expect(nodeRow).toContain(process.version);
    } finally {
      if (originalColumns) Object.defineProperty(process.stdout, 'columns', originalColumns);
      else delete (process.stdout as { columns?: number }).columns;
    }
  });

  it('spreads paired environment columns across the panel with right-aligned values', () => {
    const messages: string[] = [];
    const reporter = new ConsoleReporter({
      showColors: false,
      print: (...args) => messages.push(args.join('')),
    });
    reporter.jasmineStarted({ totalSpecsDefined: 1 });
    reporter.specDone({
      id: 'spec1',
      description: 'passes',
      fullName: 'suite passes',
      status: 'passed',
    });
    reporter.jasmineDone({ overallStatus: 'passed', totalTime: 10 });

    const rows = messages
      .join('')
      .split('\n')
      .filter((line) => /^\| (Testify|Jasmine|Architecture|Uptime)\b/.test(line));
    expect(rows).toHaveSize(4);
    for (const row of rows) {
      // The right-hand value reaches the panel border.
      expect(row[row.length - 3]).not.toBe(' ');
    }
    const nodeVersionRow = rows[0]!;
    expect(nodeVersionRow).toContain(process.version);
    expect(nodeVersionRow).toContain(`Node.js`);
  });

  it('links the summary to the active result cache file', () => {
    const resultCachePath = path.resolve('.testify-result-cache-2026-12-29_07-24-37-634.json');
    setResultCacheDisplayPath(resultCachePath);
    try {
      const messages: string[] = [];
      const reporter = new ConsoleReporter({
        showColors: false,
        print: (...args) => messages.push(args.join('')),
      });

      reporter.jasmineStarted({ totalSpecsDefined: 1 });
      reporter.specDone({
        id: 'spec1',
        description: 'passes',
        fullName: 'suite passes',
        status: 'passed',
        duration: 12,
      });
      reporter.jasmineDone({ overallStatus: 'passed', totalTime: 10 });

      expect(messages.join('')).toContain('Log: .testify-result-cache-2026-12-29_07-24-37-634.json');
    } finally {
      setResultCacheDisplayPath(null);
    }
  });

  it('shows the skipped summary before failures in the result table', () => {
    const messages: string[] = [];
    const reporter = new ConsoleReporter({
      showColors: false,
      print: (...args) => messages.push(args.join('')),
    });

    reporter.jasmineStarted({ totalSpecsDefined: 2 });
    reporter.specDone({
      id: 'failed',
      description: 'fails',
      fullName: 'suite fails',
      status: 'failed',
      failedExpectations: [{ message: 'boom', stack: 'Error: boom' }],
    });
    reporter.specDone({
      id: 'pending',
      description: 'skipped',
      fullName: 'suite skipped',
      status: 'pending',
      pendingReason: 'Temporarily disabled with xdescribe',
    });
    reporter.jasmineDone({ overallStatus: 'failed', totalTime: 1 });

    const output = messages.join('');
    const skipped = output.indexOf('SKIPPED SPECS');
    const failures = output.indexOf('FAILURES');
    expect(skipped).toBeGreaterThanOrEqual(0);
    expect(failures).toBeGreaterThanOrEqual(0);
    expect(skipped).toBeLessThan(failures);
  });

  it('reports nested afterAll failures delivered via suiteDone', () => {
    const messages: string[] = [];

    const reporter =
      new ConsoleReporter({
        showColors: false,
        print: (...args) => {
          messages.push(
            args.join(''),
          );
        },
      });

    reporter.jasmineStarted({
      totalTime: 0,
    });

    reporter.suiteStarted({
      id: 'suite1',
      description: 'outer',
      fullName: 'outer suite',
    });

    reporter.specDone({
      id: 'spec1',
      description: 'one',
      fullName: 'outer suite one',
      status: 'passed',
    });

    // jasmine-core reports nested afterAll failures only through suiteDone().
    reporter.suiteDone({
      id: 'suite1',
      description: 'outer',
      fullName: 'outer suite',
      failedExpectations: [{
        message: 'Error: afterAll boom',
        globalErrorType: 'afterAll',
      }],
    });

    reporter.jasmineDone({
      overallStatus: 'passed',
      failedExpectations: [],
      totalTime: 0,
    });

    expect(reporter.getFailureCount()).toBe(1);
    const output = messages.join('');
    expect(output).toContain('GLOBAL ERRORS');
    expect(output).toContain('1. outer suite');
    expect(output).toContain('Error: afterAll boom');
    expect(output).not.toContain('outer suite: Error:');
  });

  it('reports run facts, pass rate, slowest spec and a final recap', () => {
    const messages: string[] = [];

    const reporter =
      new ConsoleReporter({
        showColors: false,
        print: (...args) => {
          messages.push(
            args.join(''),
          );
        },
      });

    reporter.jasmineStarted({
      totalTime: 0,
    });

    reporter.specStarted({
      id: 'spec1',
      description: 'passes',
      fullName: 'suite passes',
    });

    reporter.specDone({
      id: 'spec1',
      status: 'passed',
      fullName: 'suite passes',
      duration: 120,
    });

    reporter.specStarted({
      id: 'spec2',
      description: 'fails',
      fullName: 'suite fails',
    });

    reporter.specDone({
      id: 'spec2',
      status: 'failed',
      fullName: 'suite fails',
      duration: 30,
      failedExpectations: [{
        message: 'Expected 1 to be 2.',
      }],
    });

    reporter.jasmineDone({
      overallStatus: 'failed',
      totalTime: 2000,
    });

    const rendered =
      messages.join('');

    expect(rendered)
      .toContain(
        'started at',
      );

    expect(rendered)
      .toContain(
        'pass rate: 50%',
      );

    expect(rendered)
      .toContain(
        '1.0 specs/s',
      );

    expect(rendered)
      .toContain(
        'slowest: suite passes (120ms)',
      );

    expect(rendered)
      .toMatch(
        /1 passed\s+[•*]\s+1 failed/,
      );

    expect(rendered)
      .toContain(
        'finished in 2s',
      );
  });

  it('uses an ASCII asterisk as the separator in ANSI mode', () => {
    const messages: string[] = [];
    const originalNoEmoji = process.env.NO_EMOJI;
    const originalNoColor = process.env.NO_COLOR;
    setAnsiMode();

    try {
      const reporter = new ConsoleReporter({
        showColors: false,
        print: (...args) => messages.push(args.join('')),
      });

      reporter.jasmineStarted({ totalTime: 0 });
      reporter.specStarted({
        id: 'passing-spec',
        description: 'passing spec',
        fullName: 'passing spec',
      });
      reporter.specDone({
        id: 'passing-spec',
        status: 'passed',
        fullName: 'passing spec',
        duration: 10,
      });
      reporter.specStarted({
        id: 'failing-spec',
        description: 'failing spec',
        fullName: 'failing spec',
      });
      reporter.specDone({
        id: 'failing-spec',
        status: 'failed',
        fullName: 'failing spec',
        duration: 10,
        failedExpectations: [{ message: 'Expected true to be false.' }],
      });
      reporter.jasmineDone({ overallStatus: 'failed', totalTime: 20 });

      expect(messages.join('')).toContain('1 passed * 1 failed');
    } finally {
      setAnsiMode(false);
      if (originalNoEmoji === undefined) delete process.env.NO_EMOJI;
      else process.env.NO_EMOJI = originalNoEmoji;
      if (originalNoColor === undefined) delete process.env.NO_COLOR;
      else process.env.NO_COLOR = originalNoColor;
    }
  });

  it('keeps one space between ANSI-mode result markers and the right border', () => {
    const messages: string[] = [];
    const originalNoEmoji = process.env.NO_EMOJI;
    const originalNoColor = process.env.NO_COLOR;
    const originalColumns = process.stdout.columns;
    Object.defineProperty(process.stdout, 'columns', { value: 80, configurable: true });
    setAnsiMode();

    try {
      const reporter = new ConsoleReporter({
        showColors: false,
        print: (...args) => messages.push(args.join('')),
      });
      reporter.setCatalog({
        suites: [{ id: 'suite1', description: 'sample suite', fullName: 'sample suite' }],
        specs: [{ id: 'spec1', description: 'passes', fullName: 'sample suite passes', suiteId: 'suite1' }],
      });
      reporter.jasmineStarted({ totalSpecsDefined: 1 });
      reporter.suiteStarted({ id: 'suite1', description: 'sample suite', fullName: 'sample suite' });
      reporter.specStarted({ id: 'spec1', description: 'passes', fullName: 'sample suite passes' });
      reporter.specDone({ id: 'spec1', status: 'passed', fullName: 'sample suite passes', duration: 1 });
      reporter.suiteDone({ id: 'suite1', description: 'sample suite', failedExpectations: [] });
      reporter.jasmineDone({ overallStatus: 'passed', totalTime: 5 });

      const markerLine = messages.join('').split('\n')
        .find((line) => line.includes('sample suite') && line.includes('1 spec')) ?? '';
      expect(markerLine).toMatch(/\S \|$/);
      expect(markerLine).not.toMatch(/\S {2,}\|$/);
    } finally {
      setAnsiMode(false);
      if (originalNoEmoji === undefined) delete process.env.NO_EMOJI;
      else process.env.NO_EMOJI = originalNoEmoji;
      if (originalNoColor === undefined) delete process.env.NO_COLOR;
      else process.env.NO_COLOR = originalNoColor;
      Object.defineProperty(process.stdout, 'columns', { value: originalColumns, configurable: true });
    }
  });

  it('labels Jasmine pending specs as skipped in report output', () => {
    const messages: string[] = [];
    const reporter = new ConsoleReporter({
      showColors: false,
      print: (...args) => messages.push(args.join('')),
    });

    reporter.jasmineStarted({ totalTime: 0 });
    reporter.specStarted({
      id: 'skipped-spec',
      description: 'skipped spec',
      fullName: 'skipped spec',
    });
    reporter.specDone({
      id: 'skipped-spec',
      status: 'pending',
      fullName: 'skipped spec',
      pendingReason: 'Not applicable to this environment.',
    });
    reporter.jasmineDone({ overallStatus: 'passed', totalTime: 1 });

    const rendered = messages.join('');
    expect(rendered).toContain('1 skipped');
    expect(rendered).not.toContain('1 pending');
    expect(rendered).not.toContain('1 excluded');
    expect(rendered).not.toContain('[skipped]');
  });

  it('names and classifies a Jasmine-disabled spec in the final summary', () => {
    const messages: string[] = [];
    const reporter = new ConsoleReporter({
      showColors: false,
      print: (...args) => messages.push(args.join('')),
    });

    reporter.jasmineStarted({ totalTime: 0 });
    reporter.specStarted({
      id: 'disabled-spec',
      description: 'is disabled',
      fullName: 'focused suite is disabled',
    });
    reporter.specDone({
      id: 'disabled-spec',
      status: 'disabled',
      fullName: 'focused suite is disabled',
    });
    reporter.jasmineDone({ overallStatus: 'incomplete', totalTime: 1 });

    const rendered = messages.join('');
    expect(rendered).toContain('1 disabled');
    expect(rendered).toContain('TESTS INCOMPLETE');
    expect(rendered).not.toContain('[disabled] focused suite is disabled');
    const incompleteLine = rendered.split('\n').find(line => line.includes('TESTS INCOMPLETE')) ?? '';
    expect(incompleteLine.startsWith('| ')).toBeTrue();
  });

  it('preserves long failures and stack frames inside the results panel', () => {
    const originalColumns = Object.getOwnPropertyDescriptor(process.stdout, 'columns');
    const originalForceColor = process.env.FORCE_COLOR;
    const originalNoColor = process.env.NO_COLOR;
    Object.defineProperty(process.stdout, 'columns', { value: 60, configurable: true });
    process.env.FORCE_COLOR = '1';
    delete process.env.NO_COLOR;

    try {
      const chunks: string[] = [];
      const reporter = new ConsoleReporter({ showColors: true, print: text => chunks.push(text) });
      const name = 'flattening emission lifetimes concat includes an unusually long specification name';
      const message = 'Expected undefined to equal <jasmine.objectContaining({ emission: 1, durationMs: 25, outcome: "cancel", output: "the assertion message ends here" })>.';
      const bannerError = 'Error: Not implemented functionality. Check the output';
      const longComparison = `Expected '${'actual value '.repeat(90)}\nfinal line of actual value' to equal 'expected value'.`;
      const stack = 'at UserContext.<anonymous> (C:/projects/streamix/dist/.vite-jasmine-build/emission-lifetimes-ab2e86c0.spec.mjs:165:20)';
      reporter.jasmineStarted({ totalSpecsDefined: 1 });
      reporter.specDone({
        id: 'spec1',
        fullName: name,
        status: 'failed',
        failedExpectations: [{ message, stack }, { message: bannerError }, { message: longComparison }],
      });

      reporter.jasmineDone({ overallStatus: 'failed', totalTime: 10 });

      const output = chunks.find(chunk => chunk.includes('FAILURES'))?.replace(ANSI_FULL_REGEX, '') ?? '';
      expect(output).toContain('TEST SUMMARY');
      const rows = output.split('\n').map(row => /│ (.*) │/.exec(row)?.[1] ?? '');
      const content = rows.join('').replace(/\s/g, '');
      for (const expected of [name, message, stack, bannerError, longComparison]) {
        expect(content).toContain(expected.replace(/\s/g, ''));
      }
      const firstMessageRow = rows.find(row => row.includes("Expected 'actual value")) ?? '';
      const explicitContinuation = rows.find(row => row.includes('final line of actual value')) ?? '';
      const titleRow = rows.findIndex(row => row.includes('flattening emission lifetimes'));
      const titleIndent = rows[titleRow + 1].search(/\S/);
      expect(titleIndent).toBe(2);
      expect(firstMessageRow.search(/\S/)).toBe(titleIndent);
      expect(rows.find(row => row.includes('at UserContext'))?.search(/\S/)).toBe(titleIndent);
      const messageColumn = firstMessageRow.indexOf('Expected');
      expect(messageColumn).toBeGreaterThan(0);
      expect(explicitContinuation.indexOf('final line of actual value')).toBe(messageColumn);
    } finally {
      if (originalColumns) Object.defineProperty(process.stdout, 'columns', originalColumns);
      else Reflect.deleteProperty(process.stdout, 'columns');
      if (originalForceColor === undefined) delete process.env.FORCE_COLOR;
      else process.env.FORCE_COLOR = originalForceColor;
      if (originalNoColor === undefined) delete process.env.NO_COLOR;
      else process.env.NO_COLOR = originalNoColor;
    }
  });

  it('keeps execution dots on the live result row at the panel body width', () => {
    const originalColumns = process.stdout.columns;
    const originalForceColor = process.env.FORCE_COLOR;
    const originalNoColor = process.env.NO_COLOR;
    // Pin the terminal width so the row budget is deterministic, and force
    // color so renderTerminalPanel takes Ink's wrapping path under test.
    Object.defineProperty(process.stdout, 'columns', { value: 80, configurable: true });
    process.env.FORCE_COLOR = '1';
    delete process.env.NO_COLOR;

    try {
      const reporter = new ConsoleReporter({ showColors: true, print: () => {} });
      const catalog = {
        suites: [{ id: 'suite-nested', description: 'nested suite', fullName: 'nested suite' }],
        specs: [
          { id: 'nested-one', description: 'one', fullName: 'nested suite one', suiteId: 'suite-nested' },
          { id: 'nested-two', description: 'two', fullName: 'nested suite two', suiteId: 'suite-nested' },
        ],
      };

      reporter.setCatalog(catalog);
      reporter.jasmineStarted({
        totalSpecsDefined: catalog.specs.length,
        order: { random: false },
      });
      reporter.suiteStarted(catalog.suites[0]);
      for (const spec of catalog.specs) {
        reporter.specStarted(spec);
        reporter.specDone({ ...spec, status: 'passed', duration: 1 });
      }

      const internal = reporter as any;
      const line = internal.getResultSuiteLine(internal.suiteById.get('suite-nested'));
      const row = internal.renderResultTableRow(line).replace(ANSI_FULL_REGEX, '');

      // The glyph column is right-aligned: a row wider than the panel body
      // wraps, and the live table only reads frame[3] back, so wrapped
      // execution dots disappeared from the TEST RESULTS table entirely.
      expect(row).toContain('2 specs');
      expect(row).toContain(`${SYMBOLS.passed}${SYMBOLS.passed}`);
      expect(renderTerminalPanel(' ', [' ', line], 'green', true).split('\n')).toHaveSize(5);
    } finally {
      Object.defineProperty(process.stdout, 'columns', { value: originalColumns, configurable: true });
      if (originalForceColor === undefined) delete process.env.FORCE_COLOR;
      else process.env.FORCE_COLOR = originalForceColor;
      if (originalNoColor === undefined) delete process.env.NO_COLOR;
      else process.env.NO_COLOR = originalNoColor;
    }
  });

  it('ignores catalog specs Jasmine never executed in the summary counts', () => {
    const messages: string[] = [];
    const reporter = new ConsoleReporter({
      showColors: false,
      print: (...args) => messages.push(args.join('')),
    });

    reporter.setCatalog({
      suites: [{ id: 'suite1', description: 'suite', fullName: 'suite' }],
      specs: [
        { id: 'spec1', description: 'runs', fullName: 'suite runs', suiteId: 'suite1' },
        { id: 'spec2', description: 'never runs', fullName: 'suite never runs', suiteId: 'suite1' },
        { id: 'spec3', description: 'filtered out', fullName: 'suite filtered out', suiteId: 'suite1' },
      ],
    });
    reporter.jasmineStarted({ totalSpecsDefined: 3 });
    reporter.specStarted({ id: 'spec1', description: 'runs', fullName: 'suite runs' });
    reporter.specDone({ id: 'spec1', description: 'runs', fullName: 'suite runs', status: 'passed', duration: 5 });
    reporter.specDone({ id: 'spec3', description: 'filtered out', fullName: 'suite filtered out', status: 'excluded' });
    reporter.jasmineDone({ overallStatus: 'passed', totalTime: 1 });

    const rendered = messages.join('');
    expect(rendered).toContain('1 passed');
    expect(rendered).toContain('pass rate: 100%');
    expect(rendered).not.toContain('skipped');
    expect(rendered).not.toContain('excluded');
    expect(rendered).not.toContain('suite never runs');
    expect(rendered).not.toContain('suite filtered out');
    expect(rendered).not.toContain('[skipped]');
    expect(rendered).not.toContain('[excluded]');
  });

  it('keeps the result-cache log link on one line inside the frame', () => {
    const originalColumns = Object.getOwnPropertyDescriptor(process.stdout, 'columns');
    const originalForceColor = process.env.FORCE_COLOR;
    const originalNoColor = process.env.NO_COLOR;
    Object.defineProperty(process.stdout, 'columns', { value: 60, configurable: true });
    process.env.FORCE_COLOR = '1';
    delete process.env.NO_COLOR;
    const resultCachePath = path.resolve(
      'dist/.vite-jasmine-build/.testify-result-cache-2026-12-29_07-24-37-634.json',
    );
    setResultCacheDisplayPath(resultCachePath);

    try {
      const messages: string[] = [];
      const reporter = new ConsoleReporter({
        showColors: true,
        print: (...args) => messages.push(args.join('')),
      });

      reporter.jasmineStarted({ totalSpecsDefined: 1 });
      reporter.specDone({
        id: 'spec1',
        description: 'passes',
        fullName: 'suite passes',
        status: 'passed',
        duration: 12,
      });
      reporter.jasmineDone({ overallStatus: 'passed', totalTime: 10 });

      const output = messages.join('');
      expect(output).toContain('\x1b]8;;file://');
      const plain = output.replace(ANSI_FULL_REGEX, '');
      const logLines = plain.split('\n').filter(line => line.includes('Log:'));
      expect(logLines).toHaveSize(1);
      expect(logLines[0]).toContain('.json');
      expect(logLines[0]).toMatch(/│$/);
    } finally {
      setResultCacheDisplayPath(null);
      if (originalColumns) Object.defineProperty(process.stdout, 'columns', originalColumns);
      else Reflect.deleteProperty(process.stdout, 'columns');
      if (originalForceColor === undefined) delete process.env.FORCE_COLOR;
      else process.env.FORCE_COLOR = originalForceColor;
      if (originalNoColor === undefined) delete process.env.NO_COLOR;
      else process.env.NO_COLOR = originalNoColor;
    }
  });

});
// Process-level failures are captured outside Jasmine and merged only when the
// run completes, so they cannot overwrite the live TEST RESULTS surface.
describe('ConsoleReporter deferred process failures', () => {
  it('renders an externally captured uncaught exception after the test run', () => {
    const messages: string[] = [];
    const reporter = new ConsoleReporter({
      showColors: false,
      print: (...args) => {
        messages.push(args.join(''));
      },
    });

    reporter.jasmineStarted({
      totalTime: 0,
    });

    reporter.recordGlobalFailure({
      globalErrorType: 'uncaughtException',
      message: 'background callback exploded',
      stack: 'Error: background callback exploded\n    at fixture.ts:10:3',
    });

    const result: any = {
      overallStatus: 'passed',
      failedExpectations: [],
      totalTime: 0,
    };

    reporter.jasmineDone(result);

    const rendered = messages.join('');
    expect(result.overallStatus).toBe('failed');
    expect(result.failedExpectations).toHaveSize(1);
    expect(rendered).toContain('GLOBAL ERRORS');
    expect(rendered).toContain('uncaughtException');
    expect(rendered).toContain('background callback exploded');
  });
});
