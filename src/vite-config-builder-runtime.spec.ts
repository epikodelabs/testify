import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import { ViteConfigBuilder } from './vite-config-builder';
import { norm } from './utils';

for (const browser of ['node', 'chrome'] as const) {
  describe(`ViteConfigBuilder runtime helpers (${browser})`, () => {
    it('builds and runs decorated sources without a consumer runtime dependency', async () => {
      const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-runtime-'));
      const previousCwd = process.cwd();
      try {
        fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify({ type: 'module' }));
        fs.writeFileSync(path.join(directory, 'tsconfig.json'), JSON.stringify({
          compilerOptions: { target: 'ES2022', experimentalDecorators: true },
        }));
        const entry = path.join(directory, 'fixture.ts');
        fs.writeFileSync(entry, `
          function mark(target: any) { target.decorated = true; }
          @mark
          export class Fixture { static decorated = false; }
          export const decorated = Fixture.decorated;
        `);
        expect(fs.existsSync(path.join(directory, 'node_modules'))).toBeFalse();
        process.chdir(directory);
        const builder = new ViteConfigBuilder({
          srcDirs: ['./'], testDirs: [], exclude: [], outDir: './output', browser,
          preserveOutputs: false,
          viteConfig: { plugins: [{ name: 'consumer-plugin' }] },
        } as any);
        const config = builder.createViteConfig([entry]);
        config.configFile = false;
        const entryName = Object.keys(config.build!.rolldownOptions!.input as Record<string, string>)[0];
        await build(config);
        const output = path.join(directory, 'output');
        const modules = fs.readdirSync(output).filter(file => file.endsWith('.mjs'));
        for (const file of modules) {
          const code = fs.readFileSync(path.join(output, file), 'utf8');
          expect(code).not.toMatch(/(?:from\s*|import\s*)["']@oxc-project\/runtime/);
        }
        const result = await import(pathToFileURL(path.join(output, `${entryName}.mjs`)).href);
        expect(result.decorated).toBeTrue();
      } finally {
        process.chdir(previousCwd);
        fs.rmSync(directory, { recursive: true, force: true });
      }
    });
  });
}

describe('ViteConfigBuilder preloaded sources', () => {
  it('builds from already-read source text instead of reading the file again', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-preloaded-'));
    const previousCwd = process.cwd();
    try {
      fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify({ type: 'module' }));
      const entry = path.join(directory, 'fixture.ts');
      fs.writeFileSync(entry, 'export const value = 1;\n');
      process.chdir(directory);
      const builder = new ViteConfigBuilder({
        srcDirs: ['./'],
        testDirs: [],
        exclude: [],
        outDir: './output',
        browser: 'node',
        preserveOutputs: false,
      } as any);
      const preloaded = new Map([
        [norm(path.resolve(entry)), 'export const value = 42;\n'],
      ]);
      const config = builder.createViteConfig([entry], preloaded);
      const plugin = (config.plugins as any[]).find(
        (candidate) => candidate?.name === 'testify-preloaded-sources',
      );
      expect(await plugin.load.call({}, `${norm(path.resolve(entry))}?raw`)).toBeNull();
      config.configFile = false;
      const entryName = Object.keys(config.build!.rolldownOptions!.input as Record<string, string>)[0];
      await build(config);
      const result = await import(
        pathToFileURL(path.join(directory, 'output', `${entryName}.mjs`)).href
      );
      expect(result.value).toBe(42);
    } finally {
      process.chdir(previousCwd);
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
});
