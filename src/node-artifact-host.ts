import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  createRequire,
} from 'node:module';
import {
  pathToFileURL,
} from 'node:url';
import type {
  ViteJasmineConfig,
} from './vite-jasmine-config';
import {
  resolveNodePreludeModules,
} from './prelude-modules';
import {
  createNodeRunnerModuleSource,
} from './node-runner-module-source';
import {
  discoverNodeBuildArtifacts,
} from './node-build-artifacts';
import {
  NodeRunnerHost,
} from './node-runner-host';
import {
  NodeRunnerMessages,
} from './log-messages';
import { logger } from './logger';
import { norm } from './utils';

export class NodeArtifactHost {
  private runnerHost:
    NodeRunnerHost | null = null;

  constructor(
    private readonly config:
      ViteJasmineConfig,
  ) {}

  generate(
    selectedSpecFiles?: string[],
    specSources?: Record<string, string>,
  ): NodeRunnerHost | null {
    const outDir =
      this.config.outDir;

    fs.mkdirSync(
      outDir,
      { recursive: true },
    );

    const artifacts =
      discoverNodeBuildArtifacts(
        outDir,
      );
    if (selectedSpecFiles) artifacts.specFiles = artifacts.specFiles.filter(file => selectedSpecFiles.includes(file));

    if (
      artifacts.specFiles.length === 0
    ) {
      logger.warn(
        NodeRunnerMessages
          .noJsFilesForRunner(),
      );

      return null;
    }

    const imports = [
      ...resolveNodePreludeModules(
        this.config,
        outDir,
      ).map(
        (specifier) =>
          `    await import(${JSON.stringify(specifier)});`,
      ),
      ...artifacts.specFiles.map((file) => {
        const sourceFile = specSources?.[file] ?? file;
        return [
          `    await __testifyCaptureSpecFile(${JSON.stringify(sourceFile)}, async () => {`,
          `      await import(${JSON.stringify(`./${file}`)} + runNonce);`,
          '    });',
        ].join('\n');
      }),
    ].join('\n');

    const source =
      createNodeRunnerModuleSource({
        jasmineCoreUrl:
          this.resolveJasmineCoreUrl(),
        imports,
        config: this.config,
      });

    const host =
      new NodeRunnerHost(
        artifacts.runnerFile,
      );

    host.write(source);

    this.runnerHost = host;

    logger.preparationStep(
      'RUNNER',
      NodeRunnerMessages
        .generatedInProcessRunner(
          norm(
            path.relative(
              outDir,
              host.file,
            ),
          ),
        ),
    );

    return host;
  }

  resolveRunner(
    cwd?: string,
    file?: string,
  ): NodeRunnerHost {
    const runnerFile =
      path.resolve(
        cwd ?? process.cwd(),
        file ??
          discoverNodeBuildArtifacts(
            this.config.outDir,
          ).runnerFile,
      );

    if (
      this.runnerHost?.file ===
      norm(runnerFile)
    ) {
      return this.runnerHost;
    }

    this.runnerHost =
      new NodeRunnerHost(
        runnerFile,
      );

    return this.runnerHost;
  }

  clear(): void {
    this.runnerHost?.clear();
  }

  private resolveJasmineCoreUrl():
    string {
    const require =
      createRequire(
        import.meta.url,
      );

    return pathToFileURL(
      require.resolve(
        'jasmine-core/lib/jasmine-core/jasmine.js',
      ),
    ).href;
  }
}
