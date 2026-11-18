import {
  createNodeRunnerModuleSource,
} from './node-runner-module-source';
import type {
  ViteJasmineConfig,
} from './vite-jasmine-config';

describe('Node runner module source', () => {
  it('generates a planned Node runner', () => {
    const source =
      createNodeRunnerModuleSource({
        jasmineCoreUrl:
          'file:///jasmine.js',
        imports:
          "        await import('./forms.spec.mjs');",
        config: {
          jasmineConfig: {
            env: {
              random: false,
              seed: 0,
              stopSpecOnExpectationFailure:
                false,
            },
          },
        } as unknown as ViteJasmineConfig,
      });

    expect(source).toContain(
      'createExecutionPlan(',
    );

    expect(source).toContain(
      'executeNodePlan(',
    );

    expect(source).toContain(
      "./forms.spec.mjs",
    );

    expect(source).toContain(
      'function __name(target, value)',
    );
  });

  it('applies env.timeout as the Jasmine per-spec timeout interval', () => {
    const source =
      createNodeRunnerModuleSource({
        jasmineCoreUrl:
          'file:///jasmine.js',
        imports:
          "        await import('./forms.spec.mjs' + runNonce);",
        config: {
          jasmineConfig: {
            env: {
              random: false,
              seed: 0,
              stopSpecOnExpectationFailure:
                false,
              timeout: 7500,
            },
          },
        } as unknown as ViteJasmineConfig,
      });

    expect(source).toContain(
      'jasmineRuntime.jasmineInstance.DEFAULT_TIMEOUT_INTERVAL = 7500;',
    );
  });

  it('omits the per-spec timeout line when env.timeout is absent', () => {
    const source =
      createNodeRunnerModuleSource({
        jasmineCoreUrl:
          'file:///jasmine.js',
        imports: '',
        config: {
          jasmineConfig: {
            env: {
              random: false,
              seed: 0,
              stopSpecOnExpectationFailure:
                false,
            },
          },
        } as unknown as ViteJasmineConfig,
      });

    expect(source).not.toContain(
      'DEFAULT_TIMEOUT_INTERVAL',
    );
  });

  it('keeps process lifecycle concerns out of the generated runner', () => {
    const source =
      createNodeRunnerModuleSource({
        jasmineCoreUrl:
          'file:///jasmine.js',
        imports: '',
        config: {
          jasmineConfig: {
            env: {
              random: false,
              seed: 0,
              stopSpecOnExpectationFailure:
                false,
            },
          },
        } as unknown as ViteJasmineConfig,
      });

    expect(source).not.toContain(
      "process.on(",
    );

    expect(source).not.toContain(
      "process.exit(",
    );

    expect(source).not.toContain(
      "pathToFileURL",
    );

    expect(source).toContain(
      'export async function run(',
    );

    expect(source).not.toContain(
      'new Promise(',
    );
  });

  it('does not read process environment or patch console in generated runtime', () => {
    const source =
      createNodeRunnerModuleSource({
        jasmineCoreUrl:
          'file:///jasmine.js',
        imports: '',
        config: {
          jasmineConfig: {
            env: {
              random: false,
              seed: 0,
              stopSpecOnExpectationFailure:
                false,
            },
          },
        } as unknown as ViteJasmineConfig,
      });

    expect(source).not.toContain(
      'TS_TEST_RUNNER_SUPPRESS_CONSOLE_LOGS',
    );

    expect(source).not.toContain(
      'process.env',
    );

    expect(source).not.toContain(
      'restoreConsole',
    );

    expect(source).not.toContain(
      'console[method] = () => {}',
    );
  });

  it('contains the metadata dependency required by TestCatalog', () => {
    const source =
      createNodeRunnerModuleSource({
        jasmineCoreUrl:
          'file:///jasmine.js',
        imports: '',
        config: {
          jasmineConfig: {
            env: {
              random: false,
              seed: 0,
              stopSpecOnExpectationFailure:
                false,
            },
          },
        } as unknown as ViteJasmineConfig,
      });

    expect(source).toContain(
      'function getTestifyFile(',
    );

    expect(source).toContain(
      'function createTestCatalogFromJasmineEnv(',
    );

    expect(
      source.indexOf(
        'function getTestifyFile(',
      ),
    ).toBeLessThan(
      source.indexOf(
        'function createTestCatalogFromJasmineEnv(',
      ),
    );
  });

  it('embeds test selection helpers so generated Node runners can honor CLI selectors', () => {
    const source = createNodeRunnerModuleSource({
      jasmineCoreUrl: 'file:///jasmine-core.js',
      imports: '',
      config: {
        srcDirs: [],
        testDirs: [],
        exclude: [],
        outDir: 'dist',
        preserveOutputs: false,
      },
    });

    expect(source).toContain('function resolveTestSelector');
    expect(source).toContain('function fileSelectorMatches');
    expect(
      source.match(/function createTestCatalogIndex\(/g)?.length,
    ).toBe(1);
  });

});
