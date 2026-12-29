import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ViteJasmineRunner } from './vite-jasmine-runner';
import {
  getResultCacheDisplayPath,
  isResultCacheFileName,
  setResultCacheDisplayPath,
} from './result-cache';

describe('Result cache location', () => {
  it('links the run summary to the result cache and cleans previous artifacts', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-result-cache-location-'));
    const outDir = path.join(root, 'out');
    const previousLog = path.join(outDir, 'testify-2020-01-01_00-00-00-000.json');
    const existingCache = path.join(outDir, '.testify-result-cache-2026-12-29_08-22-41-001.json');
    const olderCache = path.join(outDir, '.testify-result-cache-2026-12-29_08-20-00-000.json');

    try {
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'stale.mjs'), '');
      fs.writeFileSync(previousLog, '{}');
      fs.writeFileSync(existingCache, '{"version":1,"configSignature":"sig","specs":{}}');
      fs.writeFileSync(olderCache, '{"version":1,"configSignature":"sig","specs":{}}');
      fs.utimesSync(olderCache, new Date('2026-12-29T06:20:00Z'), new Date('2026-12-29T06:20:00Z'));
      fs.utimesSync(existingCache, new Date('2026-12-29T06:22:41Z'), new Date('2026-12-29T06:22:41Z'));
      const lockFilePath = path.join(outDir, '.testify-1234.pid');
      fs.writeFileSync(lockFilePath, '1234');

      const runner = new ViteJasmineRunner({
        browser: 'node',
        headless: true,
        outDir,
        srcDirs: [path.join(root, 'src')],
        testDirs: [path.join(root, 'tests')],
        lockFilePath,
      } as any);

      (runner as any).beginPreparation();
      const displayPath = getResultCacheDisplayPath()!;
      expect(path.dirname(path.resolve(displayPath)).toLowerCase())
        .toBe(path.resolve(outDir).toLowerCase());
      expect(isResultCacheFileName(path.basename(displayPath))).toBeTrue();
      expect(path.resolve(displayPath).toLowerCase())
        .toBe(path.resolve(existingCache).toLowerCase());
      expect(fs.existsSync(previousLog)).toBeTrue();

      (runner as any).cleanOutputDirectory();
      expect(fs.existsSync(previousLog)).toBeFalse();
      expect(fs.existsSync(existingCache)).toBeTrue();
      expect(fs.existsSync(olderCache)).toBeFalse();
      expect(fs.existsSync(lockFilePath)).toBeTrue();
      expect(fs.existsSync(path.join(outDir, 'stale.mjs'))).toBeFalse();
    } finally {
      setResultCacheDisplayPath(null);
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
