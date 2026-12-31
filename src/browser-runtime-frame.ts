export const TESTIFY_RUNTIME_FRAME_ID = 'testify-runtime-frame';
export const TESTIFY_RUNTIME_FILE_NAME = 'testify-runtime.html';
export const TESTIFY_RUNTIME_SOURCE = 'testify-runtime';

export function getRuntimeFrameHtml(): string {
  return (
    `<iframe id="${TESTIFY_RUNTIME_FRAME_ID}" ` +
    `class="testify-runtime-frame" ` +
    `src="${TESTIFY_RUNTIME_FILE_NAME}" ` +
    `title="Test runtime" aria-hidden="true" tabindex="-1" ` +
    `style="position:fixed;top:0;left:0;width:100vw;height:100vh;` +
    `border:0;opacity:0;pointer-events:none"></iframe>`
  );
}

export function getTestRuntimeReportBridgeScript(): string {
  return `
(function() {
  var SOURCE = '${TESTIFY_RUNTIME_SOURCE}';

  function cloneFailedExpectations(list) {
    if (!Array.isArray(list)) return [];
    var result = [];
    for (var i = 0; i < list.length; i++) {
      var expectation = list[i];
      if (!expectation) continue;
      result.push({
        message: expectation.message == null ? '' : String(expectation.message),
        stack: expectation.stack == null ? '' : String(expectation.stack)
      });
    }
    return result;
  }

  function specResult(result) {
    if (!result) return {};
    var cached = window.__testifyCachedById && window.__testifyCachedById[result.id];
    var finalResult = cached
      ? Object.assign({}, cached, {
          id: result.id,
          description: result.description || cached.description,
          fullName: result.fullName || cached.fullName,
          filename: result.filename || cached.filename
        })
      : result;
    return {
      id: finalResult.id,
      description: finalResult.description,
      fullName: finalResult.fullName,
      filename: finalResult.filename,
      status: finalResult.status,
      duration: finalResult.duration,
      pendingReason: finalResult.pendingReason,
      failedExpectations: cloneFailedExpectations(finalResult.failedExpectations)
    };
  }

  function suiteResult(result) {
    if (!result) return {};
    return {
      id: result.id,
      description: result.description,
      fullName: result.fullName,
      status: result.status,
      failedExpectations: cloneFailedExpectations(result.failedExpectations)
    };
  }

  function startedResult(result) {
    return {
      totalSpecsDefined: result && result.totalSpecsDefined,
      jasmineVersion: window.jasmine && window.jasmine.version
    };
  }

  function doneResult(result) {
    if (!result) return {};
    return {
      totalTime: result.totalTime,
      overallStatus: result.overallStatus,
      order: result.order
        ? { random: !!result.order.random, seed: result.order.seed }
        : undefined,
      failedExpectations: cloneFailedExpectations(result.failedExpectations)
    };
  }

  function post(name, payload) {
    if (!window.parent || window.parent === window) return;
    window.parent.postMessage({
      source: SOURCE,
      type: 'testify:report',
      event: name,
      payload: payload
    }, '*');
  }

  function TestifyReportBridge() {}

  TestifyReportBridge.prototype.jasmineStarted = function(result) {
    post('jasmineStarted', startedResult(result));
  };
  TestifyReportBridge.prototype.suiteStarted = function(result) {
    post('suiteStarted', {
      id: result && result.id,
      description: result && result.description,
      fullName: result && result.fullName
    });
  };
  TestifyReportBridge.prototype.suiteDone = function(result) {
    post('suiteDone', suiteResult(result));
  };
  TestifyReportBridge.prototype.specStarted = function(spec) {
    post('specStarted', {
      id: spec && spec.id,
      description: spec && spec.description,
      fullName: spec && spec.fullName
    });
  };
  TestifyReportBridge.prototype.specDone = function(result) {
    post('specDone', specResult(result));
  };
  TestifyReportBridge.prototype.jasmineDone = function(result) {
    post('jasmineDone', doneResult(result));
  };

  window.TestifyReportBridge = TestifyReportBridge;
})();
`;
}

export function getTestRuntimeWatchStatusBridgeScript(): string {
  return `
(function() {
  window.__testifyWatchStatus = function(state, message) {
    if (!window.parent || window.parent === window) return;
    window.parent.postMessage({
      source: '${TESTIFY_RUNTIME_SOURCE}',
      type: 'testify:watch-status',
      state: state || null,
      message: typeof message === 'string' ? message : null
    }, '*');
  };
})();
`;
}
