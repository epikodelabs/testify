import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createResultCacheFileName,
  createResultCacheSignature,
  getActiveResultCachePath,
  isResultCacheEnabled,
  isResultCacheFileName,
  loadResultCache,
  saveResultCache,
  type ResultCacheManifest,
} from './result-cache';

describe('Result cache', () => {
  it('names result cache files with date and time', () => {
    const name = createResultCacheFileName(
      new Date(2026, 11, 28, 9, 5, 7, 42),
    );
    expect(name).toBe('.testify-result-cache-2026-12-28_09-05-07-042.json');
    expect(isResultCacheFileName(name)).toBeTrue();
    expect(isResultCacheFileName('.testify-result-cache.json')).toBeTrue();
    expect(isResultCacheFileName('testify-2026-12-28_09-05-07-042.json')).toBeFalse();
  });

  it('reuses the latest existing result cache path for new runs', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-result-cache-'));
    try {
      const older = path.join(outDir, '.testify-result-cache-2026-12-29_08-22-41-001.json');
      const latest = path.join(outDir, '.testify-result-cache-2026-12-29_08-25-21-316.json');
      fs.writeFileSync(older, '{}');
      fs.writeFileSync(latest, '{}');
      fs.utimesSync(older, new Date('2026-12-29T06:22:41Z'), new Date('2026-12-29T06:22:41Z'));
      fs.utimesSync(latest, new Date('2026-12-29T06:25:21Z'), new Date('2026-12-29T06:25:21Z'));

      expect(getActiveResultCachePath(outDir)).toBe(latest);

      const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-result-cache-empty-'));
      try {
        expect(isResultCacheFileName(path.basename(getActiveResultCachePath(emptyDir)))).toBeTrue();
      } finally {
        fs.rmSync(emptyDir, { recursive: true, force: true });
      }
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  it('enables result caching across runtimes and spec selections', () => {
    expect(isResultCacheEnabled({ browser: 'node' } as any)).toBeTrue();
    expect(isResultCacheEnabled({ browser: 'chrome', headless: true } as any)).toBeTrue();
    expect(isResultCacheEnabled({ browser: 'node', fileFilter: 'sample' } as any)).toBeTrue();
    expect(isResultCacheEnabled({ browser: 'node', selector: { suite: 'x' } } as any)).toBeTrue();
    expect(isResultCacheEnabled({ browser: 'node', coverage: true } as any)).toBeFalse();
    expect(isResultCacheEnabled({ browser: 'node', watch: true } as any)).toBeFalse();
    expect(isResultCacheEnabled({
      browser: 'node',
      jasmineConfig: { env: { stopSpecOnExpectationFailure: true } },
    } as any)).toBeFalse();
  });

  it('keys cached results by runtime mode and browser target', () => {
    const base = {
      browser: 'chrome',
      headless: true,
      viteConfig: { build: { target: 'es2022' } },
    } as any;
    const chromeHeadless = createResultCacheSignature(base);
    expect(createResultCacheSignature({ ...base })).toBe(chromeHeadless);
    expect(createResultCacheSignature({ ...base, headless: false })).not.toBe(chromeHeadless);
    expect(createResultCacheSignature({ ...base, browser: 'firefox' })).not.toBe(chromeHeadless);
    expect(createResultCacheSignature({ ...base, browser: 'node' })).not.toBe(chromeHeadless);
  });

  it('normalizes filenames and keys when saving and loading', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-result-cache-'));
    try {
      const manifest: ResultCacheManifest = {
        version: 1,
        configSignature: 'sig',
        specs: {
          'src\\specs\\sample.spec.ts': {
            crc32: '12345678',
            dependencies: { 'src\\value.ts': 'abcdef12' },
            duration: '2ms',
            result: 'passed',
            specResults: [
              {
                id: 'spec0',
                description: 'works',
                fullName: 'sample works',
                status: 'passed',
                duration: 2,
                file: 'src\\specs\\sample.spec.ts',
                filename: 'C:\\project\\src\\specs\\sample.spec.ts',
              } as any,
            ],
          },
        },
      };

      saveResultCache(outDir, manifest);

      const cacheName = fs.readdirSync(outDir).find((name) =>
        isResultCacheFileName(name),
      )!;
      const raw = JSON.parse(fs.readFileSync(path.join(outDir, cacheName), 'utf8'));
      expect(Object.keys(raw)).toEqual(['version', 'configSignature', 'specs']);
      expect(Object.keys(raw.specs)).toEqual(['src/specs/sample.spec.ts']);
      expect(Object.keys(raw.specs['src/specs/sample.spec.ts'].dependencies)).toEqual([
        'src/value.ts',
      ]);
      expect(raw.specs['src/specs/sample.spec.ts'].specResults[0].duration).toBe('2ms');

      const loaded = loadResultCache(outDir)!;
      const entry = loaded.specs['src/specs/sample.spec.ts'];
      expect(entry.dependencies).toEqual({ 'src/value.ts': 'abcdef12' });
      expect(entry.specResults[0].duration).toBe(2);
      expect((entry.specResults[0] as any).file).toBe('src/specs/sample.spec.ts');
      expect((entry.specResults[0] as any).filename).toBe(
        'C:/project/src/specs/sample.spec.ts',
      );
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });
});
