import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BUILD_CACHE_FILE_NAME,
  BUILD_CACHE_VERSION,
  createBuildCacheSignature,
  getBuildCachePath,
  loadBuildCache,
  saveBuildCache,
  type BuildCacheManifest,
} from './build-cache';
import { logger } from './logger';

describe('Build cache', () => {
  it('round-trips a manifest through the outDir cache file', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-build-cache-'));

    try {
      const manifest: BuildCacheManifest = {
        version: BUILD_CACHE_VERSION,
        signature: 'abcd1234',
        coverage: false,
        files: {
          '/project/src/a.ts': { crc32: '12345678', output: 'a__12345678.mjs', outputHash: '87654321' },
        },
        extraOutputs: ['vendor.mjs'],
      };

      saveBuildCache(outDir, manifest);

      expect(path.basename(getBuildCachePath(outDir))).toBe(BUILD_CACHE_FILE_NAME);
      expect(loadBuildCache(outDir)).toEqual(manifest);
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  it('returns null for missing, corrupt, or incompatible manifests', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-build-cache-invalid-'));
    spyOn(logger, 'warn');

    try {
      expect(loadBuildCache(outDir)).toBeNull();

      fs.writeFileSync(getBuildCachePath(outDir), '{not json', 'utf8');
      expect(loadBuildCache(outDir)).toBeNull();

      fs.writeFileSync(
        getBuildCachePath(outDir),
        JSON.stringify({ version: BUILD_CACHE_VERSION + 1 }),
        'utf8',
      );
      expect(loadBuildCache(outDir)).toBeNull();

      fs.writeFileSync(
        getBuildCachePath(outDir),
        JSON.stringify({
          version: BUILD_CACHE_VERSION,
          signature: 'sig',
          coverage: false,
          files: { '/a.ts': { crc32: 42, output: null } },
          extraOutputs: [],
        }),
        'utf8',
      );
      expect(loadBuildCache(outDir)).toBeNull();

      // v1 entries without outputHash must be rejected wholesale: adopting
      // them would re-open the out-of-band-overwrite poisoning hole.
      fs.writeFileSync(
        getBuildCachePath(outDir),
        JSON.stringify({
          version: BUILD_CACHE_VERSION,
          signature: 'sig',
          coverage: false,
          files: { '/a.ts': { crc32: '42', output: 'a.mjs' } },
          extraOutputs: [],
        }),
        'utf8',
      );
      expect(loadBuildCache(outDir)).toBeNull();
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  it('changes the signature when build-affecting configuration changes', () => {
    const base = {
      srcDirs: ['./src'],
      testDirs: ['./tests'],
      exclude: [],
      outDir: './dist',
      browser: 'node',
      preserveOutputs: false,
      viteBuildOptions: { target: 'es2022' },
    } as any;

    const first = createBuildCacheSignature(base);
    expect(createBuildCacheSignature({ ...base })).toBe(first);
    expect(createBuildCacheSignature({ ...base, browser: 'chrome' })).not.toBe(first);
    expect(
      createBuildCacheSignature({
        ...base,
        viteBuildOptions: { target: 'es2020' },
      }),
    ).not.toBe(first);
    expect(
      createBuildCacheSignature({
        ...base,
        viteConfig: { define: { FOO: '1' } },
      }),
    ).not.toBe(first);
  });
});
