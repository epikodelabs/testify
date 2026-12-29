import * as http from 'node:http';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { ViteJasmineConfig } from './vite-jasmine-config';
import { EXIT_CODES, ExitCodeError } from './exit-codes';
import { norm } from './utils';
import { logger } from './logger';
import { HttpServerMessages } from './log-messages';
import { TEST_SERVER_HOST, testServerHost, testSessionCookie } from './local-test-server';
import { resolveJasmineBrowserAssetDir } from './jasmine-browser-assets';

interface ResolvedRequestPath {
  rootDir: string;
  resolvedPath: string;
}

interface StaticPathRoots {
  outDir: string;
  workspaceNodeModulesDir: string;
  vendorDir: string;
  assetDirs: string[];
  jasmineAssetDir: string | null;
}

export function resolveStaticRequestPath(
  filePath: string,
  roots: StaticPathRoots,
): ResolvedRequestPath {
  if (
    filePath.startsWith(
      '/__testify/jasmine/',
    )
  ) {
    const relativePath =
      filePath.replace(
        /^\/__testify\/jasmine\//,
        '',
      );
    const jasmineAssetDir =
      roots.jasmineAssetDir ??
      path.resolve(
        roots.vendorDir,
        'jasmine-core/lib/jasmine-core',
      );

    return {
      rootDir: jasmineAssetDir,
      resolvedPath: path.normalize(
        path.resolve(
          jasmineAssetDir,
          relativePath,
        ),
      ),
    };
  }

  if (filePath.startsWith('/node_modules/')) {
    const relativePath =
      filePath.replace(
        /^\/node_modules\//,
        '',
      );

    const resolvedCandidate = [
      roots.workspaceNodeModulesDir,
      roots.vendorDir,
    ]
      .map((candidateRoot) => ({
        rootDir: candidateRoot,
        resolvedPath: path.resolve(
          candidateRoot,
          relativePath,
        ),
      }))
      .find((candidate) => {
        let realRoot: string;
        let realPath: string;

        try {
          realRoot = fs.realpathSync(
            path.resolve(
              candidate.rootDir,
            ),
          );
          realPath = fs.realpathSync(
            path.resolve(
              candidate.resolvedPath,
            ),
          );
        } catch (error) {
          return false;
        }

        return (
          realPath === realRoot ||
          realPath.startsWith(
            realRoot + path.sep,
          )
        );
      });

    return {
      rootDir:
        resolvedCandidate?.rootDir ??
        roots.workspaceNodeModulesDir,
      resolvedPath: path.normalize(
        resolvedCandidate?.resolvedPath ??
          path.resolve(
            roots.workspaceNodeModulesDir,
            relativePath,
          ),
      ),
    };
  }

  if (filePath === '/favicon.ico') {
    const faviconCandidate =
      roots.assetDirs
        .map((assetDir) => ({
          rootDir: assetDir,
          resolvedPath: path.resolve(
            assetDir,
            'favicon.ico',
          ),
        }))
        .find((candidate) => {
          let realRoot: string;
          let realPath: string;

          try {
            realRoot = fs.realpathSync(
              path.resolve(
                candidate.rootDir,
              ),
            );
            realPath = fs.realpathSync(
              path.resolve(
                candidate.resolvedPath,
              ),
            );
          } catch (error) {
            return false;
          }

          return (
            realPath === realRoot ||
            realPath.startsWith(
              realRoot + path.sep,
            )
          );
        });

    if (faviconCandidate) {
      return {
        rootDir:
          faviconCandidate.rootDir,
        resolvedPath: path.normalize(
          faviconCandidate.resolvedPath,
        ),
      };
    }
  }

  if (filePath.startsWith('/assets/')) {
    const relativePath =
      filePath.replace(
        /^\/assets\//,
        '',
      );

    const assetCandidate =
      roots.assetDirs
        .map((assetDir) => ({
          rootDir: assetDir,
          resolvedPath: path.resolve(
            assetDir,
            relativePath,
          ),
        }))
        .find((candidate) => {
          let realRoot: string;
          let realPath: string;

          try {
            realRoot = fs.realpathSync(
              path.resolve(
                candidate.rootDir,
              ),
            );
            realPath = fs.realpathSync(
              path.resolve(
                candidate.resolvedPath,
              ),
            );
          } catch (error) {
            return false;
          }

          return (
            realPath === realRoot ||
            realPath.startsWith(
              realRoot + path.sep,
            )
          );
        });

    if (assetCandidate) {
      return {
        rootDir: assetCandidate.rootDir,
        resolvedPath: path.normalize(
          assetCandidate.resolvedPath,
        ),
      };
    }

    return {
      rootDir: path.resolve(
        roots.outDir,
        'assets',
      ),
      resolvedPath: path.normalize(
        path.resolve(
          roots.outDir,
          `.${filePath}`,
        ),
      ),
    };
  }

  return {
    rootDir: roots.outDir,
    resolvedPath: path.normalize(
      path.resolve(
        roots.outDir,
        `.${filePath}`,
      ),
    ),
  };
}

export class HttpServerManager {
  private server: http.Server | null = null;
  /** Incremented by cleanup(); retry timers compare to detect shutdown. */
  private listenGeneration = 0;
  private starting: Promise<http.Server> | null = null;
  private cancelStart: (() => void) | null = null;

  constructor(private config: ViteJasmineConfig) {}

  private createHttpServer(): http.Server {
    const outDir = path.resolve(this.config.outDir);
    const __filename = norm(fileURLToPath(import.meta.url));
    const __dirname = norm(path.dirname(__filename));
    const vendorDir = path.resolve(path.join(__dirname, '../node_modules'));
    const workspaceNodeModulesDir = path.resolve(path.join(process.cwd(), 'node_modules'));
    const packageRoot = path.resolve(path.join(__dirname, '..'));
    const jasmineAssetDir =
      resolveJasmineBrowserAssetDir();
    const assetDirs = [
      path.resolve(outDir, 'assets'),
      path.resolve(process.cwd(), 'assets'),
      path.resolve(packageRoot, 'assets'),
    ];

    const server = createServer((req, res) => {
      const host = testServerHost(server);
      if (!host || req.headers.host !== host) {
        res.writeHead(403).end('Forbidden');
        return;
      }
      let pathname: string;
      let filePath: string;
      try {
        pathname = new URL(req.url || '/', `http://${host}`).pathname;
        const requestPath = pathname === '/' || !pathname ? '/index.html' : pathname;
        filePath = decodeURIComponent(requestPath);
      } catch (error) {
        logger.warn(`Rejected malformed request path "${req.url ?? ''}": ${error instanceof Error ? error.message : String(error)}`);
        res.writeHead(400);
        res.end('Bad request');
        return;
      }

      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
      
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { Allow: 'GET, HEAD' }).end();
        return;
      }

      const {
        rootDir,
        resolvedPath,
      } = resolveStaticRequestPath(
        filePath,
        {
          outDir,
          workspaceNodeModulesDir,
          vendorDir,
          assetDirs,
          jasmineAssetDir,
        },
      );

      const normalizedRoot = path.resolve(rootDir);
      const normalizedPath = path.resolve(resolvedPath);

      let realRoot: string;
      let realPath: string;

      try {
        realRoot = fs.realpathSync(normalizedRoot);
        realPath = fs.realpathSync(normalizedPath);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          res.writeHead(404);
          res.end('Not found');
          return;
        }

        logger.error(
          HttpServerMessages.staticFileReadFailed(
            normalizedPath,
            error as NodeJS.ErrnoException,
          ),
        );
        res.writeHead(500);
        res.end('Internal server error');
        return;
      }

      if (
        !realPath.startsWith(
          realRoot + path.sep,
        )
      ) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      const stream = fs.createReadStream(realPath);
      stream.on('error', (error: NodeJS.ErrnoException) => {
        if (res.headersSent) {
          logger.error(HttpServerMessages.staticFileReadFailed(realPath, error));
          res.destroy(error);
          return;
        }
        // A missing file is a normal 404; anything else (EACCES, EMFILE,
        // EISDIR) is a host-side failure that must not masquerade as one, or
        // users chase phantom module-load errors in the page.
        if (error.code === 'ENOENT') {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        logger.error(HttpServerMessages.staticFileReadFailed(realPath, error));
        res.writeHead(500);
        res.end('Internal server error');
      });
      stream.on('open', () => {
        const ext = extname(resolvedPath);
        if (filePath === '/index.html') res.setHeader('Set-Cookie', testSessionCookie(server));
        res.writeHead(200, {
          'Content-Type': this.getContentType(ext),
        });
        if (req.method === 'HEAD') {
          stream.destroy();
          res.end();
          return;
        }
        stream.pipe(res);
      });
    });
    return server;
  }

  async startServer(): Promise<http.Server> {
    const port = this.config.port ?? 8888;
    // Re-entrant calls (a second start() on the same manager) must reuse the
    // live listener instead of colliding with our own server.
    if (this.server?.listening) return this.server;
    if (this.starting) return this.starting;
    const generation = ++this.listenGeneration;
    this.server = this.createHttpServer();

    const starting = new Promise<http.Server>((resolve, reject) => {
      this.cancelStart = () => reject(new ExitCodeError(EXIT_CODES.INTERNAL_ERROR, 'Server startup cancelled during cleanup'));
      const server = this.server!;
      const onError = (error: NodeJS.ErrnoException) => {
        if (generation !== this.listenGeneration) return;
        if (error.code === 'EADDRINUSE') {
          reject(new ExitCodeError(
            EXIT_CODES.CONFIG_ERROR,
            `Port ${port} is already in use. Choose another port with --port.`,
            { cause: error },
          ));
        } else {
          logger.error(HttpServerMessages.serverError(error));
          reject(error);
        }
      };
      server.once('error', onError);
      server.listen(port, TEST_SERVER_HOST, () => {
        server.removeListener('error', onError);
        if (generation !== this.listenGeneration) return;
        logger.preparationStep('PORT', HttpServerMessages.portAcquired(port), true);
        resolve(server);
      });
    });
    this.starting = starting;
    try {
      return await starting;
    } finally {
      this.starting = null;
      this.cancelStart = null;
    }
  }

  private getContentType(ext: string): string {
    const types: Record<string, string> = {
      '.html': 'text/html',
      '.js': 'application/javascript',
      '.mjs': 'application/javascript',
      '.css': 'text/css',
      '.json': 'application/json',
      '.map': 'application/json',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.gif': 'image/gif',
      '.svg': 'image/svg+xml',
      '.ico': 'image/x-icon'
    };
    return types[ext] || 'application/octet-stream';
  }

  async waitForServerReady(url: string, timeout = 5000): Promise<void> {
    const start = Date.now();
    const { hostname, port } = new URL(url);
    let lastError: unknown;

    while (Date.now() - start < timeout) {
      try {
        await new Promise<void>((resolve, reject) => {
          const req = http.request({
            hostname,
            port,
            path: '/',
            method: 'HEAD',
            timeout: 1000
          }, (res) => {
            res.resume();
            resolve();
          });

          req.on("error", reject);
          req.on("timeout", () => {
            req.destroy();
            reject(new Error('Timeout'));
          });

          req.end();
        });
        return;
      } catch (error) {
        // Connection refusals are the expected transient state while the
        // server binds; keep the last one for the timeout diagnosis instead
        // of dumping a stack per 100ms probe.
        lastError = error;
        await new Promise(r => setTimeout(r, 100));
      }
    }
    throw new Error(`Server not ready at ${url} after ${timeout}ms`, { cause: lastError });
  }

  async cleanup(): Promise<void> {
    this.listenGeneration++;
    this.cancelStart?.();
    const server = this.server;
    this.server = null;
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server.close(err => (err ? reject(err) : resolve()));
        server.closeAllConnections?.();
      });
    }
  }
}
