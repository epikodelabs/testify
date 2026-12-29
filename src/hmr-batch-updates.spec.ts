import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HmrManager } from './hmr-manager';
import { getBrowserHmrClientScript } from './browser-hmr-client';
import { logger } from './logger';
import { norm } from './utils';

/**
 * A rebuild pass or directory removal must reach the browser as ONE batched
 * hmr:update message covering every affected artifact. The per-file emit loop
 * sent one WebSocket message (and one forwarded console log) per spec,
 * flooding the CLI whenever a shared source file changed.
 */
describe('HMR batched updates', () => {
  const managerSourcePath = path.resolve(process.cwd(), 'src/hmr-manager.ts');
  const builderSourcePath = path.resolve(process.cwd(), 'src/vite-config-builder.ts');
  const oldCwd = process.cwd();
  let tempRoot = '';

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-hmr-batch-'));
    fs.mkdirSync(path.join(tempRoot, 'src'), { recursive: true });
    fs.mkdirSync(path.join(tempRoot, 'tests', 'nested'), { recursive: true });
    process.chdir(tempRoot);
  });

  afterEach(() => {
    process.chdir(oldCwd);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  function createManager(
    getOutputName: (file: string) => string,
    dirs: { srcDirs?: string[]; testDirs?: string[] } = {},
  ): HmrManager {
    const config = {
      srcDirs: dirs.srcDirs ?? ['src'],
      testDirs: dirs.testDirs ?? ['tests'],
      outDir: path.join(tempRoot, 'out'),
    } as any;

    const discoveryStub = { getOutputName };

    const builderStub = {
      createPathAliases: () => ({}),
      removeFromInputMap: () => {},
      removeMultipleFromInputMap: () => {},
      createViteConfigForFiles: () => ({}),
    };

    return new HmrManager(
      discoveryStub as any,
      config,
      builderStub as any,
    );
  }

  it('emits one test-remove message for a whole removed directory of specs', async () => {
    const manager = createManager(
      (file: string) => path.basename(file).replace(/\.ts$/, '.mjs'),
    );
    const directory = path.join(tempRoot, 'tests', 'nested');
    (manager as any).allFiles = [
      norm(path.join(directory, 'a.spec.ts')),
      norm(path.join(directory, 'b.spec.ts')),
    ];
    const updates: any[] = [];
    manager.on('hmr:update', update => updates.push(update));

    await (manager as any).handleDirectoryRemove(directory);

    expect(updates.length).toBe(1);
    expect(updates[0].type).toBe('test-remove');
    expect(updates[0].paths).toEqual(['a.spec.mjs', 'b.spec.mjs']);
  });

  it('never sends compiled file content in an update', () => {
    const source = fs.readFileSync(managerSourcePath, 'utf8');

    expect(source).not.toContain('content,');
    expect(source).not.toContain('content?: string');
  });

  it('batches the rebuilt specs of one pass into a single emit', () => {
    const source = fs.readFileSync(managerSourcePath, 'utf8');

    expect(source).toContain('paths: updatedPaths');
  });

  it('normalizes batched and legacy single-path updates in the browser client', () => {
    const source = getBrowserHmrClientScript();

    expect(source).toContain('Array.isArray(update.paths)');
    expect(source).toContain('[update.path]');
  });

  it('logs one HMR panel per rebuild pass', async () => {
    const source = norm(path.join(tempRoot, 'src', 'shared.ts'));
    const spec = norm(path.join(tempRoot, 'tests', 'app.spec.ts'));
    fs.writeFileSync(source, 'export const value = 1;\n');
    fs.writeFileSync(spec, 'import { value } from "../src/shared";\n');
    fs.mkdirSync(path.join(tempRoot, 'out'), { recursive: true });
    fs.writeFileSync(path.join(tempRoot, 'out', 'app.spec.mjs'), '');

    const manager = createManager(() => 'app.spec.mjs');
    (manager as any).allFiles = [source, spec];
    (manager as any).dependencyGraph = new Map([
      [source, new Set<string>()],
      [spec, new Set<string>([source])],
    ]);
    (manager as any).reverseDependencyGraph = new Map([
      [source, new Set<string>([spec])],
    ]);
    (manager as any).viteBuild = async () => ({});
    (manager as any).rebuildQueue.add(spec);
    (manager as any).directChanges.add(spec);

    const stepSpy = spyOn(logger, 'preparationStep');
    const printlnSpy = spyOn(logger, 'println');

    await (manager as any).rebuildAll();

    const hmrCalls = stepSpy.calls
      .allArgs()
      .filter((args) => args[0] === 'HMR');
    expect(hmrCalls).toHaveSize(1);
    expect(hmrCalls[0][1]).toContain('Changed: ');
    expect(hmrCalls[0][1]).toContain('Vite rebuild completed');
    expect(hmrCalls[0][1]).toContain('Rebuild complete');
    expect(printlnSpy).not.toHaveBeenCalled();
  });

  it('does not log incremental-build status outside the HMR panel', () => {
    const source = fs.readFileSync(builderSourcePath, 'utf8');

    expect(source).not.toContain('incrementalBuild');
  });

  it('classifies files in every configured src/test dir, not just the first', () => {
    const manager = createManager(
      () => 'stub.spec.mjs',
      { srcDirs: ['src', 'lib'], testDirs: ['tests', 'integration'] },
    );

    const isTest = (file: string) => (manager as any).isTestFile(norm(path.join(tempRoot, file)));
    const isSource = (file: string) => (manager as any).isSourceFile(norm(path.join(tempRoot, file)));

    expect(isTest('integration/api.spec.ts')).toBeTrue();
    expect(isTest('tests/app.spec.ts')).toBeTrue();
    expect(isSource('lib/helper.ts')).toBeTrue();
    expect(isSource('src/main.ts')).toBeTrue();
    expect(isSource('integration/api.spec.ts')).toBeFalse();
    expect(isTest('lib/helper.ts')).toBeFalse();
  });

  it('detaches every path of one batched test-remove message', async () => {
    const source = getBrowserHmrClientScript();
    const topSuite = jasmine.createSpy('topSuite').and.returnValue({ children: [] });
    const browser = {
      // getCatalog must exist: the fallback createTestCatalogFromJasmineEnv
      // lives in a sibling browser script, not in this evaluated scope.
      jasmine: {
        getEnv: () => ({ topSuite }),
        getCatalog: () => ({ specs: [], suites: [] }),
      },
    };
    const client = new Function('window', source + '\nreturn window.HMRClient;')(browser); // NOSONAR - test evaluates generated browser source

    await client.handleMessage({
      type: 'hmr:update',
      data: {
        type: 'test-remove',
        paths: ['a.spec.mjs', 'b.spec.mjs'],
        timestamp: Date.now(),
      },
    });

    expect(topSuite).toHaveBeenCalledTimes(2);
  });
});
