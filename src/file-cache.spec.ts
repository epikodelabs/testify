import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  FILE_CACHE_FILE_NAME,
  FILE_CACHE_VERSION,
  cachePathForFile,
  createEmptyFileCache,
  filePathFromCachePath,
  getFileCachePath,
  loadFileCache,
  saveFileCache,
} from './file-cache';
import { logger } from './logger';

describe('Unified file cache', () => {
  it('round-trips the readable dependency graph and inspection data', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-file-cache-'));
    try {
      const specKey = path.join('src', 'sample.spec.ts');
      const valueKey = path.join('src', 'value.ts');
      const cache = createEmptyFileCache();
      cache.files[specKey] = {
        hash: '12345678',
        dependencies: [valueKey],
        specifiers: ['./value'],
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

      saveFileCache(outDir, cache);

      expect(path.basename(getFileCachePath(outDir))).toBe(FILE_CACHE_FILE_NAME);
      const rawText = fs.readFileSync(getFileCachePath(outDir), 'utf8');
      expect(rawText).toContain(`"version": ${FILE_CACHE_VERSION}`);
      expect(rawText).toContain('\n  "files": {');
      expect(rawText.endsWith('\n')).toBeTrue();
      const raw = JSON.parse(rawText);
      expect(raw.files[specKey]).toEqual({
        hash: '12345678',
        dependencies: [valueKey],
        specifiers: ['./value'],
        hasUnresolvedDynamicImport: false,
        nodeGlobals: false,
      });

      expect(loadFileCache(outDir)).toEqual(cache);
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  it('rejects outdated or malformed file caches', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-file-cache-invalid-'));
    spyOn(logger, 'warn');
    try {
      expect(loadFileCache(outDir)).toBeNull();

      fs.writeFileSync(getFileCachePath(outDir), '{not json', 'utf8');
      expect(loadFileCache(outDir)).toBeNull();

      fs.writeFileSync(
        getFileCachePath(outDir),
        JSON.stringify({
          version: FILE_CACHE_VERSION,
          testifyVersion: 'v0.0.0',
          files: {},
        }),
        'utf8',
      );
      expect(loadFileCache(outDir)).toBeNull();

      fs.writeFileSync(
        getFileCachePath(outDir),
        JSON.stringify({
          version: FILE_CACHE_VERSION,
          testifyVersion: createEmptyFileCache().testifyVersion,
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
      expect(loadFileCache(outDir)).toBeNull();
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  it('round-trips project-relative cache paths', () => {
    const absolute = path.resolve(process.cwd(), 'src', 'value.ts');
    const cachePath = cachePathForFile(absolute);
    expect(cachePath).toBe(path.join('src', 'value.ts'));
    expect(filePathFromCachePath(cachePath)).toBe(absolute);
  });
});
