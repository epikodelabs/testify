import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  NodeRunnerHost,
} from './node-runner-host';

describe('NodeRunnerHost', () => {
  it('writes, loads, and runs a generated runner module', async () => {
    const dir =
      fs.mkdtempSync(
        path.join(
          os.tmpdir(),
          'testify-node-host-',
        ),
      );

    try {
      const runnerFile =
        path.join(
          dir,
          'test-runner.mjs',
        );

      const host =
        new NodeRunnerHost(
          runnerFile,
        );

      host.write(`
        export async function run(
          reporter,
          selector
        ) {
          reporter.received = selector;
          return {
            specResults: [],
            total: 0,
            passed: 0,
            failed: 0,
            pending: 0,
            exitCode: 7,
          };
        }
      `);

      const reporter: any = {};

      const result =
        await host.run(
          reporter,
          {
            suite: 'suite1',
          },
        );

      expect(result.exitCode).toBe(7);

      expect(
        reporter.received,
      ).toEqual({
        suite: 'suite1',
      });

      expect(
        host.loadedModule,
      ).not.toBeNull();

      host.clear();

      expect(
        host.loadedModule,
      ).toBeNull();
    } finally {
      fs.rmSync(
        dir,
        {
          recursive: true,
          force: true,
        },
      );
    }
  });

  it('re-evaluates relatively imported spec modules across cache-busted loads', async () => {
    const dir =
      fs.mkdtempSync(
        path.join(
          os.tmpdir(),
          'testify-node-runner-nonce-',
        ),
      );

    try {
      // A "spec" module whose evaluation is observable from outside.
      fs.writeFileSync(
        path.join(dir, 'counter.spec.mjs'),
        'globalThis.__testifyEvalCount = (globalThis.__testifyEvalCount ?? 0) + 1;\n',
      );

      // Mirrors the generated runner: relative spec imports carry the
      // runner's own load query (runNonce) so they re-evaluate per load.
      fs.writeFileSync(
        path.join(dir, 'test-runner.mjs'),
        [
          'const runNonce = new URL(import.meta.url).search;',
          'export async function run() {',
          "  await import('./counter.spec.mjs' + runNonce);",
          '  return { evaluated: globalThis.__testifyEvalCount };',
          '}',
        ].join('\n'),
      );

      const runnerUrl = pathToFileURL(path.join(dir, 'test-runner.mjs')).href;

      const first = await import(runnerUrl + '?t=1');
      const second = await import(runnerUrl + '?t=2');

      expect(await first.run()).toEqual({ evaluated: 1 });
      expect(await second.run()).toEqual({ evaluated: 2 });
    } finally {
      fs.rmSync(
        dir,
        {
          recursive: true,
          force: true,
        },
      );
    }
  });
});
