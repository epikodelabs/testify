import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ViteJasmineConfig } from './vite-jasmine-config';
import { resolveBrowserPreludeModules } from './prelude-modules';
import { createBrowserPage } from './browser-page';
import { getBrowserRuntimeScript } from './browser-runtime';
import { getBrowserJasmineRegistrationPatchScript } from './browser-jasmine-runtime';
import { getBrowserWebSocketReporterScript } from './browser-websocket-runtime';
import { getBrowserHmrClientScript } from './browser-hmr-client';
import { getBrowserBootstrapScript } from './browser-bootstrap-runtime';
import {
  getWatchPageHtml,
  getWatchPageStatusScript,
  getWatchPageStyles,
} from './browser-watch-page';
import {
  getTestRunPageExitScript,
  getTestRunPageHtml,
  getTestRunPageStyles,
  getTestRunReportScript,
} from './browser-test-run-page';
import { getJasmineBrowserAssets } from './jasmine-browser-assets';
import {
  getRuntimeFrameHtml,
  getTestRuntimeReportBridgeScript,
  getTestRuntimeWatchStatusBridgeScript,
} from './browser-runtime-frame';
import { generateRandomSeed } from './execution-plan';

function resolveEmbeddedFaviconHref():
  string | null {
  const __filename =
    fileURLToPath(import.meta.url);
  const __dirname =
    path.dirname(__filename);
  const candidatePaths = [
    path.resolve(
      process.cwd(),
      'assets/favicon.ico',
    ),
    path.resolve(
      __dirname,
      '../assets/favicon.ico',
    ),
  ];

  for (const candidatePath of candidatePaths) {
    if (!fs.existsSync(candidatePath)) {
      continue;
    }

    const base64 =
      fs.readFileSync(
        candidatePath,
      ).toString('base64');

    return (
      'data:image/x-icon;base64,' +
      base64
    );
  }

  return null;
}

export class BrowserPageBuilder {
  private readonly faviconHref =
    resolveEmbeddedFaviconHref();
  private readonly jasmineAssets =
    getJasmineBrowserAssets();
  private initialSeedValue:
    number | undefined;

  constructor(
    private readonly config: ViteJasmineConfig,
  ) {}

  buildStatic(
    _specFiles: string[],
    _cachedSpecResults: readonly unknown[] = [],
  ): string {
    const pageTitle =
      this.config.htmlOptions?.title ||
      'Jasmine Test Runner';

    return createBrowserPage({
      title: pageTitle,
      faviconTag:
        this.getFaviconTag(),
      headStyles: [
        getTestRunPageStyles(),
      ],
      bodyHtml:
        getTestRunPageHtml(pageTitle) +
        getRuntimeFrameHtml(),
      headScripts: [
        `<script>
${getTestRunPageExitScript()}
</script>`,
        `<script>
${getTestRunReportScript()}
</script>`,
      ],
    });
  }

  buildStaticRuntime(
    specFiles: string[],
    cachedSpecResults: readonly unknown[] = [],
  ): string {
    const moduleImports = [
      ...this.getPreludeModules(),
      ...specFiles.map(
        (file) => './' + file,
      ),
    ]
      .map(
        (modulePath) =>
          `import ${JSON.stringify(modulePath)};`,
      )
      .join('\n');
    const cachedResultsJson = JSON.stringify(cachedSpecResults)
      .replace(/</g, '\\u003c');

    const websocketReporter =
      getBrowserWebSocketReporterScript({
        initialSeed:
          this.getInitialSeed(),
        initialRandom:
          this.config.jasmineConfig?.env
            ?.random ?? false,
      });
    const jasmineEnv =
      this.config.jasmineConfig?.env ?? {};
    const staticJasmineConfiguration = JSON.stringify({
      random: jasmineEnv.random ?? false,
      seed: this.getInitialSeed(),
      stopOnSpecFailure:
        jasmineEnv.stopSpecOnExpectationFailure ?? false,
      autoCleanClosures: false,
    });
    const perSpecTimeoutScript =
      this.getPerSpecTimeoutScript();
    const splitBoot = this.jasmineAssets.bootScriptUrls.length > 1;
    const bootScriptUrls = splitBoot
      ? this.jasmineAssets.bootScriptUrls.slice(0, 1)
      : this.jasmineAssets.bootScriptUrls;

    return createBrowserPage({
      title: 'Testify runtime',
      faviconTag: '',
      headStyles: [
        `<link rel="stylesheet" href="${this.jasmineAssets.cssUrl}">`,
      ],
      bodyHtml: '<div class="jasmine_html-reporter"></div>',
      headScripts: [
        this.getBrowserGlobalShim(),
        `<script src="${this.jasmineAssets.jasmineScriptUrl}"></script>`,
        `<script src="${this.jasmineAssets.jasmineHtmlScriptUrl}"></script>`,
        ...bootScriptUrls.map(
          (url) =>
            `<script src="${url}"></script>`,
        ),
        `<script>
${websocketReporter}

window.__testifyCachedResults = ${cachedResultsJson};

${getTestRuntimeReportBridgeScript()}

const forwarder =
  new WebSocketEventForwarder();

window.__testifyForwarder = forwarder;

forwarder.connect();

jasmine
  .getEnv()
  .addReporter(
    new TestifyReportBridge(),
  );

jasmine
  .getEnv()
  .addReporter(
    forwarder,
  );
</script>`,
        `<script type="module">
${perSpecTimeoutScript}

jasmine.getEnv().configure(${staticJasmineConfiguration});

${moduleImports}

${this.getStaticSuiteFilterScript()}

(() => {
  const forwarder = window.__testifyForwarder;
  const cachedSpecResults = Array.isArray(window.__testifyCachedResults)
    ? window.__testifyCachedResults
    : [];
  if (!forwarder || cachedSpecResults.length === 0) return;
  const env = jasmine.getEnv();
  const currentFilter = env.configuration?.().specFilter ?? env.specFilter;
  const isSelected = (spec) =>
    typeof currentFilter === 'function' ? currentFilter(spec) : true;
  const remaining = cachedSpecResults.slice();
  const cachedById = {};
  const matched = [];
  for (const spec of forwarder.getAllSpecs()) {
    if (!isSelected(spec)) continue;
    const fullName = typeof spec.getFullName === 'function'
      ? spec.getFullName()
      : spec.description;
    // This replay scans ALL cached results globally, so match on fullName
    // first; the description fallback cross-binds duplicate descriptions
    // ("should create") across files. Use it only for legacy entries without
    // a fullName, and only when unambiguous.
    let index = remaining.findIndex((cached) =>
      cached && cached.fullName === fullName
    );
    if (index === -1) {
      const byDescription = remaining.filter((cached) =>
        cached && !cached.fullName && cached.description === spec.description
      );
      if (byDescription.length === 1) index = remaining.indexOf(byDescription[0]);
    }
    if (index === -1) continue;
    const [cached] = remaining.splice(index, 1);
    cachedById[spec.id] = cached;
    matched.push(cached);
  }
  if (Object.keys(cachedById).length === 0) return;
  window.__testifyCachedById = cachedById;
  forwarder.setCachedResults(cachedById, matched);
  env.configure({
    specFilter: (spec) => {
      if (cachedById[spec.id]) return false;
      return isSelected(spec);
    },
  });
})();

window.__testifyForwarder?.sendUserAgent?.();

${splitBoot ? `const executeJasmine = () => jasmine.getEnv().execute();
if (document.readyState === 'complete') {
  setTimeout(executeJasmine, 0);
} else {
  window.addEventListener('load', executeJasmine, { once: true });
}` : ''}
</script>`,
      ],
    });
  }

  buildHmr(): string {
    return createBrowserPage({
      title:
        this.config.htmlOptions?.title ||
        'Jasmine Test Runner (HMR)',
      faviconTag: this.getFaviconTag(),
      headStyles: [
        getWatchPageStyles(),
      ],
      bodyHtml:
        getWatchPageHtml() +
        getRuntimeFrameHtml(),
      inlineScripts: [
        getWatchPageStatusScript(),
      ],
    });
  }

  buildHmrRuntime(): string {
    return createBrowserPage({
      title: 'Testify runtime',
      faviconTag: '',
      headStyles: [
        `<link rel="stylesheet" href="${this.jasmineAssets.cssUrl}">`,
      ],
      bodyHtml: '<div class="jasmine_html-reporter"></div>',
      headScripts: [
        `<script src="${this.jasmineAssets.jasmineScriptUrl}"></script>`,
        `<script src="${this.jasmineAssets.jasmineHtmlScriptUrl}"></script>`,
      ],
      inlineScripts: [
        getTestRuntimeWatchStatusBridgeScript(),
        this.getBrowserGlobalShimScript(),
        getBrowserJasmineRegistrationPatchScript(),
        getBrowserWebSocketReporterScript({
          initialSeed:
            this.getInitialSeed(),
          initialRandom:
            this.config.jasmineConfig?.env
              ?.random ?? false,
        }),
        getBrowserHmrClientScript(),
        this.getPerSpecTimeoutScript(),
        getBrowserBootstrapScript({
          preludeModules:
            this.getPreludeModules(),
          jasmineBootScriptUrl:
            this.jasmineAssets
              .primaryBootScriptUrl,
        }),
        this.getRuntimeScript(),
      ],
    });
  }


  private getStaticSuiteFilterScript(): string {
    const selector =
      typeof this.config.selector === 'object' &&
      !(this.config.selector instanceof RegExp)
        ? this.config.selector.suite
        : undefined;

    if (!selector) return '';

    const toInlineScriptJson = (value: string): string =>
      JSON.stringify(value).replace(/</g, '\\u003c');

    const matcher =
      selector instanceof RegExp
        ? `const suiteMatcher = new RegExp(${toInlineScriptJson(selector.source)}, ${toInlineScriptJson(selector.flags)});
const matchesSuite = (...values) => values.some((value) => {
  if (!value) return false;
  suiteMatcher.lastIndex = 0;
  return suiteMatcher.test(value);
});`
        : `const suiteSelector = ${toInlineScriptJson(selector)};
const matchesSuite = (...values) => values.some((value) =>
  value === suiteSelector || value?.includes(suiteSelector)
);`;

    return `${matcher}
const selectedSpecIds = new Set();
const collectSpecs = (suite) => {
  for (const child of suite?.children ?? []) {
    if (Array.isArray(child?.children)) {
      collectSpecs(child);
    } else if (typeof child?.id === 'string') {
      selectedSpecIds.add(child.id);
    }
  }

};
const visitSuites = (suite, isRoot = false) => {
  if (!isRoot && matchesSuite(
    suite?.description,
    typeof suite?.getFullName === 'function' ? suite.getFullName() : undefined,
  )) {
    collectSpecs(suite);
    return;
  }

  for (const child of suite?.children ?? []) {
    if (Array.isArray(child?.children)) {
      visitSuites(child, false);
    }
  }
};
visitSuites(jasmine.getEnv().topSuite(), true);
jasmine.getEnv().configure({
  specFilter: (spec) => selectedSpecIds.has(spec.id),
});
if (selectedSpecIds.size === 0) {
  // The suite selector matched nothing: without this signal the run reports
  // zero tests with exit code 0 and CI stays green on a typo'd selector.
  window.__testifyForwarder?.send?.({
    type: 'selectorMatchedNothing',
    timestamp: Date.now(),
  });
}`;
  }

  /**
   * Apply the documented per-spec timeout (CLI --timeout, env.timeout) to the
   * page's Jasmine environment. Jasmine has no env.configure() option for it;
   * the namespace-level DEFAULT_TIMEOUT_INTERVAL is what each spec deadline
   * is read from.
   */
  private getPerSpecTimeoutScript(): string {
    const timeout = this.config.jasmineConfig?.env?.timeout;
    if (typeof timeout !== 'number' || !Number.isFinite(timeout) || timeout <= 0) {
      return '';
    }
    // The HMR page boots Jasmine asynchronously (the bootstrap script polls
    // for jasmineRequire and injects the boot scripts), so a bare assignment
    // here ran before window.jasmine existed and died as a silent
    // ReferenceError — --timeout never applied in watch mode. Retry until
    // boot defines the namespace; on the static page it applies immediately.
    return `(() => {
  const applyPerSpecTimeout = () => {
    if (!window.jasmine) {
      setTimeout(applyPerSpecTimeout, 10);
      return;
    }
    window.jasmine.DEFAULT_TIMEOUT_INTERVAL = ${timeout};
  };
  applyPerSpecTimeout();
})();`;
  }

  /** Provide Node's common global alias before any bundled browser module. */
  private getBrowserGlobalShim(): string {
    return `<script>${this.getBrowserGlobalShimScript()}</script>`;
  }

  private getBrowserGlobalShimScript(): string {
    return `globalThis.global ??= globalThis;
globalThis.process ??= { env: {} };
globalThis.process.env ??= {};
globalThis.process.env.NODE_ENV ??= 'test';
globalThis.process.env.DEV ??= false;`;
  }

  private getPreludeModules(): string[] {
    return resolveBrowserPreludeModules(
      this.config,
    );
  }

  /**
   * Seed embedded into the generated page scripts. Memoized so the WebSocket
   * reporter and the runtime session share one seed per page; a random run
   * without a usable seed gets one generated (falsy seeds are treated as
   * unspecified, matching jasmine's Order).
   */
  private getInitialSeed(): number {
    if (this.initialSeedValue === undefined) {
      const env =
        (this.config.jasmineConfig?.env as any) ??
        {};
      const seed: number =
        env.random === true && !env.seed
          ? generateRandomSeed()
          : (env.seed ?? 0);
      this.initialSeedValue = seed;
    }

    return this.initialSeedValue;
  }

  private getRuntimeScript(): string {
    return getBrowserRuntimeScript({
      stopOnSpecFailure:
        this.config.jasmineConfig?.env
          ?.stopSpecOnExpectationFailure ??
        false,
      initialSeed:
        this.getInitialSeed(),
      initialRandom:
        this.config.jasmineConfig?.env
          ?.random ?? false,
    });
  }

  private getFaviconTag(): string {
    if (!this.faviconHref) {
      return '';
    }

    return (
      '<link rel="icon" href="' +
      this.faviconHref +
      '" ' +
      'type="image/x-icon" />'
    );
  }
}
