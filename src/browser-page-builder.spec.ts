import { BrowserPageBuilder } from './browser-page-builder';
import type { ViteJasmineConfig } from './vite-jasmine-config';

describe('BrowserPageBuilder', () => {
  const config = {
    outDir: 'dist/.vite-jasmine-build',
    htmlOptions: {
      title: 'Testify',
      preludeModules: [],
    },
    jasmineConfig: {
      env: {
        random: false,
        seed: 0,
        stopSpecOnExpectationFailure: false,
      },
    },
  } as unknown as ViteJasmineConfig;

  it('passes static spec files into the static bootstrap', () => {
    const builder =
      new BrowserPageBuilder(config);

    const html = builder.buildStatic([
      'forms.spec.mjs',
      'binding.spec.mjs',
    ]);
    const runtimeHtml = builder.buildStaticRuntime([
      'forms.spec.mjs',
      'binding.spec.mjs',
    ]);

    expect(html).toContain('id="testify-runtime-frame"');
    expect(html).toContain('src="testify-runtime.html"');
    expect(html).not.toContain('forms.spec.mjs');
    expect(html).not.toContain('globalThis.global ??= globalThis;');
    expect(runtimeHtml).toContain(
      'forms.spec.mjs',
    );
    expect(runtimeHtml).toContain(
      'binding.spec.mjs',
    );
    expect(runtimeHtml).toContain(
      'globalThis.global ??= globalThis;',
    );
    expect(runtimeHtml).toContain(
      'jasmine.getEnv().configure({"random":false,"seed":0,"stopOnSpecFailure":false,"autoCleanClosures":false})',
    );
    expect(html).toContain(
      'id="testify-run-exit-hint" hidden',
    );
    expect(html).toContain(
      "type: 'session:exit'",
    );
    expect(html).toContain(
      'runtimeWindow.__testifyHost || runtimeWindow.__testifyForwarder',
    );
    expect(html).toContain(
      'class="testify-report" id="testify-report" hidden',
    );
    expect(html).toContain(
      'data-testify-tab',
    );
    expect(html).toContain(
      'testify-live-suites',
    );
    expect(html).toContain(
      'testify-spec--running',
    );
    expect(runtimeHtml).toContain(
      'window.__testifyCachedById = cachedById;',
    );
    expect(runtimeHtml).toContain(
      'window.__testifyCachedById && window.__testifyCachedById[result.id]',
    );
  });

  it('configures randomized static browser runs before Jasmine starts', () => {
    const builder = new BrowserPageBuilder({
      ...config,
      jasmineConfig: {
        env: {
          random: true,
          seed: 42,
          stopSpecOnExpectationFailure: false,
        },
      },
    });

    const html = builder.buildStaticRuntime(['forms.spec.mjs']);

    expect(html).toContain(
      'jasmine.getEnv().configure({"random":true,"seed":42,"stopOnSpecFailure":false,"autoCleanClosures":false})',
    );
  });

  it('uses the shared BrowserPage renderer for HMR mode', () => {
    const builder =
      new BrowserPageBuilder(config);

    const html = builder.buildHmr();
    const runtimeHtml = builder.buildHmrRuntime();

    expect(html).toContain(
      '<!DOCTYPE html>',
    );
    expect(html).toContain(
      '<title>Testify</title>',
    );
    expect(html).toContain(
      'data:image/x-icon;base64,',
    );
    expect(html).not.toContain(
      'assets/favicon.ico',
    );
    expect(html).toContain('id="testify-runtime-frame"');
    expect(html).not.toContain('globalThis.global ??= globalThis;');
    expect(runtimeHtml).toContain(
      'globalThis.global ??= globalThis;',
    );
  });
  it('shows watch mode guidance and an animated status on the HMR page', () => {
    const builder =
      new BrowserPageBuilder(config);

    const html = builder.buildHmr();

    expect(html).toContain('class="testify-watch"');
    expect(html).toContain('Watching for changes');
    expect(html).toContain('session.tests()');
    expect(html).toContain('session.help()');
    expect(html).toContain('Press <kbd>F12</kbd> to open the DevTools console.');
    expect(html).toContain('Press <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Enter</kbd> to close watch mode.');
    expect(html).toContain("type: 'session:exit'");
    expect(html).toContain('@keyframes testify-watch-pulse');
    expect(html).toContain('prefers-reduced-motion');
    expect(html).toContain('window.__testifyWatchStatus');
    expect(html).toContain('class="jasmine_html-reporter"');
    expect(html).toContain('function getRuntimeWindow()');
    expect(html).toContain("data.type === 'testify:watch-status'");
    expect(html).toContain("Object.defineProperty(window, 'session'");
    expect(html).toContain('runtimeWindow.__testifyHost || runtimeWindow.__testifyForwarder');
  });

  it('isolates the HMR Jasmine runtime in a hidden iframe', () => {
    const builder =
      new BrowserPageBuilder(config);

    const html = builder.buildHmr();
    const runtimeHtml = builder.buildHmrRuntime();

    expect(html).toContain('id="testify-runtime-frame"');
    expect(html).toContain('src="testify-runtime.html"');
    expect(html).not.toContain('HMRClient');
    expect(html).not.toContain('WebSocketEventForwarder');
    expect(html).not.toContain('installTestifyPlayground');
    expect(runtimeHtml).toContain('HMRClient');
    expect(runtimeHtml).toContain('WebSocketEventForwarder');
    expect(runtimeHtml).toContain('installTestifyPlayground');
    expect(runtimeHtml).toContain('testify:watch-status');
    expect(runtimeHtml).toContain('window.__testifyHost = forwarder;');
  });

  it('installs a static Jasmine specFilter for a suite selector', () => {
    const builder = new BrowserPageBuilder({
      ...config,
      selector: { suite: 'Validation' },
    });

    const html = builder.buildStaticRuntime(['forms.spec.mjs']);

    expect(html).toContain('specFilter');
    expect(html).toContain('Validation');
  });

  it('escapes HTML titles and script-breaking suite selectors', () => {
    const builder = new BrowserPageBuilder({
      ...config,
      htmlOptions: {
        title: 'Testify <"suite"> & more',
        preludeModules: [],
      },
      selector: { suite: '</script><img src=x>' },
    });

    const html = builder.buildStatic(['forms.spec.mjs']);
    const runtimeHtml = builder.buildStaticRuntime(['forms.spec.mjs']);

    expect(html).toContain('<title>Testify &lt;&quot;suite&quot;&gt; &amp; more</title>');
    expect(runtimeHtml).toContain('\\u003c/script>\\u003cimg src=x>');
    expect(runtimeHtml).not.toContain('const suiteSelector = "</script>');
  });

});
