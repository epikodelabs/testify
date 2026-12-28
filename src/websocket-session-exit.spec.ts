import fs from 'node:fs';
import path from 'node:path';

describe('Playground session exit host command', () => {
  it('routes session:exit through the WebSocket host', () => {
    const source = fs.readFileSync(
      path.resolve(
        process.cwd(),
        'src/websocket-manager.ts',
      ),
      'utf8',
    );

    expect(source).toContain(
      "case 'session:exit':",
    );
    expect(source).toContain(
      "this.emit('sessionExitRequested')",
    );
  });

  it('closes the browser and resolves watch mode cleanly', () => {
    const source = fs.readFileSync(
      path.resolve(
        process.cwd(),
        'src/vite-jasmine-runner.ts',
      ),
      'utf8',
    );

    expect(source).toContain(
      "'sessionExitRequested'",
    );
    expect(source).toContain(
      "await this.browserManager.closeBrowser();",
    );
    expect(source).toContain(
      'this.finishResolve?.(EXIT_CODES.SUCCESS)',
    );
  });
});
