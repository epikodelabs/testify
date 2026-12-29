import {
  getBrowserHmrClientScript,
} from './browser-hmr-client';

describe('browser HMR registration boundary', () => {
  const source =
    getBrowserHmrClientScript();

  it('imports an updated spec exactly once per HMR application path', () => {
    const importMatches =
      source.match(
        /import\s*\(/g,
      ) ?? [];

    expect(
      importMatches.length,
    ).toBe(1);
  });

  it('detaches old registrations before importing the replacement spec', () => {
    const detachIndex =
      source.indexOf(
        'detachFilePathSuites(filePath);',
      );

    const importIndex =
      source.indexOf(
        'import(',
      );

    expect(detachIndex)
      .toBeGreaterThan(-1);

    expect(importIndex)
      .toBeGreaterThan(detachIndex);
  });

  it('stores the single imported module in the HMR registry', () => {
    expect(source).toContain(
      'moduleRegistry.set(',
    );

    expect(source).not.toContain(
      'let newModule = null',
    );

    expect(source).not.toContain(
      'hotUpdateSpec(update.path, newModule)',
    );
  });

  it('generates syntactically valid browser JavaScript', () => {
    expect(
      () => new Function(source), // NOSONAR - test evaluates generated browser source
    ).not.toThrow();
  });

  it('reports watch page status while loading and updating specs', async () => {
    const watchStatus = jasmine.createSpy('watchStatus');
    const browser = {
      __testifyWatchStatus: watchStatus,
      loadSpecs: jasmine.createSpy('loadSpecs').and.resolveTo(),
      jasmine: {
        getEnv: () => ({ topSuite: () => ({ children: [] }) }),
        getCatalog: () => ({ specs: [], suites: [] }),
      },
    };
    const client = new Function('window', source + '\nreturn window.HMRClient;')(browser); // NOSONAR - test evaluates generated browser source

    await client.handleMessage({
      type: 'hmr:connected',
      specFiles: ['a.spec.mjs'],
    });
    expect(watchStatus).toHaveBeenCalledWith('loading', 'Loading specs...');
    expect(watchStatus).toHaveBeenCalledWith(
      'ready',
      'Watching for changes · 1 spec file loaded',
    );

    watchStatus.calls.reset();
    await client.handleMessage({
      type: 'hmr:update',
      data: { type: 'test-remove', paths: ['a.spec.mjs'] },
    });
    expect(watchStatus).toHaveBeenCalledWith('updated', 'Removed 1 spec file');
  });

  it('waits for initial spec loading before processing an update', async () => {
    let finishLoading!: () => void;
    const loading = new Promise<void>((resolve) => {
      finishLoading = resolve;
    });
    const topSuite = jasmine.createSpy('topSuite').and.returnValue(null);
    const browser = {
      loadSpecs: jasmine.createSpy('loadSpecs').and.returnValue(loading),
      jasmine: { getEnv: () => ({ topSuite }) },
    };
    const client = new Function('window', source + '\nreturn window.HMRClient;')(browser); // NOSONAR - test evaluates generated browser source

    const connected = client.handleMessage({ type: 'hmr:connected', specFiles: ['sample.spec.ts'] });
    const update = client.handleMessage({
      type: 'hmr:update',
      data: { type: 'test-remove', path: 'sample.spec.ts' },
    });

    await Promise.resolve();
    expect(browser.loadSpecs).toHaveBeenCalledWith(['sample.spec.ts']);
    expect(topSuite).not.toHaveBeenCalled();

    finishLoading();
    await Promise.all([connected, update]);
    expect(topSuite).toHaveBeenCalledTimes(1);
  });
});
