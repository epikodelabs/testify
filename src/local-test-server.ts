import { randomBytes } from 'node:crypto';
import type { IncomingMessage, Server } from 'node:http';

export const TEST_SERVER_HOST = '127.0.0.1';
const tokens = new WeakMap<Server, string>();

export function testServerHost(server: Server): string | undefined {
  const address = server.address();
  if (!address || typeof address === 'string') return undefined;
  return address.port === 80 ? TEST_SERVER_HOST : `${TEST_SERVER_HOST}:${address.port}`;
}

function sessionCookie(server: Server): string {
  const address = server.address();
  const port = address && typeof address !== 'string' ? address.port : 80;
  let token = tokens.get(server);
  if (!token) {
    token = randomBytes(32).toString('hex');
    tokens.set(server, token);
  }
  return `testify-session-${port}=${token}`;
}

export function testSessionCookie(server: Server): string {
  return `${sessionCookie(server)}; Path=/; HttpOnly; SameSite=Strict`;
}

export function isTestSessionUpgrade(server: Server, request: IncomingMessage): boolean {
  const host = testServerHost(server);
  if (!host || request.headers.host !== host || request.headers.origin !== `http://${host}`) {
    return false;
  }
  return request.headers.cookie?.split(';').some(cookie => cookie.trim() === sessionCookie(server)) ?? false;
}
