import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DEPENDENCY_CACHE_FILE_NAME,
  DEPENDENCY_CACHE_VERSION,
  cachePathForFile,
  createEmptyDependencyCache,
  filePathFromCachePath,
  getDependencyCachePath,
  loadDependencyCache,
  saveDependencyCache,
} from './dependency-cache';
import { logger } from './logger';

describe('Dependency cache', () => {
  it('round-trips the readable dependency graph and inspection data', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-dependency-cache-'));
    try {
      const specKey = 'src/sample.spec.ts';
      const valueKey = 'src/value.ts';
      const cache = createEmptyDependencyCache();
      cache.files[specKey] = {
        hash: '12345678',
        dependencies: [valueKey],
        specifiers: ['./value', '../shared/value?raw', '@app/value'],
        hasUnresolvedDynamicImport: false,
        nodeGlobals: false,
      };
      cache.files[valueKey] = {
        hash: 'abcdef12',
        dependencies: [],
        specifiers: [],
        hasUnresolvedDynamicImport: false,
        nodeGlobals: true,
      };

      saveDependencyCache(outDir, cache);

      expect(path.basename(getDependencyCachePath(outDir))).toBe(DEPENDENCY_CACHE_FILE_NAME);
      const rawText = fs.readFileSync(getDependencyCachePath(outDir), 'utf8');
      expect(rawText).toContain(`"version": ${DEPENDENCY_CACHE_VERSION}`);
      expect(rawText).toContain('\n  "files": {');
      expect(rawText.endsWith('\n')).toBeTrue();
      const raw = JSON.parse(rawText);
      expect(raw.files[specKey]).toEqual({
        hash: '12345678',
        dependencies: [valueKey],
        specifiers: ['./value', '../shared/value?raw', '@app/value'],
        hasUnresolvedDynamicImport: false,
        nodeGlobals: false,
      });

      expect(loadDependencyCache(outDir)).toEqual(cache);
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  it('rejects outdated or malformed dependency caches', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-dependency-cache-invalid-'));
    spyOn(logger, 'warn');
    try {
      expect(loadDependencyCache(outDir)).toBeNull();

      fs.writeFileSync(getDependencyCachePath(outDir), '{not json', 'utf8');
      expect(loadDependencyCache(outDir)).toBeNull();

      fs.writeFileSync(
        getDependencyCachePath(outDir),
        JSON.stringify({
          version: DEPENDENCY_CACHE_VERSION,
          testifyVersion: 'v0.0.0',
          files: {},
        }),
        'utf8',
      );
      expect(loadDependencyCache(outDir)).toBeNull();

      fs.writeFileSync(
        getDependencyCachePath(outDir),
        JSON.stringify({
          version: DEPENDENCY_CACHE_VERSION,
          testifyVersion: createEmptyDependencyCache().testifyVersion,
          resolutionSignature: '',
          files: {
            'src/a.ts': {
              hash: '12345678',
              dependencies: [],
              specifiers: [42],
              hasUnresolvedDynamicImport: false,
              nodeGlobals: false,
            },
          },
        }),
        'utf8',
      );
      expect(loadDependencyCache(outDir)).toBeNull();
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  it('round-trips project-relative cache paths', () => {
    const absolute = path.resolve(process.cwd(), 'src', 'value.ts');
    const cachePath = cachePathForFile(absolute);
    expect(cachePath).toBe('src/value.ts');
    expect(filePathFromCachePath(cachePath)).toBe(absolute.replace(/\\/g, '/'));
  });
});
