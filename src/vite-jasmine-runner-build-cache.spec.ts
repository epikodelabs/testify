import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ViteJasmineRunner } from './vite-jasmine-runner';
import { logger } from './logger';
import type { BuildCacheManifest } from './build-cache';

describe('ViteJasmineRunner build cache', () => {
  it('compiles only files whose CRC changed', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-runner-cache-'));
    const previousCwd = process.cwd();
    const srcDir = path.join(directory, 'src');
    const outDir = path.join(directory, 'out');
    spyOn(logger, 'error');
    spyOn(logger, 'warn');
    spyOn(logger, 'println');
    spyOn(logger, 'printlnRaw');
    spyOn(logger, 'preparationStep');
    spyOn(logger, 'preparationComplete');
    spyOn(logger, 'preparationStart');
    spyOn(logger, 'preparationPlan');
    spyOn(logger, 'preparationContextLabel');

    try {
      fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify({ type: 'module' }));
      fs.mkdirSync(srcDir);
      const sourceFile = path.join(srcDir, 'value.ts');
      const specFile = path.join(srcDir, 'value.spec.ts');
      fs.writeFileSync(sourceFile, 'export const value = 1;\n', 'utf8');
      fs.writeFileSync(
        specFile,
        "import { value } from './value';\ndescribe('value', () => { it('is one', () => { expect(value).toBe(1); }); });\n",
        'utf8',
      );
      process.chdir(directory);

      const createRunner = () =>
        new ViteJasmineRunner({
          browser: 'node',
          headless: true,
          outDir,
          srcDirs: [srcDir],
          testDirs: [srcDir],
          preserveOutputs: false,
        } as any);

      await createRunner().preprocess();

      const manifestPath = path.join(outDir, '.testify-build-cache.json');
      const manifest = JSON.parse(
        fs.readFileSync(manifestPath, 'utf8'),
      ) as BuildCacheManifest;
      const findOutput = (suffix: string) => {
        const entry = Object.entries(manifest.files).find(([file]) =>
          file.endsWith(suffix),
        );
        return path.join(outDir, entry![1].output!);
      };
      const sourceOutput = findOutput('/value.ts');
      const specOutput = findOutput('/value.spec.ts');
      const old = new Date('2020-01-01T00:00:00.000Z');
      fs.utimesSync(sourceOutput, old, old);
      fs.utimesSync(specOutput, old, old);

      await createRunner().preprocess();

      expect(fs.statSync(sourceOutput).mtimeMs).toBe(old.getTime());
      expect(fs.statSync(specOutput).mtimeMs).toBe(old.getTime());

      fs.writeFileSync(sourceFile, 'export const value = 2;\n', 'utf8');
      await createRunner().preprocess();

      expect(fs.statSync(sourceOutput).mtimeMs).toBeGreaterThan(old.getTime());
      expect(fs.statSync(specOutput).mtimeMs).toBe(old.getTime());
      expect(fs.readFileSync(specOutput, 'utf8')).toContain('./value__');
    } finally {
      process.chdir(previousCwd);
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
});
