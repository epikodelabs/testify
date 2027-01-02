import http from 'node:http';
import { WebSocketManager } from './websocket-manager';

describe('WebSocketManager', () => {
  it('emits userAgent details after updating the reporter', async () => {
    const userAgent = jasmine.createSpy('userAgent');
    const manager = new WebSocketManager(
      { scanDir: async () => [] } as any,
      { outDir: 'dist' } as any,
      http.createServer(),
      {
        userAgent,
        jasmineStarted() {},
        suiteStarted() {},
        specStarted() {},
        specDone() {},
        suiteDone() {},
        jasmineDone() {},
      } as any,
    );
    const emitted: unknown[] = [];
    manager.on('userAgent', (value: unknown) => emitted.push(value));
    const data = { userAgent: 'Chrome/120', orderedSuites: [], orderedSpecs: [] };

    (manager as any).handleWebSocketMessage({ type: 'userAgent', data });

    expect(userAgent).toHaveBeenCalledOnceWith(data, [], []);
    expect(emitted).toEqual([data]);
    await manager.cleanup();
  });

  it('forwards Jasmine start metadata rather than the WebSocket envelope', async () => {
    const jasmineStarted = jasmine.createSpy('jasmineStarted');
    const manager = new WebSocketManager(
      { scanDir: async () => [] } as any,
      { outDir: 'dist' } as any,
      http.createServer(),
      {
        jasmineStarted,
        suiteStarted() {},
        specStarted() {},
        specDone() {},
        suiteDone() {},
        jasmineDone() {},
      },
    );

    const suiteInfo = {
      totalSpecsDefined: 1,
      order: { random: true, seed: '42' },
    };
    (manager as any).handleWebSocketMessage({
      type: 'jasmineStarted',
      data: suiteInfo,
    });

    expect(jasmineStarted).toHaveBeenCalledOnceWith(suiteInfo);
    await manager.cleanup();
  });

  it('treats jasmineDone global failures as an unsuccessful run', async () => {
    const manager =
      new WebSocketManager(
        {
          scanDir: async () => [],
        } as any,
        {
          outDir: 'dist',
        } as any,
        http.createServer(),
        {
          jasmineStarted() {},
          suiteStarted() {},
          specStarted() {},
          specDone() {},
          suiteDone() {},
          jasmineDone() {},
        },
      );

    const completion =
      new Promise<any>((resolve) => {
        manager.once(
          'testsCompleted',
          resolve,
        );
      });

    (manager as any).handleWebSocketMessage({
      type: 'jasmineStarted',
    });

    (manager as any).handleWebSocketMessage({
      type: 'jasmineDone',
      overallStatus: 'passed',
      failedExpectations: [{
        message:
          'Unhandled promise rejection: Error: authorization service unavailable',
      }],
    });

    await expectAsync(completion)
      .toBeResolvedTo(
        jasmine.objectContaining({
          success: false,
          hasPending: false,
        }),
      );

    await manager.cleanup();
  });

  it('treats suiteDone afterAll failures as an unsuccessful run', async () => {
    const manager = new WebSocketManager(
      { scanDir: async () => [] } as any,
      { outDir: 'dist' } as any,
      http.createServer(),
      {
        jasmineStarted() {},
        suiteStarted() {},
        specStarted() {},
        specDone() {},
        suiteDone() {},
        jasmineDone() {},
      },
    );

    const completion = new Promise<any>((resolve) => {
      manager.once('testsCompleted', resolve);
    });

    (manager as any).handleWebSocketMessage({ type: 'jasmineStarted' });
    (manager as any).handleWebSocketMessage({
      type: 'suiteDone',
      id: 'suite1',
      failedExpectations: [{ message: 'afterAll teardown failed' }],
    });
    (manager as any).handleWebSocketMessage({
      type: 'jasmineDone',
      overallStatus: 'passed',
      failedExpectations: [],
    });

    await expectAsync(completion).toBeResolvedTo(
      jasmine.objectContaining({
        success: false,
        hasPending: false,
      }),
    );

    await manager.cleanup();
  });

  it('emits testsCompleted even when the reporter jasmineDone hook throws', async () => {
    const manager = new WebSocketManager(
      { scanDir: async () => [] } as any,
      { outDir: 'dist' } as any,
      http.createServer(),
      {
        jasmineStarted() {},
        suiteStarted() {},
        specStarted() {},
        specDone() {},
        suiteDone() {},
        jasmineDone() {
          throw new Error('reporter rendering boom');
        },
      },
    );

    const completion = new Promise<any>((resolve) => {
      manager.once('testsCompleted', resolve);
    });

    (manager as any).handleWebSocketMessage({ type: 'jasmineStarted' });
    (manager as any).handleWebSocketMessage({
      type: 'jasmineDone',
      overallStatus: 'passed',
      failedExpectations: [],
    });

    // Without isolating the reporter call, the throw skipped the emit and the
    // runner waited out its completion timeout as INTERNAL_ERROR.
    await expectAsync(completion).toBeResolvedTo(
      jasmine.objectContaining({ success: true }),
    );

    await manager.cleanup();
  });

  it('handles malformed null or missing-data messages without throwing', async () => {
    const userAgent = jasmine.createSpy('userAgent');
    const manager = new WebSocketManager(
      { scanDir: async () => [] } as any,
      { outDir: 'dist' } as any,
      http.createServer(),
      {
        userAgent,
        jasmineStarted() {},
        suiteStarted() {},
        specStarted() {},
        specDone() {},
        suiteDone() {},
        jasmineDone() {},
      } as any,
    );

    expect(() => (manager as any).handleWebSocketMessage(null)).not.toThrow();
    expect(() => (manager as any).handleWebSocketMessage({ type: 'userAgent' })).not.toThrow();
    expect(userAgent).toHaveBeenCalledOnceWith(undefined, undefined, undefined);

    await manager.cleanup();
  });
});
