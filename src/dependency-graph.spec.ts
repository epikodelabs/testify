import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildDependencyGraph, computeSpecDependencies } from './dependency-graph';
import { norm } from './utils';

describe('Dependency graph', () => {
  it('tracks transitive local imports and query imports for spec cache validity', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-dependency-graph-'));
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
});
