import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HmrManager } from './hmr-manager';
import {
  buildDependencyGraph,
  computeAffectedSpecs,
} from './dependency-graph';
import { norm } from './utils';

/**
 * HMR selective rebuilds and result-cache invalidation must agree on the
 * affected spec set, so both use the shared dependency-graph implementation.
 */
describe('HMR and cache dependency parity', () => {
  const oldCwd = process.cwd();
  let tempRoot = '';
  let aliases: Record<string, string> = {};

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-hmr-parity-'));
    fs.mkdirSync(path.join(tempRoot, 'src'), { recursive: true });
    fs.mkdirSync(path.join(tempRoot, 'tests'), { recursive: true });
    aliases = {};
    process.chdir(tempRoot);
  });

  afterEach(() => {
    process.chdir(oldCwd);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  function write(relativePath: string, content: string): string {
    const absolute = path.join(tempRoot, relativePath);
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    fs.writeFileSync(absolute, content);
    return norm(absolute);
  }

  function createManager() {
    const config = {
      srcDirs: ['src'],
      testDirs: ['tests'],
      outDir: path.join(tempRoot, 'out'),
    } as any;
    const discoveryStub = {
      getOutputName: (file: string) => path.basename(file).replace(/\.ts$/, '.mjs'),
    };
    const builderStub = {
      createPathAliases: () => aliases,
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

  async function seedGraph(manager: HmrManager, files: string[]): Promise<void> {
    (manager as any).allFiles = [...files];
    await (manager as any).buildDependencyGraph();
  }

  function sortStrings(values: string[]): string[] {
    return [...values].sort((left, right) => left.localeCompare(right));
  }

  function hmrAffectedSpecs(manager: HmrManager, source: string): string[] {
    return sortStrings(
      [...(manager as any).getFilesToRebuild(source)]
        .filter((file: string) => (manager as any).isTestFile(file)),
    );
  }

  it('matches computeAffectedSpecs for the changed source subtree and dependents', async () => {
    const dependency = write('src/dependency.ts', 'export const dependency = 1;\n');
    const changed = write(
      'src/changed.ts',
      'import { dependency } from "./dependency";\nexport const changed = dependency;\n',
    );
    const middle = write(
      'src/middle.ts',
      'import { changed } from "./changed";\nexport const middle = changed;\n',
    );
    const unaffectedSource = write('src/unaffected.ts', 'export const unaffected = 1;\n');
    const directSpec = write('tests/direct.spec.ts', 'import { changed } from "../src/changed";\n');
    const transitiveSpec = write('tests/transitive.spec.ts', 'import { middle } from "../src/middle";\n');
    const dependencySpec = write('tests/dependency.spec.ts', 'import { dependency } from "../src/dependency";\n');
    const unaffectedSpec = write('tests/unaffected.spec.ts', 'import { unaffected } from "../src/unaffected";\n');

    const allFiles = [
      dependency, changed, middle, unaffectedSource,
      directSpec, transitiveSpec, dependencySpec, unaffectedSpec,
    ];
    const specFiles = [directSpec, transitiveSpec, dependencySpec, unaffectedSpec];
    const manager = createManager();
    await seedGraph(manager, allFiles);

    const hmrAffected = hmrAffectedSpecs(manager, changed);
    const cacheAffected = sortStrings([...computeAffectedSpecs(
      [changed],
      specFiles,
      allFiles,
      buildDependencyGraph(allFiles),
    )]);

    expect(hmrAffected).toEqual(cacheAffected);
    expect(hmrAffected).toEqual(sortStrings([dependencySpec, directSpec, transitiveSpec]));
    expect(hmrAffected).not.toContain(unaffectedSpec);
  });

  it('uses the same AST parser and resolver for multiline, query, TS, alias, and type-only imports', async () => {
    aliases = { '@app': path.join(tempRoot, 'src') };
    const multiline = write('src/multiline.ts', 'export const value = 1;\n');
    const raw = write('src/raw.ts', 'export const raw = 1;\n');
    const value = write('src/value.ts', 'export const value = 1;\n');
    const aliased = write('src/aliased.ts', 'export const aliased = 1;\n');
    const types = write('src/types.ts', 'export interface Thing { value: number }\n');

    const multilineSpec = write(
      'tests/multiline.spec.ts',
      'import {\n  value,\n} from "../src/multiline";\n',
    );
    const querySpec = write(
      'tests/query.spec.ts',
      'import raw from "../src/raw.ts?raw";\n',
    );
    const tsRewriteSpec = write(
      'tests/ts-rewrite.spec.ts',
      'import { value } from "../src/value.js";\n',
    );
    const aliasSpec = write(
      'tests/alias.spec.ts',
      'import { aliased } from "@app/aliased";\n',
    );
    const typeOnlySpec = write(
      'tests/type-only.spec.ts',
      'import type { Thing } from "../src/types";\nexport type Local = Thing;\n',
    );

    const allFiles = [
      multiline, raw, value, aliased, types,
      multilineSpec, querySpec, tsRewriteSpec, aliasSpec, typeOnlySpec,
    ];
    const manager = createManager();
    await seedGraph(manager, allFiles);

    expect(hmrAffectedSpecs(manager, multiline)).toEqual([multilineSpec]);
    expect(hmrAffectedSpecs(manager, raw)).toEqual([querySpec]);
    expect(hmrAffectedSpecs(manager, value)).toEqual([tsRewriteSpec]);
    expect(hmrAffectedSpecs(manager, aliased)).toEqual([aliasSpec]);
    expect(hmrAffectedSpecs(manager, types)).toEqual([]);
  });

  it('rebuilds only the changed spec and its importers, not sibling specs sharing a dependency', async () => {
    const shared = write('src/shared.ts', 'export const shared = 1;\n');
    const specA = write('tests/a.spec.ts', 'import { shared } from "../src/shared";\n');
    const specB = write('tests/b.spec.ts', 'import { shared } from "../src/shared";\n');

    const manager = createManager();
    await seedGraph(manager, [shared, specA, specB]);

    expect(hmrAffectedSpecs(manager, specA)).toEqual([specA]);
    expect(hmrAffectedSpecs(manager, specB)).toEqual([specB]);
  });

  it('invalidates every spec when a non-spec source is removed, like the result cache', async () => {
    const shared = write('src/shared.ts', 'export const shared = 1;\n');
    const other = write('src/other.ts', 'export const other = 1;\n');
    const specA = write('tests/a.spec.ts', 'import { shared } from "../src/shared";\n');
    const specB = write('tests/b.spec.ts', 'import { other } from "../src/other";\n');

    const manager = createManager();
    await seedGraph(manager, [shared, other, specA, specB]);
    const queueRebuild = spyOn<any>(manager, 'queueRebuild').and.resolveTo();
    const updates: any[] = [];
    manager.on('hmr:update', (update) => updates.push(update));

    await (manager as any).handleFileRemove(shared);

    expect(sortStrings(queueRebuild.calls.allArgs().map((args) => args[0] as string))).toEqual(sortStrings([specA, specB]));
    const update = updates.find((candidate) => candidate.affectedTests !== undefined);
    expect(sortStrings(update?.affectedTests ?? [])).toEqual(sortStrings([specA, specB]));
  });

  it('skips rebuilding every spec when a changed source affects none of them', async () => {
    const unused = write('src/unused.ts', 'export const unused = 1;\n');
    const spec = write('tests/a.spec.ts', 'describe("a", () => {});\n');

    const manager = createManager();
    await seedGraph(manager, [unused, spec]);
    const createConfig = spyOn((manager as any).viteConfigBuilder, 'createViteConfigForFiles');
    (manager as any).rebuildQueue.add(unused);
    (manager as any).directChanges.add(unused);

    await (manager as any).rebuildAll();

    expect(createConfig).not.toHaveBeenCalled();
  });
});
