import { getBrowserJeronimoRuntimeSource } from './browser-jeronimo-runtime';

export interface BrowserWebSocketReporterScriptOptions {
  initialSeed: number;
  initialRandom: boolean;
}

export function getBrowserWebSocketReporterScript(
  options: BrowserWebSocketReporterScriptOptions,
): string {
  const {
    initialSeed: seed,
    initialRandom: random,
  } = options;

  return `
${getBrowserJeronimoRuntimeSource()}

const __testifyJeronimoLargeStringBytes = 60000;
const __testifyJeronimoStringChunkBytes = 500000;
const __testifyJeronimoBinaryStringMarker = '__testify_jeronimo_binary_string__';
const __testifyJeronimoEncoder = new TextEncoder();
const __testifyJeronimoDecoder = new TextDecoder();

function prepareForJeronimo(value, ancestors) {
  if (typeof value === 'string') {
    const bytes = __testifyJeronimoEncoder.encode(value);
    if (bytes.byteLength <= __testifyJeronimoLargeStringBytes) return value;
    const chunks = [];
    for (let offset = 0; offset < bytes.byteLength; offset += __testifyJeronimoStringChunkBytes) {
      chunks.push(bytes.slice(offset, offset + __testifyJeronimoStringChunkBytes));
    }
    const wrapped = {};
    wrapped[__testifyJeronimoBinaryStringMarker] = chunks;
    return wrapped;
  }
  if (typeof value === 'function') return undefined;
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date || ArrayBuffer.isView(value)) return value;
  const active = ancestors || new Set();
  if (active.has(value)) return '[Circular]';
  active.add(value);
  let result;
  if (Array.isArray(value)) {
    result = value.map((item) => prepareForJeronimo(item, active));
  } else if (value instanceof Map) {
    result = new Map(Array.from(value, ([key, item]) => [
      prepareForJeronimo(key, active),
      prepareForJeronimo(item, active),
    ]));
  } else if (value instanceof Set) {
    result = new Set(Array.from(value, (item) => prepareForJeronimo(item, active)));
  } else {
    result = {};
    for (const key of Object.keys(value)) {
      const item = value[key];
      if (typeof item === 'function') continue;
      result[key] = prepareForJeronimo(item, active);
    }
  }
  active.delete(value);
  return result;
}

function restoreFromJeronimo(value) {
  if (Array.isArray(value)) return value.map(restoreFromJeronimo);
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date || ArrayBuffer.isView(value)) return value;
  if (value instanceof Map) {
    return new Map(Array.from(value, ([key, item]) => [
      restoreFromJeronimo(key),
      restoreFromJeronimo(item),
    ]));
  }
  if (value instanceof Set) {
    return new Set(Array.from(value, restoreFromJeronimo));
  }
  const keys = Object.keys(value);
  if (keys.length === 1 && keys[0] === __testifyJeronimoBinaryStringMarker) {
    const chunks = value[keys[0]];
    if (Array.isArray(chunks)) {
      const byteChunks = chunks.map((chunk) =>
        chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk)
      );
      const total = byteChunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
      const combined = new Uint8Array(total);
      let offset = 0;
      for (const chunk of byteChunks) {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return __testifyJeronimoDecoder.decode(combined);
    }
  }
  const restored = {};
  for (const [key, item] of Object.entries(value)) {
    restored[key] = restoreFromJeronimo(item);
  }
  return restored;
}

function WebSocketEventForwarder() {
  this.ws = null;
  this.connected = false;
  this.intentionallyClosed = false;
  this.messageQueue = [];
  this.pendingFinish = false;
  this.currentSpecId = null;
  this.pendingSpecFailures = new Map();
  this.globalFailures = [];
  this.preRunFailures = [];
  this.cachedById = {};
  this.cachedResults = [];
  this.hasStarted = false;
  this.attributedFailureSignatures = new Set();
  this.errorHooksInstalled = false;

  const self = this;

  this.failureSignature = function (failure) {
    return [
      failure?.message || '',
      failure?.stack || '',
    ].join('\\n@@\\n');
  };

  this.dedupeFailures = function (failures, excludedSignatures) {
    const seen = new Set();
    const deduped = [];

    for (const failure of failures || []) {
      const signature = self.failureSignature(failure);
      if (excludedSignatures?.has(signature) || seen.has(signature)) {
        continue;
      }

      seen.add(signature);
      deduped.push(failure);
    }

    return deduped;
  };

  this.describeThrownValue = function (value) {
    if (value instanceof Error) {
      return {
        message: value.message || String(value),
        stack: value.stack || value.message || String(value),
      };
    }

    if (value && typeof value === 'object') {
      const message =
        typeof value.message === 'string'
          ? value.message
          : (() => {
              try {
                return JSON.stringify(value);
              } catch (error) {
                console.error('Testify runtime error:', error);
                return String(value);
              }
            })();

      return {
        message,
        stack:
          typeof value.stack === 'string'
            ? value.stack
            : undefined,
      };
    }

    return {
      message:
        typeof value === 'string'
          ? value
          : String(value),
      stack: undefined,
    };
  };

  this.createFailure = function (type, value) {
    const details =
      self.describeThrownValue(value);

    return {
      matcherName: '',
      passed: false,
      globalErrorType: type,
      message: details.message,
      stack: details.stack,
    };
  };

  this.recordAsyncFailure = function (type, value) {
    const failure =
      self.createFailure(type, value);
    const signature =
      self.failureSignature(failure);

    if (self.currentSpecId) {
      const pending =
        self.pendingSpecFailures.get(
          self.currentSpecId,
        ) ?? [];

      if (
        !pending.some(
          (entry) =>
            self.failureSignature(entry) === signature,
        )
      ) {
        pending.push(failure);
        self.pendingSpecFailures.set(
          self.currentSpecId,
          pending,
        );
      }

      self.attributedFailureSignatures.add(
        signature,
      );
      return;
    }

    if (!self.hasStarted) {
      if (
        !self.preRunFailures.some(
          (entry) =>
            self.failureSignature(entry) === signature,
        )
      ) {
        self.preRunFailures.push(failure);
      }
      return;
    }

    if (
      self.globalFailures.some(
        (entry) =>
          self.failureSignature(entry) === signature,
      )
    ) {
      return;
    }

    self.globalFailures.push(failure);
  };

  this.installErrorHooks = function () {
    if (self.errorHooksInstalled) {
      return;
    }

    self.errorHooksInstalled = true;

    window.addEventListener(
      'unhandledrejection',
      (event) => {
        // Testify owns presentation of this failure. Prevent the browser's
        // default console emission so Playwright does not print a duplicate
        // diagnostic through the live TEST RESULTS surface.
        event.preventDefault();

        self.recordAsyncFailure(
          'unhandledRejection',
          event.reason,
        );
      },
    );

    window.addEventListener(
      'error',
      (event) => {
        if (event.error) {
          self.recordAsyncFailure(
            'error',
            event.error,
          );
          return;
        }

        const location =
          typeof event.filename === 'string' && event.filename
            ? event.filename + ':' + event.lineno + ':' + event.colno
            : undefined;

        self.recordAsyncFailure(
          'error',
          {
            message:
              event.message || 'Uncaught browser error',
            stack: location,
          },
        );
      },
    );
  };

  this.mergePendingSpecFailures = function (result) {
    const pending =
      self.pendingSpecFailures.get(result.id) ?? [];

    self.pendingSpecFailures.delete(
      result.id,
    );

    if (!pending.length) {
      return result;
    }

    return {
      ...result,
      status: 'failed',
      failedExpectations:
        self.dedupeFailures([
          ...(Array.isArray(result.failedExpectations)
            ? result.failedExpectations
            : []),
          ...pending,
        ]),
    };
  };

  this.collectRunLevelFailures = function (result) {
    return self.dedupeFailures(
      [
        ...(
          Array.isArray(result?.failedExpectations)
            ? result.failedExpectations
            : []
        ),
        ...self.globalFailures,
        ...self.preRunFailures,
      ],
      self.attributedFailureSignatures,
    );
  };

  this.installErrorHooks();

  this.sendUserAgent = function () {
    self.send({
      type: 'userAgent',
      data: {
        userAgent: navigator.userAgent,
        appName: navigator.appName,
        appVersion: navigator.appVersion,
        platform: navigator.platform,
        vendor: navigator.vendor,
        language: navigator.language,
        languages: navigator.languages,
        orderedSuites: self.getOrderedSuites(${seed}, ${random}).map(suite => ({
          id: suite.id,
          description: suite.description,
          fullName: suite.getFullName ? suite.getFullName() : suite.description
        })),
        orderedSpecs: self.getOrderedSpecs(${seed}, ${random}).map(spec => ({
          id: spec.id,
          description: spec.description,
          fullName: spec.getFullName ? spec.getFullName() : spec.description
        }))
      },
      timestamp: Date.now()
    });
  };

  this.markFinished = function () {
    if (window.jasmineFinished) return;
    window.jasmineFinished = true;
    if (window.parent && window.parent !== window) {
      try {
        window.parent.postMessage({
          source: 'testify-runtime',
          type: 'testify:finished'
        }, '*');
      } catch (error) {
        console.error('Failed to notify parent frame that the run finished:', error);
      }
    }
  };

  this.connect = function () {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = protocol + '//' + window.location.host;

    self.ws = new WebSocket(wsUrl);
    self.ws.binaryType = 'arraybuffer';

    self.ws.onopen = () => {
      self.connected = true;
      console.log('WebSocket connected to', wsUrl);

      while (self.messageQueue.length > 0) {
        const msg = self.messageQueue.shift();
        self.send(msg);
      }

      // A jasmineDone that only reached the offline queue must be published
      // before the runner is told the page finished; the reconnect loop kept
      // the socket alive for exactly this flush.
      if (self.pendingFinish && self.messageQueue.length === 0) {
        self.pendingFinish = false;
        self.markFinished();
      }
    };

    self.ws.onclose = () => {
      self.connected = false;
      console.log('WebSocket disconnected');
      // Never reconnect after an intentional close (non-HMR pages close the
      // socket after jasmineDone) or once the run has finished: a fresh socket
      // would re-send state and race the runner's browser teardown.
      if (self.intentionallyClosed || (window.jasmineFinished && !window.HMRClient)) {
        return;
      }
      setTimeout(() => self.connect(), 1000);
    };

    self.ws.onerror = (err) => {
      self.connected = false;
      console.error('WebSocket error:', err);
    };

    self.ws.onmessage = async (event) => {
      try {
        const message = restoreFromJeronimo(Jeronimo.decode(event.data));
        if (window.HMRClient && (message.type === 'hmr:connected' || message.type === 'hmr:update')) {
          await window.HMRClient.handleMessage(message);
        } else if (message.type === 'hmr:error') {
          // Surface watcher/rebuild failures in the page too; otherwise the
          // browser keeps running stale specs with no visible indication.
          console.error('🔥 HMR error on server:', message.error);
          if (typeof window.__testifyWatchStatus === 'function') {
            window.__testifyWatchStatus(
              'error',
              'HMR error: ' + (message.error || 'rebuild failed'),
            );
          }
        }
      } catch (err) {
        console.error('Failed to handle WebSocket message:', err);
      }
    };
  };

  this.send = function (msg) {
    if (self.connected && self.ws && self.ws.readyState === WebSocket.OPEN) {
      try {
        self.ws.send(Jeronimo.encode(prepareForJeronimo(msg)));
        return true;
      } catch (err) {
        console.error('Failed to send WebSocket message:', err);
        return false;
      }
    }
    self.messageQueue.push(msg);
    return false;
  };

  this.getAllSpecs = function () {
    const allSpecs = [];
    function collect(suite) {
      suite.children.forEach((child) => {
        // Jasmine suites always own a children array, including empty
        // suites. A spec has no such array. Checking array length incorrectly
        // treats an empty suite as a spec, inflating the advertised count.
        if (Array.isArray(child.children)) {
          collect(child);
        } else {
          allSpecs.push(child);
        }
      });
    }
    
    const env = jasmine?.getEnv?.();
    if (env) collect(env.topSuite());
    return allSpecs;
  };

  this.getAllSuites = function () {
    const allSuites = [];
    function collect(suite) {
      allSuites.push(suite);
      suite.children.forEach((child) => {
        if (Array.isArray(child.children)) {
          collect(child);
        }
      });
    }
    
    const env = jasmine?.getEnv?.();
    if (env) collect(env.topSuite());
    return allSuites;
  };

  this.getOrderedSpecs = function (seed, random) {
    const allSpecs = self.getAllSpecs();
    if (!random) return allSpecs;

    const OrderCtor = jasmine.Order;
    if (typeof OrderCtor === 'function') {
      try {
        const order = new OrderCtor({ random, seed });
        if (typeof order.sort === 'function') {
          return order.sort(allSpecs);
        }
      } catch (err) {
        console.error('Failed to create jasmine.Order:', err);
      }
    }
    return allSpecs;
  };

  this.getOrderedSuites = function (seed, random) {
    const allSuites = self.getAllSuites();
    if (!random) return allSuites;

    const OrderCtor = jasmine.Order;
    if (typeof OrderCtor === 'function') {
      try {
        const order = new OrderCtor({ random, seed });
        if (typeof order.sort === 'function') {
          return order.sort(allSuites);
        }
      } catch (err) {
        console.error('Failed to create jasmine.Order for suites:', err);
      }
    }
    return allSuites;
  };

  // Jasmine reporter hooks
  this.setCachedResults = function (cachedById, cachedResults) {
    self.cachedById = cachedById || {};
    self.cachedResults = cachedResults || [];
  };

  this.jasmineStarted = function (config) {
    self.hasStarted = true;
    self.currentSpecId = null;
    self.pendingSpecFailures.clear();
    self.globalFailures = [];
    self.attributedFailureSignatures.clear();

    self.send({
      type: 'jasmineStarted',
      data: config,
      timestamp: Date.now()
    });
  };

  this.suiteStarted = function (suite) {
    self.send({
      type: 'suiteStarted',
      id: suite.id,
      description: suite.description,
      fullName: suite.fullName,
      timestamp: Date.now()
    });
  };

  this.specStarted = function (spec) {
    self.currentSpecId = spec.id;

    self.send({
      type: 'specStarted',
      id: spec.id,
      description: spec.description,
      fullName: spec.fullName,
      timestamp: Date.now()
    });
  };

  this.specDone = function (result) {
    const mergedResult =
      self.mergePendingSpecFailures(result);
    const cached = result
      ? self.cachedById[result.id]
      : undefined;

    if (self.currentSpecId === result.id) {
      self.currentSpecId = null;
    }

    const reportResult = cached
      ? {
          ...cached,
          id: result.id,
          description: result.description ?? cached.description,
          fullName: result.fullName ?? cached.fullName,
          filename: result.filename ?? cached.filename,
        }
      : mergedResult;

    self.send({
      type: 'specDone',
      ...reportResult,
      timestamp: Date.now()
    });
  };

  this.suiteDone = function (suite) {
    self.send({
      type: 'suiteDone',
      id: suite.id,
      description: suite.description,
      fullName: suite.fullName,
      // Nested afterAll failures are reported only here; without forwarding
      // them the runner reports a green run for a failed suite teardown.
      failedExpectations: Array.isArray(suite.failedExpectations)
        ? suite.failedExpectations
        : [],
      timestamp: Date.now()
    });
  };

  this.jasmineDone = function (result) {
    self.currentSpecId = null;

    const hasCachedFailure = self.cachedResults.some((cached) =>
      cached && (cached.status === 'failed' || cached.overallStatus === 'failed')
    );
    const finalResult = hasCachedFailure && result
      ? { ...result, overallStatus: 'failed' }
      : result;
    const coverage = globalThis.__coverage__;
    const delivered = self.send({
      type: 'jasmineDone',
      ...finalResult,
      failedExpectations:
        self.collectRunLevelFailures(finalResult),
      // Send the coverage map as a structured value: the Jeronimo binary
      // protocol encodes objects natively, so there is no JSON string step.
      coverage: coverage ?? null,
      timestamp: Date.now()
    });

    // The runner polls jasmineFinished and then tears the page down, and
    // onclose never reconnects once it is set — so only mark the run finished
    // after the completion message actually reached the socket. If it sits in
    // the offline queue, keep reconnecting; the flush in onopen publishes it.
    // The socket stays open after completion so the result page can send
    // session:exit when the user presses the close key combination.
    if (delivered) {
      self.markFinished();
    } else {
      self.pendingFinish = true;
    }
  };
}
`;
}
