import {
  TESTIFY_RUNTIME_FILE_NAME,
  TESTIFY_RUNTIME_FRAME_ID,
  TESTIFY_RUNTIME_SOURCE,
  getRuntimeFrameHtml,
  getTestRuntimeReportBridgeScript,
  getTestRuntimeWatchStatusBridgeScript,
} from './browser-runtime-frame';

describe('Browser runtime frame bridge', () => {
  it('embeds the runtime in a hidden same-origin iframe', () => {
    const html = getRuntimeFrameHtml();

    expect(html).toContain(`id="${TESTIFY_RUNTIME_FRAME_ID}"`);
    expect(html).toContain(`src="${TESTIFY_RUNTIME_FILE_NAME}"`);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('left:0');
    expect(html).toContain('pointer-events:none');
  });

  it('posts sanitized report events to the parent frame', () => {
    const messages: any[] = [];
    const browser: any = {
      __testifyCachedById: {
        cached: {
          description: 'cached spec',
          fullName: 'Suite cached spec',
          filename: 'a.spec.ts',
          status: 'passed',
          duration: 12,
          failedExpectations: [],
        },
      },
      jasmine: { version: '6.3.0' },
      parent: {
        postMessage: (data: any) => messages.push(data),
      },
    };

    new Function(
      'window',
      getTestRuntimeReportBridgeScript(),
    )(browser); // NOSONAR - test evaluates generated browser source
    const bridge = new browser.TestifyReportBridge();
    bridge.jasmineStarted({ totalSpecsDefined: 2 });
    bridge.specDone({
      id: 'cached',
      description: 'cached spec',
      fullName: 'Suite cached spec',
      status: 'excluded',
      duration: 0,
      failedExpectations: [],
    });

    expect(messages[0]).toEqual(
      jasmine.objectContaining({
        source: TESTIFY_RUNTIME_SOURCE,
        type: 'testify:report',
        event: 'jasmineStarted',
      }),
    );
    expect(messages[0].payload.jasmineVersion).toBe('6.3.0');
    expect(messages[1].event).toBe('specDone');
    expect(messages[1].payload.status).toBe('passed');
    expect(messages[1].payload.duration).toBe(12);
  });

  it('forwards watch status updates to the parent frame', () => {
    const messages: any[] = [];
    const browser: any = {
      parent: {
        postMessage: (data: any) => messages.push(data),
      },
    };

    new Function(
      'window',
      getTestRuntimeWatchStatusBridgeScript(),
    )(browser); // NOSONAR - test evaluates generated browser source
    browser.__testifyWatchStatus('ready', 'Watching for changes');

    expect(messages).toEqual([{
      source: TESTIFY_RUNTIME_SOURCE,
      type: 'testify:watch-status',
      state: 'ready',
      message: 'Watching for changes',
    }]);
  });
});
