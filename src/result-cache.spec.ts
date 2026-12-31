import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  RESULT_CACHE_VERSION,
  createResultCacheFileName,
  createResultCacheGraph,
  createResultCacheSignature,
  getActiveResultCachePath,
  getResultCacheClosureHashes,
  getResultCacheSpecHash,
  indexResultCacheGraph,
  isResultCacheEnabled,
  isResultCacheFileName,
  isResultCacheGraphCurrent,
  isResultCacheSpecReusable,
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
        version: RESULT_CACHE_VERSION,
        configSignature: 'sig',
        graph: {
          'src\\specs\\sample.spec.ts': {
            hash: '12345678',
            dependencies: ['src\\value.ts'],
          },
          'src\\value.ts': {
            hash: 'abcdef12',
            dependencies: [],
          },
        },
        specs: {
          'src\\specs\\sample.spec.ts': {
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
      const rawText = fs.readFileSync(path.join(outDir, cacheName), 'utf8');
      expect(rawText).toContain('\n  "version": 3,');
      expect(rawText.endsWith('\n')).toBeTrue();
      const raw = JSON.parse(rawText);
      expect(Object.keys(raw)).toEqual(['version', 'configSignature', 'graph', 'specs']);
      expect(raw.graph).toEqual({
        'src/specs/sample.spec.ts': {
          hash: '12345678',
          dependencies: ['src/value.ts'],
        },
        'src/value.ts': {
          hash: 'abcdef12',
          dependencies: [],
        },
      });
      expect(Object.keys(raw.specs)).toEqual(['src/specs/sample.spec.ts']);
      expect(raw.specs['src/specs/sample.spec.ts'].specResults[0].duration).toBe('2ms');
      expect(raw.specs['src/specs/sample.spec.ts'].dependencies).toBeUndefined();

      const loaded = loadResultCache(outDir)!;
      expect(loaded.graph).toEqual({
        'src/specs/sample.spec.ts': {
          hash: '12345678',
          dependencies: ['src/value.ts'],
        },
        'src/value.ts': {
          hash: 'abcdef12',
          dependencies: [],
        },
      });
      const entry = loaded.specs['src/specs/sample.spec.ts'];
      expect(entry.specResults[0].duration).toBe(2);
      expect((entry.specResults[0] as any).file).toBe('src/specs/sample.spec.ts');
      expect((entry.specResults[0] as any).filename).toBe(
        'C:/project/src/specs/sample.spec.ts',
      );
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  it('rejects the previous per-spec dependency cache format', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-result-cache-v1-'));
    try {
      fs.writeFileSync(
        path.join(outDir, '.testify-result-cache-2026-12-29_08-22-41-001.json'),
        JSON.stringify({
          version: 1,
          configSignature: 'sig',
          specs: {
            'src/sample.spec.ts': {
              crc32: '12345678',
              dependencies: { 'src/value.ts': 'abcdef12' },
              duration: '2ms',
              result: 'passed',
              specResults: [],
            },
          },
        }),
      );

      expect(loadResultCache(outDir)).toBeNull();
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  it('stores shared dependencies once as a content-addressed graph', () => {
    const hashes: Record<string, string> = {
      '/root/a.spec.ts': 'hash-a',
      '/root/b.spec.ts': 'hash-b',
      '/root/shared.ts': 'hash-shared',
      '/root/leaf.ts': 'hash-leaf',
    };
    const graph = new Map<string, Set<string>>([
      ['/root/a.spec.ts', new Set(['/root/shared.ts'])],
      ['/root/b.spec.ts', new Set(['/root/shared.ts'])],
      ['/root/shared.ts', new Set(['/root/leaf.ts'])],
      ['/root/leaf.ts', new Set()],
    ]);

    const snapshot = createResultCacheGraph(
      graph,
      (file) => file.replace('/root/', 'src/'),
      (file) => hashes[file],
    );

    expect(snapshot).toEqual({
      'src/a.spec.ts': { hash: 'hash-a', dependencies: ['src/shared.ts'] },
      'src/b.spec.ts': { hash: 'hash-b', dependencies: ['src/shared.ts'] },
      'src/leaf.ts': { hash: 'hash-leaf', dependencies: [] },
      'src/shared.ts': { hash: 'hash-shared', dependencies: ['src/leaf.ts'] },
    });
    const index = indexResultCacheGraph(snapshot);
    expect(getResultCacheSpecHash(snapshot, index, 'src/a.spec.ts')).toBe('hash-a');
    expect(getResultCacheClosureHashes(snapshot, index, 'src/a.spec.ts')).toEqual({
      'src/leaf.ts': 'hash-leaf',
      'src/shared.ts': 'hash-shared',
    });
    expect(getResultCacheClosureHashes(snapshot, index, 'src/missing.spec.ts')).toBeNull();
  });

  it('invalidates cached specs when the spec, a dependency, or the graph changes', () => {
    const makeGraph = (options: { sharedHash?: string; extraDependency?: boolean } = {}) => {
      const hashes: Record<string, string> = {
        '/root/a.spec.ts': 'hash-a',
        '/root/shared.ts': options.sharedHash ?? 'hash-shared',
        '/root/extra.ts': 'hash-extra',
      };
      const dependencies = new Set(['/root/shared.ts']);
      if (options.extraDependency) dependencies.add('/root/extra.ts');
      const graph = new Map<string, Set<string>>([
        ['/root/a.spec.ts', dependencies],
        ['/root/shared.ts', new Set()],
        ['/root/extra.ts', new Set()],
      ]);
      const snapshot = createResultCacheGraph(
        graph,
        (file) => file.replace('/root/', 'src/'),
        (file) => hashes[file],
      );
      return { snapshot, index: indexResultCacheGraph(snapshot) };
    };

    const cached = makeGraph();
    const unchanged = makeGraph();
    expect(isResultCacheSpecReusable(
      unchanged.snapshot, unchanged.index, 'src/a.spec.ts',
      cached.snapshot, cached.index,
    )).toBeTrue();

    const changedDependency = makeGraph({ sharedHash: 'hash-shared-2' });
    expect(isResultCacheSpecReusable(
      changedDependency.snapshot, changedDependency.index, 'src/a.spec.ts',
      cached.snapshot, cached.index,
    )).toBeFalse();

    const changedEdges = makeGraph({ extraDependency: true });
    expect(isResultCacheSpecReusable(
      changedEdges.snapshot, changedEdges.index, 'src/a.spec.ts',
      cached.snapshot, cached.index,
    )).toBeFalse();
  });

  it('accepts a stored graph only when hashes and required files still match', () => {
    const graph = {
      'src/a.spec.ts': { hash: 'hash-a', dependencies: ['src/shared.ts'] },
      'src/shared.ts': { hash: 'hash-shared', dependencies: [] },
    };
    const currentHashes: Record<string, string> = {
      'src/a.spec.ts': 'hash-a',
      'src/shared.ts': 'hash-shared',
    };
    const hashOf = (cachePath: string) => currentHashes[cachePath] ?? 'missing';

    expect(isResultCacheGraphCurrent(
      graph,
      ['src/a.spec.ts', 'src/shared.ts'],
      hashOf,
    )).toBeTrue();
    expect(isResultCacheGraphCurrent(
      graph,
      ['src/a.spec.ts', 'src/new.ts'],
      hashOf,
    )).toBeFalse();

    currentHashes['src/shared.ts'] = 'hash-changed';
    expect(isResultCacheGraphCurrent(graph, ['src/a.spec.ts'], hashOf)).toBeFalse();
  });
});
