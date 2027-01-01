import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ViteConfigBuilder,
} from './vite-config-builder';
import { norm } from './utils';

describe('ViteConfigBuilder Node externals', () => {
  it('keeps package dependencies external in Node builds', () => {
    const directory =
      fs.mkdtempSync(
        path.join(
          os.tmpdir(),
          'testify-node-external-',
        ),
      );

    const previousCwd =
      process.cwd();

    try {
      fs.writeFileSync(
        path.join(
          directory,
          'package.json',
        ),
        JSON.stringify({
          dependencies: {
            playwright: '1.0.0',
          },
          devDependencies: {
            vite: '8.0.0',
          },
        }),
      );

      process.chdir(
        directory,
      );

      const builder =
        new ViteConfigBuilder({
          srcDirs: ['./src'],
          testDirs: ['./tests'],
          exclude: [],
          outDir: './dist',
          browser: 'node',
          preserveOutputs: false,
        } as any);

      const config =
        builder.createViteConfig([]);

      const external =
        config.build
          ?.rolldownOptions
          ?.external as
            ((id: string) => boolean);

      expect(
        external('playwright'),
      ).toBeTrue();

      expect(
        external(
          'playwright/lib/index',
        ),
      ).toBeTrue();

      expect(
        external('vite'),
      ).toBeTrue();

      expect(
        external('./local-module'),
      ).toBeFalse();

      expect(external('@oxc-project/runtime/helpers/decorate')).toBeFalse();
      expect(external('@oxc-project/runtime/helpers/esm/decorate')).toBeFalse();
      expect(external('@oxc-project/runtime-other/helpers/decorate')).toBeTrue();

    } finally {
      process.chdir(
        previousCwd,
      );

      fs.rmSync(
        directory,
        {
          recursive: true,
          force: true,
        },
      );
    }
  });

  it('does not externalize package dependencies for browser builds', () => {
    const builder =
      new ViteConfigBuilder({
        srcDirs: ['./src'],
        testDirs: ['./tests'],
        exclude: [],
        outDir: './dist',
        browser: 'chrome',
        preserveOutputs: false,
      } as any);

    const config =
      builder.createViteConfig([]);

    expect(
      config.build
        ?.rolldownOptions
        ?.external,
    ).toBeUndefined();
  });

  it('keeps query imports on local modules for Vite transformations', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-query-import-'));
    const previousCwd = process.cwd();

    try {
      const codecPath = path.join(directory, 'src', 'codec.ts');
      const specPath = path.join(directory, 'tests', 'codec.spec.ts');
      fs.mkdirSync(path.dirname(codecPath), { recursive: true });
      fs.mkdirSync(path.dirname(specPath), { recursive: true });
      fs.writeFileSync(codecPath, 'export const codec = 1;\n');
      fs.writeFileSync(specPath, 'describe("codec", () => {});\n');
      process.chdir(directory);

      const builder = new ViteConfigBuilder({
        srcDirs: ['./src'],
        testDirs: ['./tests'],
        exclude: [],
        outDir: './dist',
        browser: 'chrome',
        preserveOutputs: false,
      } as any);
      const config = builder.createViteConfig([codecPath, specPath]);
      const plugin = (config.plugins as any[]).find(
        (candidate) => candidate?.name === 'testify-local-output-external',
      );

      const rawResult = await plugin.resolveId.call(
        { resolve: async () => ({ id: `${norm(codecPath)}?raw` }) },
        './codec.ts?raw',
        specPath,
      );
      expect(rawResult).toBeNull();

      const moduleResult = await plugin.resolveId.call(
        { resolve: async () => ({ id: norm(codecPath) }) },
        './codec',
        specPath,
      );
      expect(moduleResult).toEqual({
        id: jasmine.stringMatching(/^\.\/codec__[0-9a-f]+\.mjs$/),
        external: true,
      });
    } finally {
      process.chdir(previousCwd);
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });

  it('preserves Node package externalization when viteConfig adds external entries', () => {
    const builder = new ViteConfigBuilder({
      srcDirs: ['./src'],
      testDirs: ['./tests'],
      exclude: [],
      outDir: './dist',
      browser: 'node',
      preserveOutputs: false,
      viteConfig: {
        build: {
          rolldownOptions: {
            external: ['custom-pkg'],
          },
        },
      },
    } as any);

    const config = builder.createViteConfig([]);
    const external = config.build?.rolldownOptions?.external as (id: string) => boolean;

    expect(external('vite')).toBeTrue();
    expect(external('playwright')).toBeTrue();
    expect(external('custom-pkg')).toBeTrue();
    expect(external('@oxc-project/runtime/helpers/esm/decorate')).toBeFalse();
  });
});
