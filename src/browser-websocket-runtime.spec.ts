import {
  getBrowserWebSocketReporterScript,
} from './browser-websocket-runtime';

describe('Browser WebSocket runtime', () => {
  it('receives ordering configuration explicitly', () => {
    const source =
      getBrowserWebSocketReporterScript({
        initialSeed: 42,
        initialRandom: true,
      });

    expect(source).toContain(
      'self.getOrderedSuites(42, true)',
    );

    expect(source).toContain(
      'self.getOrderedSpecs(42, true)',
    );
  });

  it('captures browser async errors and attributes them to the active spec', () => {
    const source =
      getBrowserWebSocketReporterScript({
        initialSeed: 0,
        initialRandom: false,
      });

    expect(source).toContain(
      "window.addEventListener(\n      'unhandledrejection'",
    );

    expect(source).toContain(
      'event.preventDefault();',
    );

    expect(source).toContain(
      "window.addEventListener(\n      'error'",
    );

    expect(source).toContain(
      'this.currentSpecId = null;',
    );

    expect(source).toContain(
      'self.mergePendingSpecFailures(result)',
    );

    expect(source).toContain(
      'self.collectRunLevelFailures(finalResult)',
    );

    expect(source).toContain(
      'self.preRunFailures',
    );

    expect(source).toContain(
      'self.cachedById[result.id]',
    );

    expect(source).toContain(
      "self.ws.binaryType = 'arraybuffer'",
    );

    expect(source).toContain(
      'Jeronimo.encode(prepareForJeronimo(msg))',
    );

    expect(source).toContain(
      'restoreFromJeronimo(Jeronimo.decode(event.data))',
    );
  });

  it('truncates oversized strings before Jeronimo encoding', () => {
    const source = getBrowserWebSocketReporterScript({
      initialSeed: 0,
      initialRandom: false,
    });

    expect(source).toContain('truncateForJeronimo');
    expect(source).toContain('0xffff');
    expect(source).not.toContain('__testify_jeronimo_binary_string__');
  });

  it('distinguishes empty suites from specs when building the catalog', () => {
    const source = getBrowserWebSocketReporterScript({
      initialSeed: 0,
      initialRandom: false,
    });

    expect(source).toContain(
      'if (Array.isArray(child.children))',
    );
    expect(source).not.toContain(
      'child.children && child.children.length > 0',
    );
  });

  it('marks the run finished only after jasmineDone reached the socket', () => {
    const source = getBrowserWebSocketReporterScript({
      initialSeed: 0,
      initialRandom: false,
    });

    // send() reports delivery; an undelivered completion stays pending and is
    // flushed by the reconnect loop instead of being lost behind the
    // no-reconnect-after-finish guard.
    expect(source).toContain(
      'const delivered = self.send(',
    );
    expect(source).toContain(
      'self.pendingFinish = true;',
    );
    expect(source).toContain(
      'if (self.pendingFinish && self.messageQueue.length === 0)',
    );
    expect(source).toContain('self.markFinished()');
    expect(source).toContain("type: 'testify:finished'");
    expect(source).not.toContain(
      '});\n\n    window.jasmineFinished = true;',
    );
  });
});
