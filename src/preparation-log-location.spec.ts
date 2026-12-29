import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ViteJasmineRunner } from './vite-jasmine-runner';
import {
  configurePreparationLog,
  createPreparationLogFileName,
  getPreparationLogFilePath,
} from './preparation-log';
import { isResultCacheFileName } from './result-cache';

describe('Preparation log location', () => {
  it('names the preparation log with the run date and time', () => {
    expect(createPreparationLogFileName(new Date(2026, 11, 18, 9, 5, 7, 42)))
      .toBe('testify-2026-12-18_09-05-07-042.json');
  });

  it('writes a timestamped JSON log into outDir and cleans previous logs with stale artifacts', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-log-location-'));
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
        outDir,
        srcDirs: [path.join(root, 'src')],
        testDirs: [path.join(root, 'tests')],
        lockFilePath,
      } as any);

      (runner as any).beginPreparation();
      const logPath = getPreparationLogFilePath()!;
      expect(path.dirname(logPath)).toBe(outDir);
      expect(isResultCacheFileName(path.basename(logPath))).toBeFalse();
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
