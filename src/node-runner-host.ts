import * as fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import {
  logger,
} from './logger';
import { norm } from './utils';
import type { TestSelector } from './test-selection';
import type {
  ExecutionResult,
} from './execution-result';

export interface NodeRunnerModule {
  run(
    reporter: jasmine.CustomReporter,
    selector?: TestSelector,
  ): Promise<ExecutionResult>;
}

export class NodeRunnerHost {
  private runnerModule:
    NodeRunnerModule | null = null;

  private loadCount = 0;

  constructor(
    private readonly runnerFile: string,
  ) {}

  write(source: string): void {
    fs.writeFileSync(
      this.runnerFile,
      source,
    );
  }

  async load(
    cacheBust = true,
  ): Promise<NodeRunnerModule> {
    const fileUrl =
      pathToFileURL(
        this.runnerFile,
      ).href;

    // A per-instance counter keeps successive cache-busted loads distinct
    // even when they land in the same millisecond: the generated runner
    // propagates this query to its relative spec imports, so the URL must
    // actually change for specs to re-register on a second run.
    const loadSequence = ++this.loadCount;

    const moduleUrl =
      cacheBust
        ? `${fileUrl}?t=${Date.now()}-${loadSequence}`
        : fileUrl;

    if (process.env.TESTIFY_DEBUG === '1') {
      logger.error(
        `[Testify debug] importing generated runner: ${moduleUrl}`,
      );
    }

    try {
      const runnerModule =
        await import(
          moduleUrl
        ) as NodeRunnerModule;

      if (process.env.TESTIFY_DEBUG === '1') {
        logger.error(
          `[Testify debug] generated runner exports: ${
            Object.keys(
              runnerModule,
            ).sort((a, b) => a.localeCompare(b)).join(', ')
          }`,
        );
      }

      this.runnerModule =
        runnerModule;

      return runnerModule;
    } catch (error) {
      if (process.env.TESTIFY_DEBUG === '1') {
        logger.error(
          `[Testify debug] generated runner import failed: ${
            error instanceof Error
              ? error.stack ??
                error.message
              : String(error)
          }`,
        );
      }

      throw error;
    }
  }

  async run(
    reporter: jasmine.CustomReporter,
    selector?: TestSelector,
  ): Promise<ExecutionResult> {
    const runner =
      this.runnerModule ??
      await this.load();

    return runner.run(
      reporter,
      selector,
    );
  }

  clear(): void {
    this.runnerModule = null;
  }

  get loadedModule():
    | NodeRunnerModule
    | null {
    return this.runnerModule;
  }

  get file(): string {
    return norm(
      this.runnerFile,
    );
  }
}
