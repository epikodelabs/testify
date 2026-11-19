import {
  BrowserManager,
} from './browser-manager';
import type {
  ViteJasmineConfig,
} from './vite-jasmine-config';
import { logger } from './logger';
import { EXIT_CODES } from './exit-codes';

describe('BrowserManager headed startup', () => {
  function createManager(): BrowserManager {
    return new BrowserManager({
      browser: 'chrome',
      headless: false,
    } as ViteJasmineConfig);
  }

  it('classifies browser launch failures as configuration errors', async () => {
    spyOn(logger, 'println');
    spyOn(logger, 'error');
    const manager = createManager();
    (manager as any).ensureBrowserInstalled = async () => {};
    const failure = new Error(
      'browser launch failed',
    );

    (manager as any).getPlaywright =
      async () => ({
        chromium: {
          async launch() {
            throw failure;
          },
        },
      });

    await expectAsync(
      manager.openBrowser(8888),
    ).toBeRejectedWith(jasmine.objectContaining({
      exitCode: EXIT_CODES.CONFIG_ERROR,
      cause: failure,
    }));

    expect(
      (manager as any).currentBrowser,
    ).toBeNull();
    expect(
      (manager as any).currentPage,
    ).toBeNull();
  });

  it('closes and clears a browser when navigation fails', async () => {
    spyOn(logger, 'println');
    spyOn(logger, 'error');
    const manager = createManager();
    (manager as any).ensureBrowserInstalled = async () => {};
    const failure = new Error(
      'navigation failed',
    );
    let closes = 0;

    const browser = {
      isConnected: () => true,
      async close() {
        closes++;
      },
      async newPage() {
        return {
          async goto() {
            throw failure;
          },
          on() {},
        };
      },
    };

    (manager as any).getPlaywright =
      async () => ({
        chromium: {
          async launch() {
            return browser;
          },
        },
      });

    await expectAsync(
      manager.openBrowser(8888),
    ).toBeRejectedWith(failure);

    expect(closes).toBe(1);
    expect(
      (manager as any).currentBrowser,
    ).toBeNull();
    expect(
      (manager as any).currentPage,
    ).toBeNull();
  });

  it('installs the managed Chromium revision before opening the chrome alias', async () => {
    spyOn(logger, 'println');
    spyOn(logger, 'error');
    const manager = createManager();
    const install = spyOn<any>(manager, 'ensureBrowserInstalled').and.resolveTo();
    const browser = {
      async newPage() {
        return { async goto() {}, on() {} };
      },
    };

    const playwright = {
      chromium: { async launch() { return browser; } },
    };
    (manager as any).getPlaywright = async () => playwright;

    await manager.openBrowser(8888);

    expect(install).toHaveBeenCalledWith(
      playwright.chromium,
      'chromium',
    );
  });

  it('selects the matching Playwright installer target for every browser engine', () => {
    const manager = createManager();
    const playwright = {
      chromium: {},
      firefox: {},
      webkit: {},
    } as any;

    expect(
      (manager as any).resolveBrowserType(playwright, 'chromium').installName,
    ).toBe('chromium');
    expect(
      (manager as any).resolveBrowserType(playwright, 'chrome').installName,
    ).toBe('chromium');
    expect(
      (manager as any).resolveBrowserType(playwright, 'firefox').installName,
    ).toBe('firefox');
    expect(
      (manager as any).resolveBrowserType(playwright, 'webkit').installName,
    ).toBe('webkit');
    expect(
      (manager as any).resolveBrowserType(playwright, 'safari').installName,
    ).toBe('webkit');
  });

  it('buffers page errors during a completed headless run instead of logging over live results', async () => {
    const errorSpy = spyOn(logger, 'error');
    spyOn(logger, 'warn');
    spyOn(logger, 'println');
    const manager = new BrowserManager({
      browser: 'chrome',
      headless: true,
      jasmineConfig: {
        env: {
          timeout: 1000,
        },
      },
    } as ViteJasmineConfig);

    const handlers = new Map<string, (...args: any[]) => void>();
    const probeOptions: any[] = [];
    const page = {
      setDefaultTimeout() {},
      on(event: string, handler: (...args: any[]) => void) {
        handlers.set(event, handler);
      },
      async goto() {
        handlers.get('pageerror')?.(
          new Error('rejected from spec'),
        );
      },
      async waitForFunction(...args: any[]) {
        probeOptions.push(args[2]);
      },
    };
    const browser = {
      async newPage() {
        return page;
      },
      async close() {},
    };
    const browserType = {
      async launch() {
        return browser;
      },
    };

    await expectAsync(
      manager.runHeadlessBrowserTests(
        browserType as any,
        8888,
      ),
    ).toBeResolvedTo(true);

    expect(errorSpy).not.toHaveBeenCalled();

    // The jasmineFinished probe is a whole-run backstop; it must not inherit
    // the per-spec timeout (env.timeout) or healthy long suites would be
    // aborted mid-run once their total wall time crossed that budget.
    const completionProbe = probeOptions[probeOptions.length - 1];
    expect(completionProbe?.timeout).toBeGreaterThan(0);
    expect(completionProbe?.timeout).not.toBe(1000);
  });


  it('logs buffered page errors when the headless browser session itself fails', async () => {
    const errorSpy = spyOn(logger, 'error');
    spyOn(logger, 'warn');
    spyOn(logger, 'println');
    const manager = new BrowserManager({
      browser: 'chrome',
      headless: true,
      jasmineConfig: {
        env: {
          timeout: 1000,
        },
      },
    } as ViteJasmineConfig);

    const handlers = new Map<string, (...args: any[]) => void>();
    const sessionFailure =
      new Error('browser session failed');
    const page = {
      setDefaultTimeout() {},
      on(event: string, handler: (...args: any[]) => void) {
        handlers.set(event, handler);
      },
      async goto() {
        handlers.get('pageerror')?.(
          new Error('rejected before jasmine completed'),
        );
      },
      async waitForFunction() {
        throw sessionFailure;
      },
    };
    const browser = {
      async newPage() {
        return page;
      },
      async close() {},
    };
    const browserType = {
      async launch() {
        return browser;
      },
    };

    await expectAsync(
      manager.runHeadlessBrowserTests(
        browserType as any,
        8888,
      ),
    ).toBeRejectedWith(
      sessionFailure,
    );

    expect(
      errorSpy.calls.allArgs()
        .flat()
        .join('\n'),
    ).toContain(
      'rejected before jasmine completed',
    );
  });

});
