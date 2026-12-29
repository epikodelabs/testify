import { spawn, type ChildProcess } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import type { ExecutionResult } from './execution-result';
import type { TestSelector } from './test-selection';
import type { ResultCacheReplayInput } from './result-cache';

const reporterEvents = [
  'setCatalog', 'jasmineStarted', 'suiteStarted', 'specStarted',
  'specDone', 'suiteDone', 'jasmineDone',
] as const;

const bootstrap = `
  const onMessage = async ({ runner, selector, coverage, suppressConsoleLogs, events, resultCacheEntries }) => {
    globalThis.__testifySuppressLogs = true;
    // A stray rejection or exception must not kill the child mid-run and
    // discard every result ("exited before completing"). Mirror the
    // in-process runner: record it as a global failure, finish the run, and
    // force the internal-error exit code on the result.
    const globalFailures = [];
    const recordGlobalFailure = (globalErrorType) => (error) => {
      globalFailures.push({
        globalErrorType,
        message: error instanceof Error ? (error.message || String(error)) : String(error),
        ...(error instanceof Error && error.stack ? { stack: error.stack } : {}),
      });
    };
    process.on('unhandledRejection', recordGlobalFailure('unhandledRejection'));
    process.on('uncaughtException', recordGlobalFailure('uncaughtException'));
    if (suppressConsoleLogs) {
      for (const method of ['log', 'info', 'debug', 'trace', 'warn', 'table']) console[method] = () => {};
    }
    const send = (message, callback) => {
      try { process.send(message, callback); }
      catch (serializationError) {
        // Jasmine can include arbitrary values in failed expectations; resend
        // a sanitized copy when structured serialization rejects the original.
        process.send(JSON.parse(JSON.stringify(message, (key, value) => {
          if (key === 'actual' || key === 'expected') return undefined;
          return typeof value === 'bigint' ? String(value) : value;
        })), callback);
      }
    };
    const sendCompletion = (message) => new Promise((resolve, reject) => {
      send(message, error => error ? reject(error) : resolve());
    });
    const reporter = Object.fromEntries(events.map(event => [event, (...args) => send({ event, args })]));
    try {
      const { run } = await import(runner);
      const result = await run(reporter, selector, resultCacheEntries);
      if (globalFailures.length > 0) {
        result.globalFailures = [...(result.globalFailures ?? []), ...globalFailures];
        // EXIT_CODES.INTERNAL_ERROR; the bootstrap cannot import modules.
        result.exitCode = 4;
      }
      await sendCompletion({ result, coverage: coverage ? globalThis.__coverage__ : undefined });
    } catch (error) {
      await sendCompletion({
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      });
    }
    await Promise.all([process.stdout, process.stderr].map(stream => new Promise(resolve => stream.write('', resolve))));
    process.once('disconnect', () => process.exit(0));
    process.disconnect();
  };
  process.once('message', onMessage);
`;

type ChildMessage =
  | { event: typeof reporterEvents[number]; args: unknown[] }
  | { result: ExecutionResult; coverage?: Record<string, unknown> }
  | { error: string; stack?: string };

/** The CLI owns the terminal. Native writes and inherited subprocess streams stay in these pipes. */
export class NodeCliExecution {
  private child?: ChildProcess;

  run(file: string, reporter: jasmine.CustomReporter, options: {
    selector?: TestSelector;
    coverage?: boolean;
    suppressConsoleLogs?: boolean;
    env?: NodeJS.ProcessEnv;
    resultCacheEntries?: ResultCacheReplayInput;
  }): Promise<{ result: ExecutionResult; coverage?: Record<string, unknown> }> {
    const child = spawn(process.execPath, [...process.execArgv, '--input-type=module', '--eval', bootstrap], {
      env: { ...process.env, ...options.env, NODE_ENV: 'test' },
      serialization: 'advanced',
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      windowsHide: true,
    });
    this.child = child;
    const output: Array<{ stream: NodeJS.WriteStream; chunk: Buffer }> = [];
    child.stdout!.on('data', (chunk: Buffer) => {
      if (!options.suppressConsoleLogs) output.push({ stream: process.stdout, chunk });
    });
    child.stderr!.on('data', (chunk: Buffer) => {
      output.push({ stream: process.stderr, chunk });
    });

    return new Promise((resolve, reject) => {
      let completion: Extract<ChildMessage, { result: ExecutionResult }> | undefined;
      let failure: Error | undefined;
      child.on('message', (message: ChildMessage) => {
        if ('result' in message) completion = message;
        else if ('error' in message) {
          failure = new Error(message.error);
          // Adopt the child's stack verbatim: rebuilding it from the stack
          // string would prefix a second "Error:".
          if (message.stack !== undefined) failure.stack = message.stack;
        }
        else {
          const callback = (reporter as Record<string, unknown>)[message.event];
          if (typeof callback === 'function') {
            try { callback.apply(reporter, message.args); }
            catch (error) {
              failure = error instanceof Error ? error : new Error(String(error));
              child.kill();
            }
          }
        }
      });
      child.on('error', error => { failure = error; });
      child.on('close', (code, signal) => {
        if (this.child === child) this.child = undefined;
        if (!options.suppressConsoleLogs || !completion) {
          for (const { stream, chunk } of output) stream.write(chunk);
        }
        if (failure) reject(failure);
        else if (completion && code === 0) resolve(completion);
        else reject(new Error(`Node test process exited before completing (${signal ?? code}).`));
      });
      child.send({
        runner: pathToFileURL(file).href,
        selector: options.selector,
        coverage: options.coverage,
        suppressConsoleLogs: options.suppressConsoleLogs,
        events: reporterEvents,
        resultCacheEntries: options.resultCacheEntries,
      }, error => {
        if (error) {
          failure = error;
          child.kill();
        }
      });
    });
  }

  stop(): void {
    this.child?.kill();
  }
}
