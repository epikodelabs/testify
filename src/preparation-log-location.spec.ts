import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ViteJasmineRunner } from './vite-jasmine-runner';
import {
  configurePreparationLog,
  getPreparationLogFilePath,
} from './preparation-log';
import { isResultCacheFileName } from './result-cache';

describe('Preparation log location', () => {
  it('writes the run log into the timestamped result cache JSON file', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-log-location-'));
    const outDir = path.join(root, 'out');
    const previousLog = path.join(outDir, 'testify-2020-01-01_00-00-00-000.log');

    try {
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'stale.mjs'), '');
      fs.writeFileSync(previousLog, '# Testify log\n\n');
      const lockFilePath = path.join(outDir, '.testify-1234.pid');
      fs.writeFileSync(lockFilePath, '1234');

      const runner = new ViteJasmineRunner({
        browser: 'node',
        outDir,
        srcDirs: [path.join(root, 'src')],
        testDirs: [path.join(root, 'tests')],
        lockFilePath,
      } as any);

      (runner as any).beginPreparation();
      const logPath = getPreparationLogFilePath()!;
      expect(path.dirname(logPath)).toBe(outDir);
      expect(isResultCacheFileName(path.basename(logPath))).toBeTrue();
      expect(fs.existsSync(logPath)).toBeTrue();
      expect(JSON.parse(fs.readFileSync(logPath, 'utf8')).entries).toEqual([]);

      (runner as any).cleanOutputDirectory();
      expect(fs.existsSync(logPath)).toBeTrue();
      expect(fs.existsSync(previousLog)).toBeFalse();
      expect(fs.existsSync(lockFilePath)).toBeTrue();
      expect(fs.existsSync(path.join(outDir, 'stale.mjs'))).toBeFalse();
    } finally {
      configurePreparationLog(null);
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
