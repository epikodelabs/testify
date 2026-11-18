import fs from 'fs';
import os from 'os';
import path from 'path';
import { HmrManager } from './hmr-manager';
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
});
