import {
  ViteConfigBuilder,
} from './vite-config-builder';

describe('ViteConfigBuilder Node mode', () => {
  it('uses a multi-entry ESM build with Node/SSR resolution semantics', () => {
    const builder =
      new ViteConfigBuilder({
        srcDirs: ['./src'],
        testDirs: ['./src'],
        outDir:
          './dist/.vite-jasmine-build',
        browser: 'node',
        jasmineConfig: {
          env: {
            random: false,
            seed: 0,
            stopSpecOnExpectationFailure:
              false,
          },
        },
      } as any);

    const config =
      builder.createViteConfig([
        './src/example.ts',
      ]);

    expect(
      config.build?.ssr,
    ).toBeTrue();

    expect(
      config.build?.modulePreload,
    ).toBeFalse();

    const rolldown =
      config.build
        ?.rolldownOptions as any;

    expect(
      rolldown.input,
    ).toBeDefined();

    expect(
      rolldown.output
        .entryFileNames,
    ).toBe(
      '[name].mjs',
    );

    expect(
      typeof rolldown.external,
    ).toBe(
      'function',
    );
  });
});