import { TEST_SERVER_HOST } from './local-test-server';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { norm, sanitizeTerminalText, formatDurationWithUnit } from './utils';
import { glob } from 'glob';
import { EventEmitter } from 'node:events';
import { BrowserManager } from './browser-manager';
import { FileDiscoveryService } from './file-discovery-service';
import { HtmlGenerator } from './html-generator';
import { TESTIFY_RUNTIME_FILE_NAME } from './browser-runtime-frame';
import { HttpServerManager } from './http-server-manager';
import { NodeTestRunner } from './node-test-runner';
import { runNodeCli } from './node-cli-runner';
import { ViteConfigBuilder } from './vite-config-builder';
import { RunnerConfig } from './runner-config';
import { ConsoleReporter } from './console-reporter';
import { IstanbulInstrumenter } from './istanbul-instrumenter';
import { WebSocketManager } from './websocket-manager';
import { CoverageHost } from './coverage-host';
import { HmrManager } from './hmr-manager';
import { logger } from './logger';
import { setAnsiMode } from './symbols';
import { RunnerMessages } from './log-messages';
import { ExitCodeError, EXIT_CODES } from './exit-codes';
import { getExecutionExitCode } from './cli-result-adapter';
import { resolveSpecFiles } from './spec-file-selection';
import { installConsoleCapture } from './console-capture';
import { hashBuffer, hashFile } from './file-hash';
import {
  BUILD_CACHE_VERSION,
  createBuildCacheSignature,
  getBuildCachePath,
  loadBuildCache,
  saveBuildCache,
  type BuildCacheFileEntry,
} from './build-cache';
import {
  DEPENDENCY_CACHE_FILE_NAME,
  createEmptyDependencyCache,
  loadDependencyCache,
  saveDependencyCache,
} from './dependency-cache';
import {
  RESULT_CACHE_VERSION,
  createResultCacheClosureHash,
  createResultCacheGraph,
  createResultCacheSignature,
  getActiveResultCachePath,
  getLatestResultCachePath,
  indexResultCacheGraph,
  isResultCacheEnabled,
  loadResultCache,
  saveResultCache,
  setResultCacheDisplayPath,
  type ResultCacheEntry,
  type ResultCacheReplayInput,
} from './result-cache';
import {
  buildDependencyGraph,
  buildDependencyGraphWithCache,
} from './dependency-graph';
import type { ExecutionResult, ExecutionSpecResult } from './execution-result';

const { build: viteBuild } = await import('vite');

type PreprocessResult = 'built' | 'no-specs';

export class BrowserRunner extends EventEmitter {
  private viteCache: any = null;
  private config: RunnerConfig;
  private fileDiscovery: FileDiscoveryService;
  private viteConfigBuilder: ViteConfigBuilder;
  private htmlGenerator: HtmlGenerator;
  private browserManager: BrowserManager;
  private preparedBrowserType: import('playwright').BrowserType | null = null;
  private httpServerManager: HttpServerManager;
  private nodeTestRunner: NodeTestRunner;
  private webSocketManager: WebSocketManager | null = null;
  private consoleReporter: ConsoleReporter;
  private instrumenter: IstanbulInstrumenter;
  private resultCacheState: {
    outDir: string;
    filePath: string;
    configSignature: string;
    closureHashes: Record<string, string>;
    specFiles: string[];
    outputNames: Record<string, string>;
    existingSpecs: Record<string, ResultCacheEntry>;
    preserveExistingSpecs: boolean;
  } | null = null;
  private resultCachePath: string | null = null;
  private browserCachedSpecResults: unknown[] = [];
  private cachedBrowserRunResults: ResultCacheReplayInput | null = null;
  private coverageHost: CoverageHost;
  private hmrManager: HmrManager | null = null;
  private started = false;
  private selectedSpecFiles: string[] | undefined;
  private fileSelectionPromise: Promise<void> | undefined;
  private selectedSpecArtifacts: string[] | undefined;
  private cleanupPromise: Promise<void> | null = null;
  /** Resolves the promise returned by the active watch()/headed run. */
  private finishResolve: ((code: number) => void) | null = null;
  private primarySrcDir: string;
  private primaryTestDir: string;
  private aborting = false;
  private abortExitCode: number = EXIT_CODES.SIGINT;
  private assertActive(): void {
    if (this.aborting) throw new ExitCodeError(this.abortExitCode, 'Tests aborted by user');
  }
  private shouldPreserve(): boolean {
    return !!this.config.preserveOutputs;
  }

  private preparationIdentity(): string {
    if (this.config.browser === 'node') return 'NODE';
    const browser = String(this.config.browser ?? 'chrome').toUpperCase();
    if (this.config.watch) return `WATCH · ${browser}`;
    return `${this.config.headless ? 'HEADLESS' : 'HEADED'} · ${browser}`;
  }

  private preparationSteps() {
    const common = [
      { label: 'DISCOVER', message: 'Discover test files' },
      { label: 'CONFIG', message: 'Prepare build configuration' },
      { label: 'OUTPUT', message: this.shouldPreserve() ? 'Preserve existing output' : 'Prepare output directory' },
      { label: 'BUILD', message: 'Build test modules' },
      { label: 'INSTRUMENT', message: 'Instrument compiled modules' },
    ];

    if (this.config.browser === 'node') {
      return [
        ...common,
        { label: 'RUNNER', message: 'Prepare Node test runner' },
        { label: 'EXECUTE', message: 'Start Node test session' },
      ];
    }

    const browser = String(this.config.browser ?? 'chrome');
    if (this.config.watch) {
      return [
        ...common,
        { label: 'PAGE', message: 'Prepare HMR test page' },
        { label: 'BROWSER', message: `Ensure ${browser} is installed` },
        { label: 'PORT', message: 'Acquire test server port' },
        { label: 'SERVER', message: 'Start test server' },
        { label: 'HMR', message: 'Start HMR watcher' },
        { label: 'WS', message: 'Prepare real-time reporting' },
        { label: 'EXECUTE', message: `Open ${browser}` },
        { label: 'READY', message: 'Watching for changes' },
      ];
    }

    return [
      ...common,
      { label: 'PAGE', message: 'Prepare browser test page' },
      { label: 'BROWSER', message: `Ensure ${browser} is installed` },
      { label: 'PORT', message: 'Acquire test server port' },
      { label: 'SERVER', message: 'Start test server' },
      { label: 'EXECUTE', message: `Start ${browser} test session` },
    ];
  }

  private beginPreparation(): void {
    // --no-cache must not read OR write caches, and must not advertise a log
    // link it will never produce.
    this.resultCachePath = isResultCacheEnabled(this.config) && !this.config.noCache
      ? getActiveResultCachePath(this.config.outDir)
      : null;
    // Only advertise the link when a file actually exists at that path: a
    // fresh timestamped target is created on persist, and runs that skip
    // persistence (global failures) would otherwise link a non-existent file.
    setResultCacheDisplayPath(
      this.resultCachePath && fs.existsSync(this.resultCachePath)
        ? this.resultCachePath
        : null,
    );
    logger.preparationStart(
      this.config.headless ? RunnerMessages.startingHeadless() : RunnerMessages.startingServer(),
    );
    this.refreshPreparationPlan();
  }

  private refreshPreparationPlan(): void {
    logger.preparationContextLabel(this.preparationIdentity());
    logger.preparationPlan(this.preparationSteps());
  }

  private cleanOutputDirectory(preserveOutputs: ReadonlySet<string> = new Set()): void {
    const outDir = path.resolve(this.config.outDir);
    const preservedEntries = new Set<string>();

    const lockFilePath =
      this.config.lockFilePath
        ? path.resolve(this.config.lockFilePath)
        : null;
    if (lockFilePath && path.dirname(lockFilePath) === outDir) {
      preservedEntries.add(path.basename(lockFilePath));
    }

    const cacheFilePath = path.resolve(getBuildCachePath(outDir));
    if (path.dirname(cacheFilePath) === outDir) {
      preservedEntries.add(path.basename(cacheFilePath));
    }
    preservedEntries.add(DEPENDENCY_CACHE_FILE_NAME);

    const latestResultCache = getLatestResultCachePath(outDir);
    if (latestResultCache && path.dirname(latestResultCache) === outDir) {
      preservedEntries.add(path.basename(latestResultCache));
    }

    if (preservedEntries.size === 0) {
      fs.rmSync(outDir, { recursive: true, force: true });
      return;
    }

    for (const entry of fs.readdirSync(outDir)) {
      if (
        preservedEntries.has(entry) ||
        preserveOutputs.has(entry)) {
        continue;
      }

      fs.rmSync(path.join(outDir, entry), { recursive: true, force: true });
    }
  }

  private persistCollectedResultCache(
    resultsByFile: Record<string, ExecutionSpecResult[]>,
  ): void {
    const state = this.resultCacheState;
    if (!state) return;

    const specs: Record<string, ResultCacheEntry> = state.preserveExistingSpecs
      ? { ...state.existingSpecs }
      : {};
    for (const file of state.specFiles) {
      const specResults = resultsByFile[file];
      if (Array.isArray(specResults)) {
        let duration = 0;
        let result = 'passed';
        for (const specResult of specResults) {
          if (
            typeof specResult.duration === 'number' &&
            !Number.isNaN(specResult.duration)
          ) {
            duration += specResult.duration;
          }
          if (specResult.status === 'failed') result = 'failed';
          else if (
            specResult.status === 'pending' &&
            result !== 'failed'
          ) {
            result = 'pending';
          }
        }
        specs[file] = {
          duration: formatDurationWithUnit(duration),
          result,
          closureHash: state.closureHashes[file] ?? '',
          specResults,
        };
      } else if (!specs[file]) {
        // Files discovered by the *.spec.* convention can be helpers (for
        // example env.spec.ts) that register no specs. Record an empty cached
        // entry so a warm run can still take the all-specs-cached fast path.
        specs[file] = {
          duration: '0ms',
          result: 'passed',
          closureHash: state.closureHashes[file] ?? '',
          specResults: [],
        };
      }
    }

    saveResultCache(
      state.outDir,
      {
        version: RESULT_CACHE_VERSION,
        configSignature: state.configSignature,
        specs,
      },
      state.filePath,
    );
    // The file exists now; advertise it from this point on.
    if (fs.existsSync(state.filePath)) {
      setResultCacheDisplayPath(state.filePath);
    }
  }

  private persistResultCache(result: ExecutionResult): void {
    if (!this.resultCacheState) return;
    if (Array.isArray(result.globalFailures) && result.globalFailures.length > 0) {
      return;
    }

    const entries = this.nodeTestRunner.consumeResultCacheEntries();
    if (!entries) return;
    this.persistCollectedResultCache(entries);
  }

  private persistBrowserResultCache(): void {
    const state = this.resultCacheState;
    if (!state) return;
    if (this.consoleReporter.hasGlobalFailures()) return;

    const rawResults = this.consoleReporter.consumeSpecDoneResults();
    if (rawResults.length === 0) return;

    const fileByOutputName = new Map<string, string>();
    for (const [file, outputName] of Object.entries(state.outputNames)) {
      fileByOutputName.set(path.basename(outputName), file);
    }

    const resultsByFile: Record<string, ExecutionSpecResult[]> = {};
    for (const rawResult of rawResults) {
      if (rawResult?.status === 'excluded') continue;
      const filename =
        typeof rawResult?.filename === 'string'
          ? rawResult.filename
          : typeof rawResult?.file === 'string'
            ? rawResult.file
            : '';
      if (!filename) continue;
      const withoutQuery = filename.split('?')[0].split('#')[0];
      let basename = path.basename(withoutQuery);
      try {
        basename = path.basename(new URL(withoutQuery).pathname);
      } catch (error) {
        // Not a URL; the plain path basename above is fine.
      }
      const file = fileByOutputName.get(basename);
      if (!file) continue;
      if (!resultsByFile[file]) resultsByFile[file] = [];
      const specResult = { ...rawResult };
      delete specResult.type;
      delete specResult.timestamp;
      resultsByFile[file].push(specResult);
    }

    if (Object.keys(resultsByFile).length === 0) return;
    this.persistCollectedResultCache(resultsByFile);
  }

  /** Human-readable form of config.selector for unmatched-selector errors. */
  private describeSelector(): string {
    const selector = this.config.selector as unknown;
    // TestSelector is always JSON-safe (string, RegExp, or a plain object).
    return selector instanceof RegExp ? String(selector) : JSON.stringify(selector);
  }

  private async prepareBrowser(): Promise<void> {
    if (this.config.browser === 'node') return;

    const browser = this.config.browser ?? 'chrome';
    const displayBrowser = browser.toLowerCase();
    logger.preparationStep('BROWSER', `checking ${displayBrowser}...`);
    this.preparedBrowserType = await this.browserManager.checkBrowser(browser);
    if (this.preparedBrowserType) {
      logger.preparationComplete('BROWSER', `${displayBrowser} is ready`);
    }
  }
  
  constructor(config: RunnerConfig) {
    super();

    const configuredJasmineEnv = config.jasmineConfig?.env ?? {};
    const configuredSeed = (configuredJasmineEnv as any).seed;
    const randomSeed =
      configuredJasmineEnv.random === true &&
      (!Number.isFinite(configuredSeed) || Number(configuredSeed) === 0)
        ? Math.floor(1 + Math.random() * 0x7ffffffe)
        : configuredSeed;
    const jasmineConfig =
      randomSeed === configuredSeed
        ? config.jasmineConfig
        : {
            ...config.jasmineConfig,
            env: {
              ...configuredJasmineEnv,
              seed: randomSeed,
            },
          };

    const cwd = norm(process.cwd());
    let normalizedSrcDirs = (Array.isArray(config.srcDirs) ? config.srcDirs : [config.srcDirs ?? './src'])
      .filter(Boolean)
      .map(norm);
    let normalizedTestDirs = (Array.isArray(config.testDirs) ? config.testDirs : [config.testDirs ?? './tests'])
      .filter(Boolean)
      .map(norm);

    if (config.project) {
      const projectPath = norm(path.resolve(config.project));
      const scopeToProject = (dirs: string[]): string[] => {
        return dirs.map((dir) => {
          const resolved = norm(path.resolve(dir));
          if (resolved.startsWith(projectPath + '/')) {
            return resolved;
          }
          return norm(path.join(projectPath, dir));
        });
      };
      normalizedSrcDirs = scopeToProject(normalizedSrcDirs);
      normalizedTestDirs = scopeToProject(normalizedTestDirs);
    }

    this.primarySrcDir = normalizedSrcDirs[0] ?? cwd;
    this.primaryTestDir = normalizedTestDirs[0] ?? cwd;
    
    this.config = {
      ...config,
      browser: config.browser ?? 'chrome',
      port: config.port ?? 8888,
      headless: config.headless ?? false,
      watch: config.watch ?? false,
      jasmineConfig,
      srcDirs: normalizedSrcDirs,
      testDirs: normalizedTestDirs,
      outDir: norm(config.outDir ?? path.join(cwd, 'dist/.vite-jasmine-build/')),
    };

    if (this.config.ansi) {
      setAnsiMode();
    }

    this.fileDiscovery = new FileDiscoveryService(this.config);
    this.viteConfigBuilder = new ViteConfigBuilder(this.config);
    this.htmlGenerator = new HtmlGenerator(this.fileDiscovery, this.config);
    this.browserManager = new BrowserManager(this.config);
    this.httpServerManager = new HttpServerManager(this.config);
    this.instrumenter = new IstanbulInstrumenter(this.config);
    this.coverageHost = new CoverageHost(
      !!this.config.coverage,
    );
    this.consoleReporter = new ConsoleReporter();
    this.nodeTestRunner = new NodeTestRunner(this.config, {
      reporter: this.consoleReporter,
      cwd: this.config.outDir,
      file: 'test-runner.mjs',
      isolate: true,
      coverage: this.config.coverage,
      suppressConsoleLogs: this.config.suppressConsoleLogs
    });
  }



  private describeConfiguredTestDirs(): string {
    const configured =
      Array.isArray(this.config.testDirs)
        ? this.config.testDirs
        : [this.config.testDirs];

    const relativeDirs =
      configured
        .filter((dir): dir is string => !!dir)
        .map((dir) => {
          const relative =
            norm(
              path.relative(
                process.cwd(),
                dir,
              ),
            );

          return relative.length > 0
            ? relative
            : '.';
        });

    return relativeDirs.length > 0
      ? relativeDirs.join(', ')
      : norm(
          path.relative(
            process.cwd(),
            this.primaryTestDir,
          ),
        ) || '.';
  }

  /** Resolve user input before preparation, locking, or building starts. */
  async selectSpecFiles(): Promise<void> {
    if (!this.config.fileFilter) return;
    this.fileSelectionPromise ??= (async () => {
      try {
        const { specFiles } = await this.fileDiscovery.discoverAllSources();
        this.selectedSpecFiles = resolveSpecFiles(specFiles, this.config.fileFilter!);
        this.assertActive();
        if (this.selectedSpecFiles.length > 1) logger.printlnRaw(
          `Running ${this.selectedSpecFiles.length} matching spec files:\n` +
          this.selectedSpecFiles.map(file => `  ${sanitizeTerminalText(norm(path.relative(process.cwd(), file)))}`).join('\n'),
        );
      } catch (error) {
        throw error instanceof ExitCodeError ? error
          : new ExitCodeError(EXIT_CODES.CONFIG_ERROR, String(error), { cause: error });
      }
    })();
    return this.fileSelectionPromise;
  }

  async preprocess(): Promise<PreprocessResult> {
    await this.selectSpecFiles();
    this.cachedBrowserRunResults = null;
    try {
      logger.preparationStep('DISCOVER', 'Discovering test files...');
      let { srcFiles, specFiles: discoveredSpecFiles } = await this.fileDiscovery.discoverSources();
      let specFiles = this.selectedSpecFiles ?? discoveredSpecFiles;
      if (this.selectedSpecFiles) {
        if (this.config.browser !== 'node' && specFiles.some(file => !discoveredSpecFiles.includes(file))) {
          if (this.config.watch) throw new ExitCodeError(EXIT_CODES.INVALID_USAGE,
            'The selected specs require Node.js. Run with --browser node without --watch.');
          // The requested spec belongs to the Node host graph. Switch the
          // isolated run to the Node pipeline instead of handing its imports
          // to Vite's browser resolver.
          this.config.browser = 'node';
          this.config.headless = true;
          this.refreshPreparationPlan();
          ({ srcFiles, specFiles: discoveredSpecFiles } = await this.fileDiscovery.discoverSources());
        }
      }

      if (specFiles.length === 0) {
        logger.preparationStep(
          'DISCOVER',
          RunnerMessages.noTestFilesFound(
            this.describeConfiguredTestDirs(),
          ),
          true,
        );
        return 'no-specs';
      }

      logger.preparationStep(
        'DISCOVER',
        RunnerMessages.discoveringTestFiles(specFiles.length, srcFiles.length),
        true,
      );

      const displayPath = (file: string) =>
        norm(path.relative(process.cwd(), file)) || file;

      const entryFiles = [...srcFiles, ...specFiles];
      const graphFiles = [...new Set([...srcFiles, ...discoveredSpecFiles])];
      const selectedSpecArtifacts = specFiles.map((file) =>
        this.fileDiscovery.getOutputName(file),
      );
      this.selectedSpecArtifacts = this.config.fileFilter ? selectedSpecArtifacts : undefined;

      const outDir = this.config.outDir;
      const cacheSignature = createBuildCacheSignature(this.config);
      const cachedManifest = this.config.noCache ? null : loadBuildCache(outDir);
      const cacheUsable =
        cachedManifest !== null &&
        cachedManifest.signature === cacheSignature &&
        cachedManifest.coverage === !!this.config.coverage &&
        cachedManifest.extraOutputs.every((output) =>
          fs.existsSync(path.join(outDir, output)),
        );

      const fileCrcs = new Map<string, string>();
      const preloadedSources = new Map<string, string>();
      let changedFiles: string[] = [];
      let unchangedFiles: string[] = [];
      for (const file of entryFiles) {
        const abs = norm(path.resolve(file));
        let crc32 = 'missing';
        if (fs.existsSync(file)) {
          const source = fs.readFileSync(file, 'utf8');
          preloadedSources.set(abs, source);
          crc32 = hashBuffer(source);
        }
        fileCrcs.set(abs, crc32);
        const outputName = this.fileDiscovery.getOutputName(file);
        const outputExists = fs.existsSync(path.join(outDir, outputName));
        const cached = cacheUsable ? cachedManifest!.files[abs] : undefined;
        // The output's content hash must also match: source CRC + name +
        // existence alone let an out-of-band overwrite (a build for another
        // runtime writing identically-named artifacts, HMR, manual edits) be
        // adopted as a cache hit with dangling chunk imports.
        const unchanged =
          !!cached &&
          cached.crc32 === crc32 &&
          (cached.output === null
            ? !outputExists
            : cached.output === outputName &&
              outputExists &&
              cached.outputHash === hashFile(path.join(outDir, outputName)));
        if (unchanged) unchangedFiles.push(file);
        else changedFiles.push(file);
      }

      if (cacheUsable && changedFiles.length > 0 && unchangedFiles.length > 0) {
        const entryAbsSet = new Set(entryFiles.map((file) => norm(path.resolve(file))));
        const hasRemovedFile = Object.keys(cachedManifest!.files).some(
          (file) => !entryAbsSet.has(file),
        );
        if (hasRemovedFile) {
          changedFiles = [...entryFiles];
          unchangedFiles = [];
        }
      }

      const cacheHit = cacheUsable && changedFiles.length === 0;
      const partialBuild =
        cacheUsable && changedFiles.length > 0 && unchangedFiles.length > 0;
      const buildInputFiles = partialBuild ? changedFiles : entryFiles;
      const reuseExistingOutputs = cacheUsable && unchangedFiles.length > 0;

      const specSourceByArtifact: Record<string, string> = {};
      for (const file of specFiles) {
        specSourceByArtifact[this.fileDiscovery.getOutputName(file)] = displayPath(file);
      }

      let saveDependencyCacheIfBuilt: (() => void) | null = null;
      if (isResultCacheEnabled(this.config) && !this.config.noCache) {
        const resultConfigSignature = createResultCacheSignature(this.config);
        const manifest = loadResultCache(outDir);
        const manifestMatches =
          manifest !== null &&
          manifest.configSignature === resultConfigSignature;
        const reusable: ResultCacheReplayInput = {};
        const outputNames: Record<string, string> = {};
        const specFilesByRel: string[] = [];
        const sortedSpecs = [...specFiles].sort((a, b) => a.localeCompare(b));
        const hashOf = (file: string) => {
          const abs = norm(path.resolve(file));
          return fileCrcs.get(abs) ?? (fs.existsSync(abs) ? hashFile(abs) : 'missing');
        };
        const dependencyCache = loadDependencyCache(outDir) ?? createEmptyDependencyCache();
        const pathAliases = this.viteConfigBuilder.createPathAliases();
        let dependencyCacheChanged = false;
        let dependencyGraph: Map<string, Set<string>> | null = null;
        const getDependencyGraph = () => {
          if (!dependencyGraph) {
            const built = buildDependencyGraphWithCache(
              graphFiles,
              pathAliases,
              dependencyCache,
              {
                hashOf,
                sourceOf: (file) =>
                  preloadedSources.get(norm(path.resolve(file))),
              },
            );
            dependencyGraph = built.graph;
            dependencyCacheChanged = dependencyCacheChanged || built.changed;
          }
          return dependencyGraph;
        };
        const currentGraph = createResultCacheGraph(
          getDependencyGraph(),
          displayPath,
          hashOf,
        );
        const currentGraphIndex = indexResultCacheGraph(currentGraph);
        if (dependencyCacheChanged) {
          saveDependencyCacheIfBuilt = () =>
            saveDependencyCache(outDir, dependencyCache);
        }
        const closureHashes: Record<string, string> = {};
        for (const file of sortedSpecs) {
          const rel = displayPath(file);
          specFilesByRel.push(rel);
          outputNames[rel] = this.fileDiscovery.getOutputName(file);
          const closureHash = createResultCacheClosureHash(
            currentGraph,
            currentGraphIndex,
            rel,
          );
          if (closureHash !== undefined) closureHashes[rel] = closureHash;
          const entry = manifestMatches ? manifest!.specs[rel] : undefined;
          const reusableEntry =
            closureHash !== undefined &&
            entry &&
            entry.closureHash === closureHash &&
            Array.isArray(entry.specResults)
              ? entry
              : undefined;
          if (reusableEntry) {
            reusable[rel] = { specResults: reusableEntry.specResults };
          }
        }
        const preserveExistingSpecs =
          manifestMatches && !!(this.config.fileFilter || this.config.selector);
        const existingSpecs: Record<string, ResultCacheEntry> = {};
        if (preserveExistingSpecs) {
          for (const [rel, entry] of Object.entries(manifest!.specs)) {
            const closureHash = createResultCacheClosureHash(
              currentGraph,
              currentGraphIndex,
              rel,
            );
            if (closureHash !== undefined && entry.closureHash === closureHash) {
              existingSpecs[rel] = entry;
            }
          }
        }
        const resultCacheFilePath = this.resultCachePath ?? getActiveResultCachePath(outDir);
        this.resultCachePath = resultCacheFilePath;
        setResultCacheDisplayPath(
          fs.existsSync(resultCacheFilePath) ? resultCacheFilePath : null,
        );
        this.resultCacheState = {
          outDir,
          filePath: resultCacheFilePath,
          configSignature: resultConfigSignature,
          closureHashes,
          specFiles: specFilesByRel,
          outputNames,
          existingSpecs,
          preserveExistingSpecs,
        };
        this.browserCachedSpecResults = Object.values(reusable)
          .flatMap((entry) => entry.specResults);
        const allSelectedSpecsCached =
          !this.config.watch &&
          !this.config.selector &&
          sortedSpecs.length > 0 &&
          Object.keys(reusable).length === sortedSpecs.length;
        this.cachedBrowserRunResults = allSelectedSpecsCached ? reusable : null;
        this.nodeTestRunner.setResultCacheInput(reusable);
      } else {
        this.resultCacheState = null;
        this.resultCachePath = null;
        this.browserCachedSpecResults = [];
        this.cachedBrowserRunResults = null;
        setResultCacheDisplayPath(null);
        this.nodeTestRunner.setResultCacheInput(undefined);
      }

      logger.preparationStep(
        'CONFIG',
        RunnerMessages.preparingBuildConfiguration(),
      );
      const viteConfig = partialBuild
        ? this.viteConfigBuilder.createViteConfigForEntries(
            buildInputFiles,
            entryFiles,
            preloadedSources,
          )
        : this.viteConfigBuilder.createViteConfig(entryFiles, preloadedSources);
      logger.preparationComplete('CONFIG', 'all set');
      if (this.shouldPreserve()) logger.preparationStep('OUTPUT', 'Preserving existing output', true);
      const input: Record<string, string> = {};

      const entryKeyFromOutput = (
        file: string,
      ) =>
        this.fileDiscovery
          .getOutputName(
            file,
          )
          .replace(
            /\.mjs$/,
            '',
          );

      for (const file of buildInputFiles) {
        input[entryKeyFromOutput(file)] = file;
      }

      const preservedOutputs = new Set<string>();
      const preservedExtras = reuseExistingOutputs
        ? cachedManifest!.extraOutputs.filter((output) =>
            fs.existsSync(path.join(outDir, output)),
          )
        : [];
      if (reuseExistingOutputs) {
        const preserveWithMap = (name: string) => {
          if (!fs.existsSync(path.join(outDir, name))) return;
          preservedOutputs.add(name);
          if (fs.existsSync(path.join(outDir, `${name}.map`))) {
            preservedOutputs.add(`${name}.map`);
          }
        };
        for (const file of unchangedFiles) {
          preserveWithMap(this.fileDiscovery.getOutputName(file));
        }
        for (const output of preservedExtras) preserveWithMap(output);
      }

      if (fs.existsSync(outDir) && !this.shouldPreserve()) {
        logger.preparationStep(
          'OUTPUT',
          cacheHit ? RunnerMessages.reusingCachedOutput() : RunnerMessages.cleaningOutputDirectory(),
        );
        this.cleanOutputDirectory(preservedOutputs);
        logger.preparationComplete(
          'OUTPUT',
          cacheHit ? 'reusing cached files' : 'cleared old output',
        );
      }

      if (!fs.existsSync(outDir)) {
        fs.mkdirSync(outDir, { recursive: true });
        logger.preparationStep('OUTPUT', 'Created output directory', true);
      }

      let newExtras: string[] = [];
      if (cacheHit) {
        logger.preparationStep('BUILD', RunnerMessages.reusingCachedBuild(unchangedFiles.length));
        logger.preparationComplete('BUILD', `${unchangedFiles.length} unchanged ${unchangedFiles.length === 1 ? 'file' : 'files'} (cached)`);
      } else {
        viteConfig.build!.rolldownOptions!.input = input;
        logger.preparationStep('BUILD', RunnerMessages.buildingFiles(Object.keys(input).length));
        const buildResult = await viteBuild(viteConfig);
        this.viteCache = buildResult;
        const emittedOutputs: string[] = Array.isArray((buildResult as any)?.output)
          ? (buildResult as any).output
              .map((item: any) => (typeof item?.fileName === 'string' ? norm(item.fileName) : null))
              .filter((name: string | null): name is string => !!name)
          : [];
        const entryOutputNames = new Set(
          entryFiles.map((file) => this.fileDiscovery.getOutputName(file)),
        );
        newExtras = emittedOutputs.filter(
          (name) => !name.endsWith('.map') && !entryOutputNames.has(name),
        );
        logger.preparationComplete('BUILD', RunnerMessages.builtFiles(Object.keys(input).length));
      }

      let moduleFiles: string[] = [];
      if (this.config.coverage && !cacheHit) {
        if (partialBuild) {
          moduleFiles = changedFiles
            .map((file) => path.join(outDir, this.fileDiscovery.getOutputName(file)))
            .filter((file) => fs.existsSync(file) && !/\.spec\.mjs$/i.test(file));
        } else {
          moduleFiles = (
            await glob(
              path
                .join(
                  outDir,
                  '**/*.mjs',
                )
                .replace(
                  /\\/g,
                  '/',
                ),
            )
          ).filter(
            (file) =>
              !/\.spec\.mjs$/i.test(
                file,
              ),
          );
        }
      }

      if (moduleFiles.length > 0) {
        logger.preparationStep(
          'INSTRUMENT',
          RunnerMessages.instrumentingModules(moduleFiles.length),
        );
      }

      for (
        const moduleFile of
        moduleFiles
      ) {
        const result =
          await this.instrumenter
            .instrumentFile(
              moduleFile,
            );

        const outFile =
          path.join(
            outDir,
            path.relative(
              outDir,
              moduleFile,
            ),
          );
        fs.mkdirSync(path.dirname(outFile), { recursive: true });
        fs.writeFileSync(outFile, result.code, 'utf-8');

        // Update source map if it was modified during instrumentation
        if (result.sourceMap) {
          const mapFile = outFile + '.map';
          fs.writeFileSync(mapFile, JSON.stringify(result.sourceMap, null, 2), 'utf-8');
        }
      }

      if (moduleFiles.length > 0) {
        logger.preparationComplete(
          'INSTRUMENT',
          RunnerMessages.instrumentedModules(moduleFiles.length),
        );
      } else if (!this.config.coverage) {
        logger.preparationSkip('INSTRUMENT', 'skipped (coverage off)');
      } else if (cacheHit) {
        logger.preparationSkip('INSTRUMENT', 'skipped (cache hit)');
      }

      const nextFiles: Record<string, BuildCacheFileEntry> = {};
      for (const file of entryFiles) {
        const abs = norm(path.resolve(file));
        const outputName = this.fileDiscovery.getOutputName(file);
        const outputPath = path.join(outDir, outputName);
        nextFiles[abs] = fs.existsSync(outputPath)
          ? {
              crc32: fileCrcs.get(abs)!,
              output: outputName,
              outputHash: hashFile(outputPath),
            }
          : { crc32: fileCrcs.get(abs)!, output: null, outputHash: null };
      }
      let extraOutputs: string[];
      if (cacheHit) {
        extraOutputs = [...preservedExtras];
      } else if (partialBuild) {
        extraOutputs = [...new Set([...preservedExtras, ...newExtras])];
      } else {
        extraOutputs = [...newExtras];
      }
      // --no-cache means "without caches": skip reads AND do not overwrite the
      // warm manifest the user asked to bypass.
      if (!this.config.noCache) {
        saveBuildCache(outDir, {
          version: BUILD_CACHE_VERSION,
          signature: cacheSignature,
          coverage: !!this.config.coverage,
          files: nextFiles,
          extraOutputs: extraOutputs.filter((output) =>
            fs.existsSync(path.join(outDir, output)),
          ),
        });
      }

      const htmlPath = path.join(this.config.outDir, 'index.html');
      const runtimePath = path.join(this.config.outDir, TESTIFY_RUNTIME_FILE_NAME);
      const preserveHtml = this.shouldPreserve()
        && fs.existsSync(htmlPath)
        && fs.existsSync(runtimePath)
        && !this.config.fileFilter;
      if (!(this.config.headless && this.config.browser === 'node') && !preserveHtml) {
        logger.preparationStep('PAGE', 'Generating browser test page...');
        if (this.config.watch) {
          await this.htmlGenerator.generateHtmlFileWithHmr();
        } else {
          await this.htmlGenerator.generateHtmlFile(
            selectedSpecArtifacts,
            this.browserCachedSpecResults,
          );
        }
        logger.preparationStep(
          'PAGE',
          this.config.watch
            ? RunnerMessages.generatedHmrTestPage()
            : RunnerMessages.generatedTestPage(),
          true,
        );
      } else if (preserveHtml) {
        logger.preparationStep('PAGE', RunnerMessages.preservingExistingHtml(), true);
      }

      const runnerPath = path.join(this.config.outDir, 'test-runner.mjs');
      const preserveRunner = this.shouldPreserve() && fs.existsSync(runnerPath) && !this.config.fileFilter;
      if (this.config.headless && this.config.browser === 'node' && !preserveRunner) {
        logger.preparationStep('RUNNER', 'Generating Node test runner...');
        this.nodeTestRunner.generateTestRunner(this.selectedSpecArtifacts, specSourceByArtifact);
        logger.preparationComplete('RUNNER', 'test-runner.mjs ready');
      } else if (this.config.headless && this.config.browser === 'node' && preserveRunner) {
        logger.preparationStep('RUNNER', RunnerMessages.preservingExistingRunner(), true);
      }

      saveDependencyCacheIfBuilt?.();
      return 'built';
    } catch (error) {
      logger.error(RunnerMessages.preprocessFailed(error));
      throw error;
    }
  }

  async cleanup(): Promise<void> {
    this.cleanupPromise ??= (async () => {
      setResultCacheDisplayPath(null);
      this.consoleReporter?.closeLiveResults();
      // A failed close must not prevent the other resources from closing.
      const results = await Promise.allSettled([
        this.webSocketManager ? undefined : this.hmrManager?.stop(),
        this.webSocketManager?.cleanup(),
        this.browserManager.closeBrowser(),
      ]);
      this.hmrManager = null;
      this.webSocketManager = null;
      results.push(...await Promise.allSettled([this.httpServerManager.cleanup()]));
      const failures = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
      if (failures.length) throw new AggregateError(failures.map(result => result.reason), 'Test runner cleanup failed');
    })();
    return this.cleanupPromise;
  }

  abort(message?: string): number {
    this.aborting = true;
    this.abortExitCode = message === 'SIGTERM' ? EXIT_CODES.SIGTERM : EXIT_CODES.SIGINT;
    // abort() is synchronous; NodeTestRunner.stop() only resets runner state.
    this.nodeTestRunner?.stop().catch((error) => {
      logger.error(`Failed to stop the Node test runner: ${error instanceof Error ? error.message : String(error)}`);
    });
    this.browserManager.abort((message ?? 'SIGINT') as NodeJS.Signals);
    const exitCode = this.consoleReporter.hasCompletedRun()
      ? (message === 'SIGTERM' ? EXIT_CODES.SIGTERM : EXIT_CODES.SIGINT)
      : this.consoleReporter.testsAborted(message);
    // Programmatic abort must also release callers awaiting watch()/start();
    // the CLI path process.exit()s, but embedders would hang otherwise.
    this.finishResolve?.(exitCode);
    this.finishResolve = null;
    return exitCode;
  }

  async start(): Promise<number> {
    // `start()` is intentionally one-shot. Watch/HMR has its own explicit
    // entrypoint (`watch()`), used by the CLI only when --watch is present.
    if (this.started) {
      throw new ExitCodeError(
        EXIT_CODES.INVALID_USAGE,
        'BrowserRunner.start()/watch() was already called; create a new runner for another run.',
      );
    }
    this.started = true;
    this.config.watch = false;

    await this.selectSpecFiles();
    this.beginPreparation();

    try {
      const preprocessResult = await this.preprocess();
      this.assertActive();
      if (preprocessResult === 'no-specs') {
        logger.flushPreparation();
        return EXIT_CODES.SUCCESS;
      }
      if (this.cachedBrowserRunResults) {
        return await this.runCachedBrowserMode();
      }
      await this.prepareBrowser();
      this.assertActive();
    } catch (error) {
      // preprocess() logs its failure into the card with step attribution;
      // re-logging here would render the same error twice. Only wrap it.
      // Discovery/build/config failures are user-fixable inputs, so they map
      // to CONFIG_ERROR; INTERNAL_ERROR stays reserved for Testify defects.
      throw error instanceof ExitCodeError
        ? error
        : new ExitCodeError(EXIT_CODES.CONFIG_ERROR, String(error), { cause: error });
    }

    if (this.config.headless && this.config.browser !== 'node') {
      return await this.runHeadlessBrowserMode();
    } else if (this.config.headless && this.config.browser === 'node') {
      return await this.runHeadlessNodeMode();
    } else if (!this.config.headless && this.config.browser === 'node') {
      logger.error(RunnerMessages.invalidNodeHeadedMode());
      // The diagnostic is buffered while the preparation card is open; without
      // the flush a redirected run exits 3 with zero output.
      logger.flushPreparation();
      return EXIT_CODES.CONFIG_ERROR;
    } else {
      return await this.runHeadedBrowserMode();
    }
  }

  async watch(): Promise<number> {
    if (this.started) {
      throw new ExitCodeError(
        EXIT_CODES.INVALID_USAGE,
        'BrowserRunner.start()/watch() was already called; create a new runner for another run.',
      );
    }
    if (this.config.headless || this.config.browser === 'node') {
      logger.error(RunnerMessages.watchOnlyHeaded());
      logger.flushPreparation();
      return EXIT_CODES.CONFIG_ERROR;
    }
    this.started = true;

    this.config.watch = true;
    await this.selectSpecFiles();
    this.beginPreparation();
    try {
      const preprocessResult = await this.preprocess();
      this.assertActive();
      if (preprocessResult === 'no-specs') {
        logger.flushPreparation();
        return EXIT_CODES.SUCCESS;
      }
      await this.prepareBrowser();
      this.assertActive();
    } catch (error) {
      throw error instanceof ExitCodeError
        ? error
        : new ExitCodeError(EXIT_CODES.CONFIG_ERROR, String(error), { cause: error });
    }
    return await this.runWatchMode();
  }

  private async runWatchMode(): Promise<number> {
    logger.preparationStep('SERVER', 'Starting test server...');
    const server = await this.httpServerManager.startServer();
    this.assertActive();
    logger.preparationStep('SERVER', RunnerMessages.testServerRunning(this.config.port!), true);

    logger.preparationStep('HMR', RunnerMessages.startingHmrWatcher());

    this.webSocketManager = new WebSocketManager(this.fileDiscovery, this.config, server, this.consoleReporter);
    this.webSocketManager.once('userAgent', () => {
      this.consoleReporter.printEnvironmentNotice();
    });
    this.hmrManager = new HmrManager(this.fileDiscovery, this.config, this.viteConfigBuilder, this.viteCache, {
      selectedSpecFiles: this.selectedSpecFiles,
    });

    this.webSocketManager.enableHmr(this.hmrManager, this.selectedSpecArtifacts);
    await this.hmrManager.start();
    this.assertActive();
    logger.preparationComplete('HMR');

    logger.preparationStep('WS', RunnerMessages.webSocketReady(), true);
    logger.preparationStep('EXECUTE', RunnerMessages.startingBrowserTestSession());
    logger.preparationStep('READY', RunnerMessages.pressCtrlCToStop(), true);
    logger.flushPreparation();

    let shuttingDown = false;
    const watchFinishedPromise = new Promise<number>((resolve) => {
      this.finishResolve = resolve;
    });

    const shutdown = async (source: 'browser' | 'session') => {
      if (shuttingDown) return;
      shuttingDown = true;

      if (this.aborting) {
        // Ctrl+C already owns the terminal shutdown sequence.
      } else if (source === 'session') {
        logger.println(RunnerMessages.sessionExitRequested());
        await this.browserManager.closeBrowser();
      } else {
        logger.println(RunnerMessages.browserWindowClosed());
      }

      await this.cleanup();
      this.finishResolve?.(EXIT_CODES.SUCCESS);
      this.finishResolve = null;
    };

    this.webSocketManager.on(
      'sessionExitRequested',
      () => {
        shutdown('session').catch((error) => {
          logger.error(RunnerMessages.sessionExitCleanupFailed(error));
          this.finishResolve?.(EXIT_CODES.INTERNAL_ERROR);
          this.finishResolve = null;
        });
      },
    );

    const onBrowserClose = async () => {
      await shutdown('browser').catch((error) => {
        logger.error(RunnerMessages.sessionExitCleanupFailed(error));
        this.finishResolve?.(EXIT_CODES.INTERNAL_ERROR);
        this.finishResolve = null;
      });
    };

    try {
      await this.browserManager.openBrowser(
        this.config.port!,
        onBrowserClose,
        { exitOnClose: false },
      );
    } catch (error) {
      // BrowserManager owns launch diagnostics. The runner owns propagation and
      // cleanup only, otherwise the same Playwright failure is rendered twice.
      await this.cleanup();
      if (this.aborting) return this.abortExitCode;
      if (error instanceof ExitCodeError) return error.exitCode;
      return EXIT_CODES.INTERNAL_ERROR;
    }

    // Keep the runner alive until an explicit shutdown signal or browser close.
    return watchFinishedPromise;
  }

  private async runHeadlessBrowserMode(): Promise<number> {
    logger.preparationStep('SERVER', 'Starting test server...');
    const server = await this.httpServerManager.startServer();
    this.assertActive();
    await this.httpServerManager.waitForServerReady(`http://${TEST_SERVER_HOST}:${this.config.port}/index.html`, 10000);
    logger.preparationStep('SERVER', RunnerMessages.testServerRunning(this.config.port!), true);
    this.webSocketManager = new WebSocketManager(this.fileDiscovery, this.config, server, this.consoleReporter);

    let testSuccess = false;
    let coveragePromise: Promise<void> | undefined;
    let testsCompletedResolve: (() => void) | null = null;
    const testsCompletedPromise = new Promise<void>((resolve) => {
      testsCompletedResolve = resolve;
    });
    this.webSocketManager.on('testsCompleted', ({ success, coverage }) => {
      testSuccess = success;
      coveragePromise =
        this.coverageHost.generate(
          coverage,
        ).catch((error) => {
          logger.error(RunnerMessages.coverageGenerationFailed(error));
        });
      testsCompletedResolve?.();
    });

    const browserType = this.preparedBrowserType ?? await this.browserManager.checkBrowser(this.config.browser!);

    if (!browserType) {
      logger.error(`Browser "${this.config.browser}" is unavailable. Install it or explicitly choose --browser node.`);
      // checkBrowser funnels its install tips into the open preparation card;
      // flush before returning or a piped/CI run exits 3 with no output at all.
      logger.flushPreparation();
      await this.cleanup();
      return EXIT_CODES.CONFIG_ERROR;
    }

    try {
      logger.preparationStep('EXECUTE', RunnerMessages.startingBrowserTestSession());
      logger.flushPreparation();
      await this.browserManager.runHeadlessBrowserTests(browserType, this.config.port!);
      // Wait for the jasmineDone WebSocket message to be processed so the final
      // summary is printed before we tear down the WebSocket server and exit.
      let completionTimedOut = false;
      let completionTimeout: NodeJS.Timeout | undefined;
      const testsCompletedTimeout = new Promise<void>((_, reject) => {
        completionTimeout = setTimeout(() => {
          completionTimedOut = true;
          reject(new Error('Timed out waiting for test completion message'));
        }, 5000);
      });
      try {
        await Promise.race([testsCompletedPromise, testsCompletedTimeout]).catch((error) => {
          logger.error(RunnerMessages.testsCompletedTimeout(error.message));
        });
      } finally {
        clearTimeout(completionTimeout);
      }
      // An infrastructure timeout (the bridge died before reporting
      // jasmineDone) is not a test failure: report it as an internal error
      // instead of a red run with zero failing specs.
      if (completionTimedOut) {
        await this.cleanup();
        return EXIT_CODES.INTERNAL_ERROR;
      }
      if (coveragePromise) await coveragePromise.catch((error) => {
        logger.error(RunnerMessages.coverageGenerationFailed(error));
      });
      const selectorEmpty = this.webSocketManager?.selectorMatchedNothing === true;
      this.persistBrowserResultCache();
      await this.cleanup();
      if (!testSuccess) {
        return EXIT_CODES.TEST_FAILURES;
      }
      if (this.config.selector && selectorEmpty) {
        logger.error(RunnerMessages.selectorMatchedNoTests(this.describeSelector()));
        return EXIT_CODES.INVALID_USAGE;
      }
      return EXIT_CODES.SUCCESS;
    } catch (error) {
      if (error instanceof ExitCodeError) {
        if (coveragePromise) await coveragePromise.catch((error) => { logger.error(`${error instanceof Error ? error.stack ?? error.message : String(error)}`); });
        await this.cleanup();
        return error.exitCode;
      }
      logger.error(RunnerMessages.browserTestExecutionFailed(error));
      if (coveragePromise) await coveragePromise.catch((error) => { logger.error(`${error instanceof Error ? error.stack ?? error.message : String(error)}`); });
      await this.cleanup();
      return EXIT_CODES.INTERNAL_ERROR;
    }
  }

  private async runCachedBrowserMode(): Promise<number> {
    const entries = this.cachedBrowserRunResults;
    if (!entries) return EXIT_CODES.SUCCESS;
    const startedAt = Date.now();
    const suitesById = new Map<string, { suite: any; specs: Array<{ raw: any; catalog: any }> }>();
    const orderedSpecs: any[] = [];
    let failedSpecs = 0;
    let incompleteSpecs = 0;

    for (const [file, entry] of Object.entries(entries)) {
      for (const raw of entry.specResults ?? []) {
        const description = typeof raw.description === 'string' ? raw.description : '';
        const fullName = typeof raw.fullName === 'string' && raw.fullName ? raw.fullName : description;
        const rawSuiteId = typeof (raw as any).parentSuiteId === 'string' && (raw as any).parentSuiteId
          ? (raw as any).parentSuiteId
          : 'cached-suite';
        const suiteId = `${file}::${rawSuiteId}`;
        const specId = `${file}::${raw.id}`;
        let group = suitesById.get(suiteId);
        if (!group) {
          const suiteFullName = description && fullName.endsWith(description) && fullName.length > description.length
            ? fullName.slice(0, fullName.length - description.length).trim()
            : '';
          const suiteName = suiteFullName || norm(file);
          group = {
            suite: { id: suiteId, description: suiteName, fullName: suiteFullName || suiteName },
            specs: [],
          };
          suitesById.set(suiteId, group);
        }
        const catalogSpec = {
          id: specId,
          description,
          fullName,
          suiteId,
          file: norm(file),
        };
        orderedSpecs.push(catalogSpec);
        group.specs.push({ raw, catalog: catalogSpec });
        const status = raw.status === 'pending' ? 'skipped' : raw.status;
        if (status === 'failed') failedSpecs++;
        else if (status === 'incomplete') incompleteSpecs++;
      }
    }

    logger.preparationStep('CACHE', 'All selected specs are unchanged; replaying cached results', true);
    logger.flushPreparation();

    if (orderedSpecs.length === 0) {
      await this.cleanup();
      return EXIT_CODES.SUCCESS;
    }

    const reporter = this.consoleReporter;
    reporter.setCatalog({
      suites: [...suitesById.values()].map((group) => group.suite),
      specs: orderedSpecs,
    });
    const jasmineEnv = this.config.jasmineConfig?.env ?? {};
    reporter.jasmineStarted({
      totalSpecsDefined: orderedSpecs.length,
      order: { random: !!jasmineEnv.random, seed: jasmineEnv.seed ?? 0 },
    });
    for (const group of suitesById.values()) {
      reporter.suiteStarted(group.suite);
      for (const { raw, catalog } of group.specs) {
        reporter.specStarted(catalog);
        reporter.specDone({
          ...raw,
          id: catalog.id,
          description: catalog.description,
          fullName: catalog.fullName,
          file: catalog.file,
        });
      }
      reporter.suiteDone({ ...group.suite, failedExpectations: [] });
    }
    if (this.resultCacheState) {
      const resultsByFile: Record<string, ExecutionSpecResult[]> = {};
      for (const [file, entry] of Object.entries(entries)) {
        resultsByFile[file] = entry.specResults;
      }
      this.persistCollectedResultCache(resultsByFile);
    }
    reporter.jasmineDone({
      overallStatus: failedSpecs > 0 ? 'failed' : incompleteSpecs > 0 ? 'incomplete' : 'passed',
      failedExpectations: [],
      totalTime: Date.now() - startedAt,
    });

    await this.cleanup();
    return failedSpecs > 0 ? EXIT_CODES.TEST_FAILURES : EXIT_CODES.SUCCESS;
  }

  private async runHeadlessNodeMode(): Promise<number> {
    // Spec console output must not reach stdout while the live result table
    // is cursor-redrawn: interleaved writes (for example the Angular dev-mode
    // banner printed by the specs themselves) desynchronize the redraw and
    // stack duplicate table rows. Buffer it and flush after the table closes.
    const capture = installConsoleCapture();
    try {
      const result =
        await runNodeCli(this.nodeTestRunner, { handleSignals: false, setProcessExitCode: false });

      if (this.aborting) return this.abortExitCode;
      // An explicit selector that ran zero tests is a usage error (the --file
      // contract already exits 2 pre-run; this closes the --suite/spec gap).
      // A silent green run on a typo'd selector is a CI-trust hole.
      if (this.config.selector && result.total === 0) {
        logger.error(RunnerMessages.selectorMatchedNoTests(this.describeSelector()));
        return EXIT_CODES.INVALID_USAGE;
      }
      this.persistResultCache(result);
      return getExecutionExitCode(
        result,
      );
    } catch (error) {
      // NodeTestRunner.start() already logged the execution error with its
      // stack; swallowing here keeps the CLI backstop from re-rendering it.
      if (this.aborting) return this.abortExitCode;
      // Errors thrown before the runner's own flush (e.g. the "already
      // running" guard) are buffered in the open card; surface them.
      logger.flushPreparation();
      if (error instanceof ExitCodeError) return error.exitCode;
      return EXIT_CODES.INTERNAL_ERROR;
    } finally {
      const lines = capture.flush();
      // Plain lines, not logger panels: this is the specs' own console
      // output, and the result table has already closed.
      if (lines.length > 0 && !this.config.suppressConsoleLogs && !this.aborting) {
        for (const line of lines) process.stdout.write(`${line}\n`);
      }
      capture.restore();
    }
  }

  private async runHeadedBrowserMode(): Promise<number> {
    logger.preparationStep('SERVER', 'Starting test server...');
    const server = await this.httpServerManager.startServer();
    this.assertActive();
    logger.preparationStep('SERVER', RunnerMessages.testServerRunning(this.config.port!), true);
    let testsCompleted = false;
    let testSuccess = false;
    let finishHeadedRunPromise: Promise<void> | undefined;
    this.webSocketManager = new WebSocketManager(this.fileDiscovery, this.config, server, this.consoleReporter);

    const finishHeadedRun = async (coverage: Record<string, any> | undefined): Promise<void> => {
      await this.coverageHost.generate(
        coverage,
      ).catch((error) => {
        logger.error(RunnerMessages.coverageGenerationFailed(error));
      });
      this.persistBrowserResultCache();
    };

    this.webSocketManager.on('testsCompleted', ({ success, coverage }) => {
      if (testsCompleted) {
        return;
      }
      testsCompleted = true;
      testSuccess = success;
      finishHeadedRunPromise = finishHeadedRun(coverage).catch((error) => {
        logger.error(RunnerMessages.finishHeadedRunFailed(error));
      });
    });

    this.webSocketManager.on('sessionExitRequested', () => {
      const closeAfterFinish = async () => {
        if (finishHeadedRunPromise) await finishHeadedRunPromise;
        await this.browserManager.closeBrowser();
      };
      closeAfterFinish().catch((error) => {
        logger.error(RunnerMessages.sessionExitCleanupFailed(error));
      });
    });

    const runFinishedPromise = new Promise<number>((resolve) => {
      this.finishResolve = resolve;
    });
    const resolveRun = (code: number) => {
      this.finishResolve?.(code);
      this.finishResolve = null;
    };

    const onBrowserClose = async () => {
      if (this.aborting) return;
      try {
        const promise = new Promise<void>((resolve) => {
          if (!testsCompleted) {
            setImmediate(() => {
              logger.clearLine();
              logger.printRaw('\n');
              logger.clearLine();
              this.consoleReporter.testsAborted();
              logger.clearLine();
              logger.printRaw('\n');
              logger.println(RunnerMessages.browserWindowClosedPrematurely());
              resolve();
            });
          } else {
            resolve();
          }
        });

        await promise;
        // Wait for finishHeadedRun to complete before cleanup and exit
        if (finishHeadedRunPromise) {
          await finishHeadedRunPromise.catch((error) => { logger.error(`${error instanceof Error ? error.stack ?? error.message : String(error)}`); });
        }
        await this.cleanup();
        if (!testsCompleted) {
          resolveRun(EXIT_CODES.SIGINT);
          return;
        }
        if (!testSuccess) {
          resolveRun(EXIT_CODES.TEST_FAILURES);
          return;
        }
        resolveRun(EXIT_CODES.SUCCESS);
      } catch (error) {
        logger.error(RunnerMessages.sessionExitCleanupFailed(error));
        resolveRun(EXIT_CODES.INTERNAL_ERROR);
      }
    };

    try {
      logger.preparationStep('EXECUTE', RunnerMessages.startingBrowserTestSession());
      logger.flushPreparation();
      await this.browserManager.openBrowser(
        this.config.port!,
        onBrowserClose,
      );
    } catch (error) {
      // BrowserManager owns launch diagnostics. The runner owns propagation and
      // cleanup only, otherwise the same Playwright failure is rendered twice.
      await this.cleanup();
      if (this.aborting) return this.abortExitCode;
      if (error instanceof ExitCodeError) return error.exitCode;
      return EXIT_CODES.INTERNAL_ERROR;
    }

    // Keep the runner alive until the browser closes or an explicit shutdown signal.
    return runFinishedPromise;
  }
}
