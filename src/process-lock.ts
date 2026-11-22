import * as fs from 'fs';
import * as path from 'path';
import { randomBytes } from 'node:crypto';
import { createConnection, createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { logger } from './logger';
import { ProcessLockMessages } from './log-messages';
import { norm } from './utils';
import { EXIT_CODES, ExitCodeError } from './exit-codes';

export class ProcessLock {
  private pidFile: string;
  private ownerRecord = String(process.pid);
  private stopServer?: Server;

  constructor(projectPath?: string, port?: number, lockDir?: string) {
    const cwd = norm(path.resolve(lockDir ?? process.cwd()));
    const parts: string[] = ['testify'];
    if (projectPath) {
      const sanitized = norm(path.resolve(projectPath))
        // Keep the drive letter so same-named paths on different drives stay
        // distinct, but never emit a raw colon: on Windows a colon inside the
        // final path component turns the write into an NTFS alternate data
        // stream (invisible to readdir, so cleanOutputDirectory deletes the
        // live lock) and fails outright with EINVAL on exFAT/SMB volumes.
        .replace(/^([a-zA-Z]):\//, '$1_')
        .replace(/^\//, '')
        .replace(/\//g, '_');
      parts.push(sanitized);
    }
    if (port !== undefined) {
      parts.push(String(port));
    }
    this.pidFile = path.join(cwd, `.${parts.join('-')}.pid`);
  }

  async acquire(exclusive = true, stop?: () => void): Promise<void> {
    if (exclusive) await this.releasePrevious();

    if (stop) {
      const token = randomBytes(16).toString('hex');
      const server = createServer(socket => {
        let request = '';
        socket.setEncoding('utf8');
        socket.setTimeout(1000, () => socket.destroy());
        socket.on('error', error => logger.error(String(error)));
        socket.on('data', chunk => {
          request += chunk;
          if (request.length >= token.length) {
            if (request === token) socket.end('ok', stop);
            else socket.destroy();
          }
        });
      });
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(this.stopAddress(token), () => {
          server.removeListener('error', reject);
          resolve();
        });
      });
      server.unref();
      this.stopServer = server;
      this.ownerRecord = JSON.stringify({ pid: process.pid, token });
    }

    try {
      fs.mkdirSync(path.dirname(this.pidFile), { recursive: true });
      fs.writeFileSync(this.pidFile, this.ownerRecord, { encoding: 'utf8', flag: exclusive ? 'wx' : 'w', mode: 0o600 });
    } catch (error) {
      this.stopServer?.close();
      this.stopServer = undefined;
      throw error;
    }
  }

  releaseSync(): void {
    this.stopServer?.close();
    this.stopServer = undefined;
    try {
      if (this.readLock() === this.ownerRecord) {
        this.unlinkPidFileSync();
      }
    } catch (error) {
      logger.error(String(error));
    }
  }

  private stopAddress(token: string): string {
    return process.platform === 'win32'
      ? '\\\\.\\pipe\\testify-' + token
      : path.join(tmpdir(), 'testify-' + token + '.sock');
  }

  private async releasePrevious(): Promise<void> {
    try {
      const raw = this.readLock();
      if (raw === undefined) return;
      const record = raw.startsWith('{') ? JSON.parse(raw) : { pid: Number(raw) };
      const { pid, token } = record;
      if (Number.isSafeInteger(pid) && pid > 0 && await this.isAlive(pid)) {
        if (pid === process.pid || typeof token !== 'string' || !/^[0-9a-f]{32}$/.test(token)) {
          throw new Error('The live lock owner cannot be verified. Stop it manually or choose a different port.');
        }
        await this.requestStop(token);
        const deadline = Date.now() + 6000;
        while (this.readLock() === raw) {
          if (Date.now() >= deadline) throw new Error(ProcessLockMessages.couldNotTerminate(pid));
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        return;
      }
      if (this.readLock() === raw) this.unlinkPidFileSync();
    } catch (error) {
      throw new ExitCodeError(EXIT_CODES.CONFIG_ERROR, 'Unable to acquire the previous Testify process lock: ' + String(error), { cause: error });
    }
  }

  private readLock(): string | undefined {
    try {
      return fs.readFileSync(this.pidFile, 'utf8').trim();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  private requestStop(token: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const socket = createConnection(this.stopAddress(token));
      let response = '';
      socket.setEncoding('utf8');
      socket.setTimeout(1000, () => socket.destroy(new Error('Previous Testify process did not respond.')));
      socket.once('connect', () => socket.write(token));
      socket.once('error', reject);
      socket.on('data', chunk => { response += chunk; });
      socket.once('end', () => {
        if (response === 'ok') resolve();
        else reject(new Error('Previous Testify process did not acknowledge shutdown.'));
      });
    });
  }

  private unlinkPidFileSync(): void {
    try {
      fs.unlinkSync(this.pidFile);
    } catch (error: any) {
      if (error?.code === 'ENOENT') {
        return;
      }
      throw error;
    }
  }

  private async isAlive(pid: number): Promise<boolean> {
    try {
      process.kill(pid, 0);
      return true;
    } catch (error: any) {
      if (error.code === 'ESRCH') return false;
      if (error.code === 'EPERM') return true;
      throw error;
    }
  }

  getPidFilePath(): string {
    return this.pidFile;
  }
}
