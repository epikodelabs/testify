import * as fs from 'node:fs';
import * as path from 'node:path';
import type { ViteJasmineConfig } from './vite-jasmine-config';
import { norm } from './utils';
import type { FileDiscoveryService } from './file-discovery-service';
import { logger } from './logger';
import { HtmlMessages } from './log-messages';
import { BrowserPageBuilder } from './browser-page-builder';
import {
  discoverBrowserBuildArtifacts,
} from './browser-build-artifacts';
import {
  TESTIFY_RUNTIME_FILE_NAME,
} from './browser-runtime-frame';

export class HtmlGenerator {
  private readonly pageBuilder:
    BrowserPageBuilder;

  constructor(
    fileDiscovery: FileDiscoveryService,
    private readonly config: ViteJasmineConfig,
  ) {
    // Kept in the constructor for v1 API compatibility. Page composition no
    // longer depends on discovery; built output files are the source of truth.
    void fileDiscovery;

    this.pageBuilder =
      new BrowserPageBuilder(config);
  }

  async generateHtmlFile(
    selectedSpecFiles?: string[],
    cachedSpecResults: readonly unknown[] = [],
  ): Promise<void> {
    const htmlDir =
      this.ensureOutputDirectory();

    const artifacts =
      discoverBrowserBuildArtifacts(
        htmlDir,
      );

    if (artifacts.files.length === 0) {
      logger.warn(
        HtmlMessages.noJsFilesForHtml(),
      );
      return;
    }

    const htmlContent = this.pageBuilder.buildStatic(
      selectedSpecFiles ?? artifacts.specFiles,
      cachedSpecResults,
    );
    const runtimeContent = this.pageBuilder.buildStaticRuntime(
      selectedSpecFiles ?? artifacts.specFiles,
      cachedSpecResults,
    );

    this.writePage(
      htmlContent,
      HtmlMessages.generatedTestPage,
    );
    this.writeRuntimePage(runtimeContent);
  }

  async generateHtmlFileWithHmr():
    Promise<void> {
    this.ensureOutputDirectory();

    const htmlContent =
      this.pageBuilder.buildHmr();
    const runtimeContent =
      this.pageBuilder.buildHmrRuntime();

    this.writePage(
      htmlContent,
      HtmlMessages.generatedHmrTestPage,
    );
    this.writeRuntimePage(runtimeContent);
  }

  private ensureOutputDirectory(): string {
    const htmlDir = this.config.outDir;

    if (!fs.existsSync(htmlDir)) {
      fs.mkdirSync(
        htmlDir,
        { recursive: true },
      );
    }

    return htmlDir;
  }

  private writePage(
    htmlContent: string,
    messageFactory: (
      relativePath: string,
    ) => string,
  ): void {
    const htmlPath = norm(
      path.join(
        this.config.outDir,
        'index.html',
      ),
    );

    fs.writeFileSync(
      htmlPath,
      htmlContent,
    );

    // The runner presents page generation as a PAGE preparation milestone.
    // Keep this reusable generator silent to avoid a duplicate prompt outside
    // the preparation card.
    void messageFactory;
  }

  private writeRuntimePage(runtimeContent: string): void {
    const runtimePath = norm(
      path.join(
        this.config.outDir,
        TESTIFY_RUNTIME_FILE_NAME,
      ),
    );

    fs.writeFileSync(
      runtimePath,
      runtimeContent,
    );
  }
}
