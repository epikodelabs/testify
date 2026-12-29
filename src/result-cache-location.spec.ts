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

    try {
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'stale.mjs'), '');
      fs.writeFileSync(previousLog, '{}');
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
      expect(fs.existsSync(previousLog)).toBeTrue();

      (runner as any).cleanOutputDirectory();
      expect(fs.existsSync(previousLog)).toBeFalse();
      expect(fs.existsSync(lockFilePath)).toBeTrue();
      expect(fs.existsSync(path.join(outDir, 'stale.mjs'))).toBeFalse();
    } finally {
      setResultCacheDisplayPath(null);
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
