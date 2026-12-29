import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { HttpServerManager } from './http-server-manager';

describe('HttpServerManager request handling', () => {
  let tempRoot = '';
  let manager: HttpServerManager | null = null;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-http-'));
    fs.writeFileSync(path.join(tempRoot, 'index.html'), '<html>ok</html>');
  });

  afterEach(async () => {
    await manager?.cleanup();
    manager = null;
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it('serves the request pathname without relying on legacy url.parse', async () => {
    manager = new HttpServerManager({ outDir: tempRoot, port: 0 } as any);
    const server = await manager.startServer();
    const address = server.address() as { port: number };

    const response = await new Promise<string>((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port: address.port,
        path: '/index.html?cacheBust=1',
        headers: { host: `127.0.0.1:${address.port}` },
      }, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => resolve(`${res.statusCode}:${body}`));
      });
      req.on('error', reject);
      req.end();
    });

    expect(response).toBe('200:<html>ok</html>');
  });

  it('rejects malformed request targets without throwing', async () => {
    manager = new HttpServerManager({ outDir: tempRoot, port: 0 } as any);
    const server = await manager.startServer();
    const address = server.address() as { port: number };

    const status = await new Promise<number | undefined>((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port: address.port,
        path: '//',
        headers: { host: `127.0.0.1:${address.port}` },
      }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      });
      req.on('error', reject);
      req.end();
    });

    expect(status).toBe(400);
  });
});
