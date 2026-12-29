import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HmrManager } from './hmr-manager';
import { logger } from './logger';
import { norm } from './utils';

/**
 * Watcher events and identity structures (allFiles, the dependency graphs,
 * the rebuild queues, the build input map) must share one canonical path
 * form: an absolute path with forward slashes. The default config keeps
 * srcDirs/testDirs relative, so chokidar delivers RELATIVE event paths —
 * using those verbatim made every graph lookup and membership check miss.
 */
describe('HMR path canonicalization', () => {
  const oldCwd = process.cwd();
  let tempRoot = '';

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-hmr-paths-'));
    fs.mkdirSync(path.join(tempRoot, 'src'), { recursive: true });
    fs.mkdirSync(path.join(tempRoot, 'tests'), { recursive: true });
    fs.writeFileSync(path.join(tempRoot, 'src', 'shared.ts'), 'export const value = 1;\n');
    fs.writeFileSync(
      path.join(tempRoot, 'tests', 'app.spec.ts'),
      'import { value } from "../src/shared";\n' +
      'describe("app", () => { it("uses shared", () => { expect(value).toBe(1); }); });\n',
    );
    process.chdir(tempRoot);
  });

  afterEach(() => {
    process.chdir(oldCwd);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  function createManager(): HmrManager {
    const config = {
      srcDirs: ['src'],
      testDirs: ['tests'],
      outDir: path.join(tempRoot, 'out'),
    } as any;

    const discoveryStub = {
      getOutputName: () => 'stub.spec.mjs',
    };

    const builderStub = {
      createPathAliases: () => ({}),
      removeFromInputMap: () => {},
      removeMultipleFromInputMap: () => {},
    };

    return new HmrManager(
      discoveryStub as any,
      config,
      builderStub as any,
    );
  }

  function seedGraphs(manager: HmrManager): { source: string; spec: string } {
    const source = norm(path.join(tempRoot, 'src', 'shared.ts'));
    const spec = norm(path.join(tempRoot, 'tests', 'app.spec.ts'));

    (manager as any).allFiles = [source, spec];
    (manager as any).dependencyGraph = new Map([
      [source, new Set<string>()],
      [spec, new Set<string>([source])],
    ]);
    (manager as any).reverseDependencyGraph = new Map([
      [source, new Set<string>([spec])],
    ]);

    return { source, spec };
  }

  it('resolves relative watcher paths against the absolute graph keys', async () => {
    const manager = createManager();
    const { source, spec } = seedGraphs(manager);

    // chokidar delivers cwd-relative paths when the watch targets are relative.
    const toRebuild = await (manager as any).getFilesToRebuild('src/shared.ts');

    expect(toRebuild.has(source)).toBeTrue();
    expect(toRebuild.has(spec)).toBeTrue();
  });

  it('handles file removal reported with a relative path', async () => {
    const manager = createManager();
    const { source, spec } = seedGraphs(manager);

    const updates: any[] = [];
    manager.on('hmr:update', update => updates.push(update));

    await (manager as any).handleFileRemove('src/shared.ts');

    expect((manager as any).allFiles).not.toContain(source);
    expect((manager as any).allFiles).toContain(spec);

    const update = updates.find(candidate => candidate.affectedTests !== undefined);
    expect(update?.affectedTests).toContain(spec);
  });

  it('prunes directory contents on Windows-style separators and forward-slash keys', async () => {
    const manager = createManager();
    const nestedSource = norm(path.join(tempRoot, 'src', 'nested', 'deeper.ts'));
    const otherSource = norm(path.join(tempRoot, 'src', 'other.ts'));
    fs.mkdirSync(path.join(tempRoot, 'src', 'nested'), { recursive: true });

    (manager as any).allFiles = [nestedSource, otherSource];

    await (manager as any).handleDirectoryRemove(path.join(tempRoot, 'src', 'nested'));

    expect((manager as any).allFiles).not.toContain(nestedSource);
    expect((manager as any).allFiles).toContain(otherSource);
  });

  it('removes a directory of tests using their compiled module paths', async () => {
    const manager = createManager();
    const directory = path.join(tempRoot, 'tests', 'nested');
    (manager as any).allFiles = [norm(path.join(directory, 'removed.spec.ts'))];
    const updates: unknown[] = [];
    manager.on('hmr:update', update => updates.push(update));

    await (manager as any).handleDirectoryRemove(directory);
    await (manager as any).handleFileRemove(path.join(directory, 'removed.spec.ts'));

    expect(updates).toEqual([
      jasmine.objectContaining({ type: 'test-remove', paths: ['stub.spec.mjs'] }),
    ]);
  });

  it('queues new directory files before any module update is sent', async () => {
    const manager = createManager();
    const directory = path.join(tempRoot, 'tests', 'nested');
    fs.mkdirSync(directory);
    const spec = path.join(directory, 'added.spec.ts');
    fs.writeFileSync(spec, '');
    const queueRebuild = spyOn<any>(manager, 'queueRebuild').and.resolveTo();
    const updates = jasmine.createSpy('hmr:update');
    manager.on('hmr:update', updates);

    await (manager as any).handleDirectoryAdd(directory);

    expect(queueRebuild).toHaveBeenCalledOnceWith(norm(spec), 'add');
    expect(updates).not.toHaveBeenCalled();
  });

  it('logs watcher handler failures and ignores filtered watcher events', async () => {
    const manager = createManager();
    spyOn<any>(manager, 'initializeTrackedFiles').and.resolveTo();
    spyOn<any>(manager, 'buildDependencyGraph').and.resolveTo();

    const handlers = new Map<string, (value: string) => void>();
    const watcher = {
      on(event: string, handler: (value: string) => void) {
        handlers.set(event, handler);
        return watcher;
      },
      once(event: string, handler: () => void) {
        if (event === 'ready') handler();
        return watcher;
      },
      removeListener() {
        return watcher;
      },
    };
    spyOn<any>(manager, 'createWatcher').and.returnValue(watcher);
    spyOn<any>(manager, 'queueRebuild').and.returnValue(Promise.reject(new Error('rebuild boom')));
    spyOn<any>(manager, 'handleFileAdd').and.returnValue(Promise.reject(new Error('add boom')));
    spyOn<any>(manager, 'handleFileRemove').and.returnValue(Promise.reject(new Error('remove boom')));
    const errorSpy = spyOn(logger, 'error');

    await manager.start();

    handlers.get('change')!('src/shared.ts');
    handlers.get('add')!('src/shared.ts');
    handlers.get('unlink')!('src/shared.ts');
    await Promise.resolve();
    await Promise.resolve();

    expect(errorSpy).toHaveBeenCalledTimes(3);
    expect(errorSpy.calls.argsFor(0)[0]).toContain('rebuild boom');
    expect(errorSpy.calls.argsFor(1)[0]).toContain('add boom');
    expect(errorSpy.calls.argsFor(2)[0]).toContain('remove boom');

    errorSpy.calls.reset();
    const ignored = path.join(tempRoot, 'node_modules', 'ignored.ts');
    handlers.get('change')!(ignored);
    handlers.get('add')!(ignored);
    handlers.get('unlink')!(ignored);
    await Promise.resolve();

    expect(errorSpy).not.toHaveBeenCalled();
  });
});
