import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createResultCacheFileName,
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
    expect(isResultCacheFileName('testify-2026-12-28_09-05-07-042.log')).toBeFalse();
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

  it('preserves run log entries when results are saved into the same file', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-result-cache-'));
    const filePath = path.join(outDir, '.testify-result-cache-2026-12-29_07-06-26-794.json');
    try {
      fs.writeFileSync(
        filePath,
        JSON.stringify({
          version: 1,
          startedAt: '2026-12-29T05:06:20.000Z',
          entries: [{ timestamp: '2026-12-29T05:06:20.100Z', title: 'LOG', data: 'text' }],
        }),
        'utf8',
      );

      saveResultCache(outDir, { version: 1, configSignature: 'sig', specs: {} }, filePath);

      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      expect(raw.startedAt).toBe('2026-12-29T05:06:20.000Z');
      expect(raw.entries).toEqual([
        { timestamp: '2026-12-29T05:06:20.100Z', title: 'LOG', data: 'text' },
      ]);
      expect(raw.configSignature).toBe('sig');
      expect(raw.specs).toEqual({});
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  it('skips newer log-only files when loading the cached results', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-result-cache-'));
    try {
      const manifest: ResultCacheManifest = {
        version: 1,
        configSignature: 'sig',
        specs: {
          'src/sample.spec.ts': {
            crc32: '12345678',
            dependencies: {},
            duration: '1ms',
            result: 'passed',
            specResults: [],
          },
        },
      };
      saveResultCache(outDir, manifest);
      const [valid] = fs
        .readdirSync(outDir)
        .filter((name) => isResultCacheFileName(name));
      const old = new Date('2020-01-01T00:00:00.000Z');
      fs.utimesSync(path.join(outDir, valid), old, old);

      const logOnly = path.join(outDir, '.testify-result-cache-2030-01-01_00-00-00-000.json');
      fs.writeFileSync(
        logOnly,
        JSON.stringify({ version: 1, startedAt: 'now', entries: [] }),
        'utf8',
      );
      const now = new Date('2030-01-01T00:00:00.000Z');
      fs.utimesSync(logOnly, now, now);

      const loaded = loadResultCache(outDir)!;
      expect(loaded.specs['src/sample.spec.ts'].crc32).toBe('12345678');
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });
});
