import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildDependencyGraph,
  buildDependencyGraphWithCache,
  computeAffectedSpecs,
  computeSpecDependencies,
} from './dependency-graph';
import { cachePathForFile, createEmptyDependencyCache } from './dependency-cache';
import { norm } from './utils';

describe('Dependency graph', () => {
  it('tracks transitive local imports and query imports for spec cache validity', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-dependency-cache-'));
    try {
      const specPath = path.join(root, 'sample.spec.ts');
      const sharedPath = path.join(root, 'shared.ts');
      const leafPath = path.join(root, 'leaf.ts');
      const rawPath = path.join(root, 'raw.ts');
      fs.writeFileSync(leafPath, 'export const leaf = 1;\n');
      fs.writeFileSync(sharedPath, 'import { leaf } from "./leaf";\nexport const shared = leaf;\n');
      fs.writeFileSync(rawPath, 'export const raw = 1;\n');
      fs.writeFileSync(
        specPath,
        'import { shared } from "./shared";\n' +
        'import raw from "./raw.ts?raw";\n' +
        'describe("sample", () => {});\n',
      );

      const dependencies = computeSpecDependencies([specPath], [specPath, sharedPath, leafPath, rawPath])
        .get(norm(specPath))!;
      expect(dependencies.has(norm(sharedPath))).toBeTrue();
      expect(dependencies.has(norm(leafPath))).toBeTrue();
      expect(dependencies.has(norm(rawPath))).toBeTrue();
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('treats import.meta.glob files as conservative dependencies on all discovered files', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-dependency-glob-'));
    try {
      const specPath = path.join(root, 'glob.spec.ts');
      const firstPath = path.join(root, 'first.ts');
      const secondPath = path.join(root, 'second.ts');
      fs.writeFileSync(firstPath, 'export const first = 1;\n');
      fs.writeFileSync(secondPath, 'export const second = 2;\n');
      fs.writeFileSync(
        specPath,
        'const modules = import.meta.glob("./*.ts", { query: "?raw", import: "default", eager: true });\n' +
        'describe("glob", () => {});\n',
      );

      const graph = buildDependencyGraph([specPath, firstPath, secondPath]);
      expect(graph.get(norm(specPath))?.has(norm(firstPath))).toBeTrue();
      expect(graph.get(norm(specPath))?.has(norm(secondPath))).toBeTrue();
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('resolves path aliases when tracking spec dependencies', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-dependency-alias-'));
    try {
      const specPath = path.join(root, 'alias.spec.ts');
      const libPath = path.join(root, 'lib', 'value.ts');
      fs.mkdirSync(path.dirname(libPath), { recursive: true });
      fs.writeFileSync(libPath, 'export const value = 1;\n');
      fs.writeFileSync(
        specPath,
        'import { value } from "@app/value";\ndescribe("alias", () => {});\n',
      );

      const aliases = { '@app': path.join(root, 'lib') };
      const graph = buildDependencyGraph([specPath], aliases);
      const dependencies = computeSpecDependencies([specPath], [specPath], graph)
        .get(norm(specPath))!;
      expect(dependencies.has(norm(libPath))).toBeTrue();
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('finds all specs affected by a changed source tree and its dependents', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-dependency-affected-'));
    try {
      const changedPath = path.join(root, 'changed.ts');
      const dependencyPath = path.join(root, 'dependency.ts');
      const unaffectedSource = path.join(root, 'unaffected.ts');
      const middlePath = path.join(root, 'middle.ts');
      const directSpec = path.join(root, 'direct.spec.ts');
      const transitiveSpec = path.join(root, 'transitive.spec.ts');
      const dependencySpec = path.join(root, 'dependency.spec.ts');
      const unaffectedSpec = path.join(root, 'unaffected.spec.ts');
      fs.writeFileSync(dependencyPath, 'export const dependency = 1;\n');
      fs.writeFileSync(changedPath, 'import { dependency } from "./dependency";\nexport const changed = dependency;\n');
      fs.writeFileSync(middlePath, 'import { changed } from "./changed";\nexport const middle = changed;\n');
      fs.writeFileSync(unaffectedSource, 'export const unaffected = 1;\n');
      fs.writeFileSync(directSpec, 'import { changed } from "./changed";\n');
      fs.writeFileSync(transitiveSpec, 'import { middle } from "./middle";\n');
      fs.writeFileSync(dependencySpec, 'import { dependency } from "./dependency";\n');
      fs.writeFileSync(unaffectedSpec, 'import { unaffected } from "./unaffected";\n');

      const allFiles = [
        changedPath, dependencyPath, middlePath, unaffectedSource,
        directSpec, transitiveSpec, dependencySpec, unaffectedSpec,
      ];
      const graph = buildDependencyGraph(allFiles);
      const affected = computeAffectedSpecs(
        [changedPath],
        [directSpec, transitiveSpec, dependencySpec, unaffectedSpec],
        allFiles,
        graph,
      );

      expect(affected.has(norm(directSpec))).toBeTrue();
      expect(affected.has(norm(transitiveSpec))).toBeTrue();
      expect(affected.has(norm(dependencySpec))).toBeTrue();
      expect(affected.has(norm(unaffectedSpec))).toBeFalse();
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('reuses cached specifiers and refreshes cached dependency edges', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-dependency-cache-cache-'));
    try {
      const specPath = path.join(root, 'sample.spec.ts');
      const sharedPath = path.join(root, 'shared.ts');
      fs.writeFileSync(sharedPath, 'export const shared = 1;\n');
      fs.writeFileSync(
        specPath,
        'import { shared } from "./shared";\nvoid shared;\n',
      );
      const cache = createEmptyDependencyCache();
      const specKey = cachePathForFile(specPath);
      const sharedKey = cachePathForFile(sharedPath);

      const first = buildDependencyGraphWithCache([specPath], {}, cache);
      expect(first.changed).toBeTrue();
      expect(first.graph.get(norm(specPath))?.has(norm(sharedPath))).toBeTrue();
      expect(cache.files[specKey].specifiers).toEqual(['./shared']);
      expect(cache.files[specKey].dependencies).toEqual([sharedKey]);
      expect(cache.files[sharedKey].dependencies).toEqual([]);

      const second = buildDependencyGraphWithCache([specPath], {}, cache);
      expect(second.changed).toBeFalse();
      expect(second.graph.get(norm(specPath))?.has(norm(sharedPath))).toBeTrue();

      const previousHash = cache.files[sharedKey].hash;
      fs.writeFileSync(sharedPath, 'export const shared = 2;\n');
      const third = buildDependencyGraphWithCache([specPath], {}, cache);
      expect(third.changed).toBeTrue();
      expect(cache.files[sharedKey].hash).not.toBe(previousHash);
      expect(third.graph.get(norm(specPath))?.has(norm(sharedPath))).toBeTrue();
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('re-resolves cached specifiers when path aliases change', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-dependency-cache-cache-alias-'));
    try {
      const specPath = path.join(root, 'alias.spec.ts');
      const libDir = path.join(root, 'lib');
      const valuePath = path.join(libDir, 'value.ts');
      fs.mkdirSync(libDir, { recursive: true });
      fs.writeFileSync(valuePath, 'export const value = 1;\n');
      fs.writeFileSync(
        specPath,
        'import { value } from "@app/value";\nvoid value;\n',
      );
      const cache = createEmptyDependencyCache();
      const specKey = cachePathForFile(specPath);
      const valueKey = cachePathForFile(valuePath);

      const withoutAlias = buildDependencyGraphWithCache([specPath], {}, cache);
      expect(withoutAlias.graph.get(norm(specPath))?.has(norm(valuePath))).toBeFalse();
      expect(cache.files[specKey].dependencies).toEqual([]);

      const withAlias = buildDependencyGraphWithCache(
        [specPath],
        { '@app': libDir },
        cache,
      );
      expect(withAlias.changed).toBeTrue();
      expect(withAlias.graph.get(norm(specPath))?.has(norm(valuePath))).toBeTrue();
      expect(cache.files[specKey].dependencies).toEqual([valueKey]);

      const again = buildDependencyGraphWithCache(
        [specPath],
        { '@app': libDir },
        cache,
      );
      expect(again.changed).toBeFalse();
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
