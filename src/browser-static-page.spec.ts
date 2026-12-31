import {
  BrowserPageBuilder,
} from './browser-page-builder';

describe('static browser page compatibility', () => {
  it('preserves the v1 parser-time boot sequence', () => {
    const builder =
      new BrowserPageBuilder({
        outDir: './dist',
        htmlOptions: {
          title: 'Jasmine Test Runner',
          preludeModules: [],
        },
        jasmineConfig: {
          env: {
            random: false,
            seed: 0,
            stopSpecOnExpectationFailure:
              false,
          },
        },
      } as any);

    const html =
      builder.buildStaticRuntime([
        'fixture.spec.mjs',
      ]);

    const boot0 =
      html.indexOf(
        'boot0.js',
      );

    const moduleScript =
      html.indexOf(
        '<script type="module">',
      );

    const specImport =
      html.indexOf(
        'import "./fixture.spec.mjs";',
      );

    expect(boot0)
      .toBeGreaterThan(-1);

    expect(html)
      .not.toContain(
        'boot1.js',
      );

    expect(moduleScript)
      .toBeGreaterThan(
        boot0,
      );

    expect(specImport)
      .toBeGreaterThan(
        moduleScript,
      );

    expect(html)
      .toContain(
        'jasmine.getEnv().execute()',
      );

    expect(html)
      .not.toContain(
        "document.createElement('script')",
      );
  });

  it('applies the documented per-spec timeout to the page environment', () => {
    const builder =
      new BrowserPageBuilder({
        outDir: './dist',
        htmlOptions: {
          title: 'Jasmine Test Runner',
          preludeModules: [],
        },
        jasmineConfig: {
          env: {
            random: false,
            seed: 0,
            stopSpecOnExpectationFailure:
              false,
            timeout: 5000,
          },
        },
      } as any);

    const html =
      builder.buildStaticRuntime([
        'fixture.spec.mjs',
      ]);

    expect(html)
      .toContain(
        'jasmine.DEFAULT_TIMEOUT_INTERVAL = 5000;',
      );
  });

  it('leaves the Jasmine default timeout untouched without env.timeout', () => {
    const builder =
      new BrowserPageBuilder({
        outDir: './dist',
        htmlOptions: {
          title: 'Jasmine Test Runner',
          preludeModules: [],
        },
        jasmineConfig: {
          env: {
            random: false,
            seed: 0,
            stopSpecOnExpectationFailure:
              false,
          },
        },
      } as any);

    const html =
      builder.buildStaticRuntime([
        'fixture.spec.mjs',
      ]);

    expect(html)
      .not.toContain(
        'DEFAULT_TIMEOUT_INTERVAL',
      );
  });
});
