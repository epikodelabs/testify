import {
  BrowserPageBuilder,
} from './browser-page-builder';
import {
  getJasmineBrowserAssets,
} from './jasmine-browser-assets';
import type {
  ViteJasmineConfig,
} from './vite-jasmine-config';

describe('BrowserPageBuilder static reporter bridge', () => {
  it('includes the WebSocket reporter and static spec imports', () => {
    const jasmineAssets =
      getJasmineBrowserAssets();

    const builder =
      new BrowserPageBuilder({
        outDir:
          'dist/.vite-jasmine-build',
        htmlOptions: {
          title: 'Testify',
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
      } as unknown as ViteJasmineConfig);

    const html =
      builder.buildStatic([
        'forms.spec.mjs',
      ]);
    const runtimeHtml =
      builder.buildStaticRuntime([
        'forms.spec.mjs',
      ]);

    expect(html).toContain('id="testify-runtime-frame"');
    expect(html).toContain('src="testify-runtime.html"');
    expect(html).not.toContain('WebSocketEventForwarder');
    expect(html).not.toContain(jasmineAssets.jasmineScriptUrl);
    expect(html).not.toContain('import "./forms.spec.mjs";');

    expect(runtimeHtml).toContain(
      'WebSocketEventForwarder',
    );

    expect(runtimeHtml).toContain(
      jasmineAssets.jasmineScriptUrl,
    );

    expect(runtimeHtml).toContain(
      jasmineAssets.jasmineHtmlScriptUrl,
    );

    expect(runtimeHtml).toContain(
      jasmineAssets.primaryBootScriptUrl,
    );
    expect(runtimeHtml).toContain(
      'jasmine.getEnv().execute()',
    );

    expect(runtimeHtml).toContain(
      jasmineAssets.cssUrl,
    );

    expect(runtimeHtml).toContain(
      'import "./forms.spec.mjs";',
    );

    // The forwarder must connect before the deferred module script evaluates
    // spec imports, so a top-level import failure still reports completion.
    expect(runtimeHtml.indexOf('new WebSocketEventForwarder()'))
      .toBeLessThan(runtimeHtml.indexOf('<script type="module">'));

    const cachedHtml = builder.buildStaticRuntime(
      ['forms.spec.mjs'],
      [{ fullName: 'forms works', status: 'passed' }],
    );
    expect(cachedHtml).toContain(
      'window.__testifyCachedResults = [{"fullName":"forms works","status":"passed"}];',
    );
  });
});
