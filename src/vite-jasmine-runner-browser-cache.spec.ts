import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXIT_CODES } from './exit-codes';
import { logger } from './logger';
import { ViteJasmineRunner } from './vite-jasmine-runner';

describe('ViteJasmineRunner browser result cache fast path', () => {
  it('replays fully cached browser specs without preparing the browser', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-browser-cache-'));
    const previousCwd = process.cwd();
    const srcDir = path.join(directory, 'src');
    const outDir = path.join(directory, 'out');

    spyOn(logger, 'error');
    spyOn(logger, 'warn');
    spyOn(logger, 'println');
    spyOn(logger, 'printlnRaw');
    spyOn(logger, 'preparationStep');
    spyOn(logger, 'preparationComplete');
    spyOn(logger, 'preparationStart');
    spyOn(logger, 'preparationPlan');
    spyOn(logger, 'preparationContextLabel');
    spyOn(logger, 'flushPreparation');

    try {
      fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify({ type: 'module' }));
      fs.mkdirSync(srcDir);
      fs.writeFileSync(
        path.join(srcDir, 'value.ts'),
        'export const value = 1;\n',
        'utf8',
      );
      fs.writeFileSync(
        path.join(srcDir, 'value.spec.ts'),
        "import { value } from './value';\ndescribe('value', () => { it('is one', () => { expect(value).toBe(1); }); });\n",
        'utf8',
      );
      fs.writeFileSync(
        path.join(srcDir, 'other.spec.ts'),
        "import { value } from './value';\ndescribe('other', () => { it('is one', () => { expect(value).toBe(1); }); });\n",
        'utf8',
      );
      process.chdir(directory);

      const createRunner = () =>
        new ViteJasmineRunner({
          browser: 'chrome',
          headless: true,
          outDir,
          srcDirs: [srcDir],
          testDirs: [srcDir],
          preserveOutputs: false,
        } as any);

      const seeded = createRunner();
      await seeded.preprocess();
      // Both files reuse Jasmine's local ids (`spec0`, `suite1`), so replay
      // must namespace them per file to keep the catalog counts correct.
      (seeded as any).persistCollectedResultCache({
        'src/value.spec.ts': [
          {
            id: 'spec0',
            description: 'is one',
            fullName: 'value is one',
            parentSuiteId: 'suite1',
            status: 'passed',
            duration: 5,
            failedExpectations: [],
          },
        ],
        'src/other.spec.ts': [
          {
            id: 'spec0',
            description: 'is one',
            fullName: 'other is one',
            parentSuiteId: 'suite1',
            status: 'passed',
            duration: 7,
            failedExpectations: [],
          },
        ],
      });

      const runner = createRunner();
      const prepareBrowserSpy = spyOn<any>(runner, 'prepareBrowser').and.callFake(() => {
        throw new Error('browser preparation must not run for a fully cached run');
      });
      const browserCheckSpy = spyOn<any>((runner as any).browserManager, 'checkBrowser').and.callFake(async () => {
        throw new Error('browser check must not run for a fully cached run');
      });

      const exitCode = await runner.start();

      expect(exitCode).toBe(EXIT_CODES.SUCCESS);
      expect(prepareBrowserSpy).not.toHaveBeenCalled();
      expect(browserCheckSpy).not.toHaveBeenCalled();
      const reporter = (runner as any).consoleReporter;
      expect(reporter.hasCompletedRun()).toBeTrue();
      expect(reporter.executableSpecCount).toBe(2);
      expect(reporter.skippedSpecs.length).toBe(0);
    } finally {
      process.chdir(previousCwd);
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });

  it('keeps the cached failure exit code and skipped statuses when replaying', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-browser-cache-fail-'));
    const previousCwd = process.cwd();
    const srcDir = path.join(directory, 'src');
    const outDir = path.join(directory, 'out');

    spyOn(logger, 'error');
    spyOn(logger, 'warn');
    spyOn(logger, 'println');
    spyOn(logger, 'printlnRaw');
    spyOn(logger, 'preparationStep');
    spyOn(logger, 'preparationComplete');
    spyOn(logger, 'preparationStart');
    spyOn(logger, 'preparationPlan');
    spyOn(logger, 'preparationContextLabel');
    spyOn(logger, 'flushPreparation');

    try {
      fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify({ type: 'module' }));
      fs.mkdirSync(srcDir);
      fs.writeFileSync(path.join(srcDir, 'value.ts'), 'export const value = 1;\n', 'utf8');
      fs.writeFileSync(
        path.join(srcDir, 'value.spec.ts'),
        "import { value } from './value';\ndescribe('value', () => { it('is one', () => { expect(value).toBe(1); }); });\n",
        'utf8',
      );
      process.chdir(directory);

      const createRunner = () =>
        new ViteJasmineRunner({
          browser: 'chrome',
          headless: true,
          outDir,
          srcDirs: [srcDir],
          testDirs: [srcDir],
          preserveOutputs: false,
        } as any);

      const seeded = createRunner();
      await seeded.preprocess();
      (seeded as any).persistCollectedResultCache({
        'src/value.spec.ts': [
          {
            id: 'spec0',
            description: 'is one',
            fullName: 'value is one',
            parentSuiteId: 'suite1',
            status: 'failed',
            duration: 3,
            failedExpectations: [{ message: 'cached failure' }],
          },
          {
            id: 'spec1',
            description: 'is skipped',
            fullName: 'value is skipped',
            parentSuiteId: 'suite1',
            status: 'pending',
            pendingReason: 'pending reason',
            duration: 0,
            failedExpectations: [],
          },
        ],
      });

      const runner = createRunner();
      spyOn<any>(runner, 'prepareBrowser').and.callFake(() => {
        throw new Error('browser preparation must not run for a fully cached run');
      });

      const exitCode = await runner.start();

      expect(exitCode).toBe(EXIT_CODES.TEST_FAILURES);
      const reporter = (runner as any).consoleReporter;
      expect(reporter.hasCompletedRun()).toBeTrue();
      expect(reporter.failureCount).toBe(1);
      expect(reporter.skippedSpecs.length).toBe(1);
    } finally {
      process.chdir(previousCwd);
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });

  it('invalidates only specs whose dependency closure changed in the dependency cache', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-browser-cache-invalidate-'));
    const previousCwd = process.cwd();
    const srcDir = path.join(directory, 'src');
    const outDir = path.join(directory, 'out');

    spyOn(logger, 'error');
    spyOn(logger, 'warn');
    spyOn(logger, 'println');
    spyOn(logger, 'printlnRaw');
    spyOn(logger, 'preparationStep');
    spyOn(logger, 'preparationComplete');
    spyOn(logger, 'preparationStart');
    spyOn(logger, 'preparationPlan');
    spyOn(logger, 'preparationContextLabel');
    spyOn(logger, 'flushPreparation');

    try {
      fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify({ type: 'module' }));
      fs.mkdirSync(srcDir);
      const sharedFile = path.join(srcDir, 'shared.ts');
      const otherFile = path.join(srcDir, 'other.ts');
      fs.writeFileSync(sharedFile, 'export const value = 1;\n', 'utf8');
      fs.writeFileSync(otherFile, 'export const other = 1;\n', 'utf8');
      fs.writeFileSync(
        path.join(srcDir, 'shared.spec.ts'),
        "import { value } from './shared';\ndescribe('shared', () => { void value; });\n",
        'utf8',
      );
      fs.writeFileSync(
        path.join(srcDir, 'other.spec.ts'),
        "import { other } from './other';\ndescribe('other', () => { void other; });\n",
        'utf8',
      );
      process.chdir(directory);

      const createRunner = () =>
        new ViteJasmineRunner({
          browser: 'chrome',
          headless: true,
          outDir,
          srcDirs: [srcDir],
          testDirs: [srcDir],
          preserveOutputs: false,
        } as any);

      const seeded = createRunner();
      await seeded.preprocess();
      (seeded as any).persistCollectedResultCache({
        'src/shared.spec.ts': [
          {
            id: 'spec0',
            description: 'shared',
            fullName: 'shared',
            parentSuiteId: 'suite1',
            status: 'passed',
            duration: 2,
            failedExpectations: [],
          },
        ],
        'src/other.spec.ts': [
          {
            id: 'spec0',
            description: 'other',
            fullName: 'other',
            parentSuiteId: 'suite1',
            status: 'passed',
            duration: 2,
            failedExpectations: [],
          },
        ],
      });

      fs.writeFileSync(sharedFile, 'export const value = 2;\n', 'utf8');
      const runner = createRunner();
      await runner.preprocess();
      expect((runner as any).cachedBrowserRunResults).toBeNull();
      const cachedResults = (runner as any).browserCachedSpecResults as Array<{ description: string }>;
      expect(cachedResults).toHaveSize(1);
      expect(cachedResults[0].description).toBe('other');
    } finally {
      process.chdir(previousCwd);
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });

  it('replays fully cached Node specs without starting the Node runner', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-node-cache-fast-'));
    const previousCwd = process.cwd();
    const srcDir = path.join(directory, 'src');
    const outDir = path.join(directory, 'out');

    spyOn(logger, 'error');
    spyOn(logger, 'warn');
    spyOn(logger, 'println');
    spyOn(logger, 'printlnRaw');
    spyOn(logger, 'preparationStep');
    spyOn(logger, 'preparationComplete');
    spyOn(logger, 'preparationStart');
    spyOn(logger, 'preparationPlan');
    spyOn(logger, 'preparationContextLabel');
    spyOn(logger, 'flushPreparation');

    try {
      fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify({ type: 'module' }));
      fs.mkdirSync(srcDir);
      fs.writeFileSync(path.join(srcDir, 'value.ts'), 'export const value = 1;\n', 'utf8');
      fs.writeFileSync(
        path.join(srcDir, 'value.spec.ts'),
        "import { value } from './value';\ndescribe('value', () => { it('is one', () => { expect(value).toBe(1); }); });\n",
        'utf8',
      );
      fs.writeFileSync(
        path.join(srcDir, 'helper.spec.ts'),
        'export const helper = true;\n',
        'utf8',
      );
      process.chdir(directory);

      const createRunner = () =>
        new ViteJasmineRunner({
          browser: 'node',
          headless: true,
          outDir,
          srcDirs: [srcDir],
          testDirs: [srcDir],
          preserveOutputs: false,
        } as any);

      const seeded = createRunner();
      await seeded.preprocess();
      expect(fs.existsSync(path.join(outDir, '.testify-dependency-cache.json'))).toBeTrue();
      (seeded as any).persistCollectedResultCache({
        'src/value.spec.ts': [
          {
            id: 'spec0',
            description: 'is one',
            fullName: 'value is one',
            parentSuiteId: 'suite1',
            status: 'passed',
            duration: 5,
            file: 'src/value.spec.ts',
            failedExpectations: [],
          },
        ],
      });

      const runner = createRunner();
      const nodeModeSpy = spyOn<any>(runner, 'runHeadlessNodeMode').and.callFake(() => {
        throw new Error('Node runner must not start for a fully cached run');
      });
      const persistSpy = spyOn<any>(runner, 'persistCollectedResultCache').and.callThrough();

      const exitCode = await runner.start();

      expect(exitCode).toBe(EXIT_CODES.SUCCESS);
      expect(nodeModeSpy).not.toHaveBeenCalled();
      expect(persistSpy).toHaveBeenCalled();
      const reporter = (runner as any).consoleReporter;
      expect(reporter.hasCompletedRun()).toBeTrue();
      expect(reporter.executableSpecCount).toBe(1);
    } finally {
      process.chdir(previousCwd);
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
});
