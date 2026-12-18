import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NodeCliExecution } from './node-cli-execution';
import { configurePreparationLog } from './preparation-log';

describe('Node CLI execution', () => {
  it('forwards reporter events while suppressing native and inherited terminal output', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'testify-child-output-'));
    const file = join(directory, 'runner.mjs');
    const logPath = join(directory, 'testify.log');
    configurePreparationLog(logPath);
    try {
      await writeFile(file, `
        import { writeSync } from 'node:fs';
        import { spawnSync } from 'node:child_process';
        export async function run(reporter) {
          reporter.jasmineStarted({ totalSpecsDefined: 1 });
          writeSync(1, 'native output\\n');
          const child = spawnSync(process.execPath, ['-e', 'process.stderr.write("inherited output\\\\n")'], { stdio: 'inherit' });
          if (child.status !== 0) throw child.error ?? new Error('Fixture subprocess failed');
          reporter.specDone({ id: 'spec', status: 'passed' });
          reporter.jasmineDone({ overallStatus: 'passed' });
          const specResults = Array.from({ length: 1024 }, (_, i) => ({
            id: String(i), description: String(i) + 'a'.repeat(1024), status: 'passed',
          }));
          return { specResults, total: 1024, passed: 1024, failed: 0, pending: 0 };
        }
      `);

      const stdout = spyOn(process.stdout, 'write').and.returnValue(true);
      const stderr = spyOn(process.stderr, 'write').and.returnValue(true);
      const reporter = {
        jasmineStarted: jasmine.createSpy('jasmineStarted'),
        specDone: jasmine.createSpy('specDone'),
        jasmineDone: jasmine.createSpy('jasmineDone'),
      };
      const execution = new NodeCliExecution();
      const { result } = await execution.run(file, reporter, { suppressConsoleLogs: true });
      expect(result.passed).toBe(1024);
      expect(result.specResults.length).toBe(1024);
      expect(reporter.jasmineStarted).toHaveBeenCalledBefore(reporter.specDone);
      expect(reporter.specDone).toHaveBeenCalledBefore(reporter.jasmineDone);
      expect(stdout).not.toHaveBeenCalled();
      expect(stderr).not.toHaveBeenCalled();
      const log = await readFile(logPath, 'utf8');
      expect(log).toContain('CONSOLE OUTPUT');
      expect(log).toContain('native output');
      expect(log).toContain('inherited output');
    } finally {
      configurePreparationLog(null);
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('relays child failures without duplicating the Error prefix', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'testify-child-failure-'));
    const file = join(directory, 'runner.mjs');
    try {
      await writeFile(file, `
        export async function run() {
          throw new Error('boom');
        }
      `);

      const execution = new NodeCliExecution();
      const failure = await execution.run(file, {}, { suppressConsoleLogs: true }).then(
        () => undefined,
        (error: Error) => error,
      );
      expect(failure).toBeInstanceOf(Error);
      expect(failure!.message).toBe('boom');
      expect(failure!.stack).toMatch(/^Error: boom\n/);
      expect(failure!.stack).not.toContain('Error: Error:');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
