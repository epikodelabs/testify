import * as fs from 'node:fs';
import * as path from 'node:path';
import { FSWatcher, watch } from 'chokidar';
import { EventEmitter } from 'node:events';
import { ViteJasmineConfig } from './vite-jasmine-config';
import { capitalize, norm } from './utils';
import { ViteConfigBuilder } from './vite-config-builder';
import { glob } from 'glob';
import picomatch from 'picomatch';
import { FileDiscoveryService } from './file-discovery-service';
import {
  buildDependencyGraph as buildSharedDependencyGraph,
  computeAffectedFiles,
} from './dependency-graph';
import { logger } from './logger';
import { HmrMessages } from './log-messages';

// Dynamic import to avoid top-level await issues
let viteBuild: any = null;
async function getViteBuild() {
  if (!viteBuild) {
    const vite = await import('vite');
    viteBuild = vite.build;
  }
  return viteBuild;
}

export interface HmrUpdate {
  type:
    | 'update'
    | 'full-reload'
    | 'test-update'
    | 'test-remove';
  /**
   * Compiled artifact names covered by this update. One rebuild pass emits a
   * single batched message for every rebuilt spec instead of one message per
   * file, so the browser applies the batch with one summary log rather than
   * flooding the CLI with forwarded per-file console output.
   */
  paths: string[];
  timestamp: number;
  affectedTests?: string[];
  reason?: string;
}

export interface FileFilter {
  include?: string[];
  exclude?: string[];
  extensions?: string[];
}

export interface RebuildStats {
  changedFiles: string[];
  rebuiltFiles: string[];
  duration: number;
  timestamp: number;
  updateType: 'test-only' | 'source-change' | 'full';
}

export type SourceChangeStrategy = 'smart' | 'always-reload' | 'never-reload';

export interface HmrManagerOptions {
  selectedSpecFiles?: string[];
  fileFilter?: Partial<FileFilter>;
  rebuildMode?: 'all' | 'selective';
  sourceChangeStrategy?: SourceChangeStrategy;
  criticalSourcePatterns?: string[]; // patterns that always trigger full reload
}

export class HmrManager extends EventEmitter {
  private selectedSpecFiles: Set<string> | undefined;
  private watcher: FSWatcher | null = null;
  private stopPromise: Promise<void> | null = null;
  private stopped = false;
  private cancelReady: (() => void) | null = null;
  private rebuildQueue: Set<string> = new Set();
  private directChanges: Set<string> = new Set();
  private allFiles: string[] = [];

  // ✅ FIX: Add atomic operation queue
  private operationQueue: Promise<void> = Promise.resolve();
  private rebuildPromise: Promise<void> | null = null;

  private fileFilter: FileFilter = {
    include: [],
    exclude: ['**/node_modules/**', '**/.git/**', '**/dist/**', '**/coverage/**'],
    extensions: ['.ts', '.js', '.mjs']
  };

  private dependencyGraph: Map<string, Set<string>> = new Map();
  /** Test seam: overrides the dynamically imported Vite build function. */
  private viteBuild: ((config: any) => Promise<any>) | null = null;
  private reverseDependencyGraph: Map<string, Set<string>> = new Map();
  private pathAliases: Record<string, string> = {};
  private rebuildMode: 'all' | 'selective' = 'selective';
  private sourceChangeStrategy: SourceChangeStrategy = 'smart';
  private criticalSourcePatterns: string[] = [
    '**/config/**',
    '**/setup/**',
    '**/*.config.*',
    '**/bootstrap.*',
    '**/main.*',
    '**/index.*' // root-level index files
  ];

  private srcDirs: string[];
  private testDirs: string[];

  constructor(
    private fileDiscovery: FileDiscoveryService,
    private config: ViteJasmineConfig,
    private viteConfigBuilder: ViteConfigBuilder,
    private viteCache: any = null,
    options?: HmrManagerOptions
  ) {
    super();
    this.selectedSpecFiles = options?.selectedSpecFiles
      ? new Set(options.selectedSpecFiles.map(file => this.normalizedAbsolutePath(file))) : undefined;
    // Track EVERY configured dir: classification used to consult only index 0,
    // so specs in additional testDirs were invisible to HMR (no rebuild, no
    // update, no error) while initial discovery scanned all of them.
    const srcDirs = Array.isArray(config.srcDirs) && config.srcDirs.length > 0 ? config.srcDirs : ['./src'];
    const testDirs = Array.isArray(config.testDirs) && config.testDirs.length > 0 ? config.testDirs : ['./tests'];
    this.srcDirs = srcDirs.map(dir => this.normalizedAbsolutePath(dir));
    this.testDirs = testDirs.map(dir => this.normalizedAbsolutePath(dir));
    this.pathAliases = (this.viteConfigBuilder as any).createPathAliases();
    if (options?.fileFilter) this.fileFilter = { ...this.fileFilter, ...options.fileFilter };
    if (options?.rebuildMode) this.rebuildMode = options.rebuildMode;
    if (options?.sourceChangeStrategy) this.sourceChangeStrategy = options.sourceChangeStrategy;
    if (options?.criticalSourcePatterns) {
      this.criticalSourcePatterns = [...this.criticalSourcePatterns, ...options.criticalSourcePatterns];
    }
  }

  setFileFilter(filter: Partial<FileFilter>): void {
    this.fileFilter = { ...this.fileFilter, ...filter };
    logger.println(HmrMessages.fileFilterUpdated(this.fileFilter));
  }

  setRebuildMode(mode: 'all' | 'selective'): void {
    this.rebuildMode = mode;
    logger.println(HmrMessages.rebuildModeSet(mode));
  }

  setSourceChangeStrategy(strategy: SourceChangeStrategy): void {
    this.sourceChangeStrategy = strategy;
    logger.println(HmrMessages.sourceChangeStrategySet(strategy));
  }

  private matchesFilter(filePath: string): boolean {
    if (this.selectedSpecFiles && /\.(?:spec|test)\.(?:[cm]?[jt]sx?)$/i.test(filePath) &&
        !this.selectedSpecFiles.has(this.normalizedAbsolutePath(filePath))) return false;
    const normalizedPath = filePath;

    if (this.fileFilter.extensions?.length) {
      const ext = path.extname(normalizedPath);
      if (!this.fileFilter.extensions.includes(ext)) return false;
    }

    if (this.fileFilter.exclude?.length) {
      if (picomatch.isMatch(normalizedPath, this.fileFilter.exclude)) return false;
    }

    if (this.fileFilter.include?.length) {
      if (!picomatch.isMatch(normalizedPath, this.fileFilter.include)) return false;
    }

    return true;
  }

  /**
   * Determines if a file is a test file.
   *
   * Test and source directories may intentionally overlap (for example both
   * may be "./src"), so directory membership alone cannot classify a file.
   */
  private isTestFile(filePath: string): boolean {
    const normalized = this.normalizedAbsolutePath(filePath);

    if (
      !this.testDirs.some(
        (dir) => this.isWithinDirectory(normalized, dir),
      )
    ) {
      return false;
    }

    return /\.(?:spec|test)\.(?:ts|tsx|js|jsx|mts|cts|mjs)$/i
      .test(normalized);
  }

  /**
   * Determines if a file is a source file.
   *
   * Specs are never sources, even when testDirs and srcDirs point at the
   * same directory.
   */
  private isSourceFile(filePath: string): boolean {
    const normalized = this.normalizedAbsolutePath(filePath);

    return (
      this.srcDirs.some(
        (dir) => this.isWithinDirectory(normalized, dir),
      ) &&
      !this.isTestFile(
        normalized,
      )
    );
  }

  /** The configured dir containing filePath (first match), for display paths. */
  private containingDir(filePath: string, dirs: string[]): string {
    const normalized = this.normalizedAbsolutePath(filePath);
    return dirs.find(dir => this.isWithinDirectory(normalized, dir)) ?? dirs[0];
  }

  /** The dir a file's display path is relative to (test dirs take priority). */
  private displayDirFor(filePath: string): string {
    return this.isTestFile(filePath)
      ? this.containingDir(filePath, this.testDirs)
      : this.containingDir(filePath, this.srcDirs);
  }

  private isWithinAnyTestDir(dirPath: string): boolean {
    const normalized = this.normalizedAbsolutePath(dirPath);
    return this.testDirs.some(dir => this.isWithinDirectory(normalized, dir));
  }

  private normalizedAbsolutePath(filePath: string): string {
    const normalized = norm(path.resolve(filePath));
    return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
  }

  /**
   * Canonical form for watcher events and every identity structure keyed by
   * file paths (allFiles, the dependency graphs, the rebuild queues, the
   * build input map): an absolute path with forward slashes.
   *
   * Watch targets may be relative — the default config keeps srcDirs/testDirs
   * relative — and chokidar then delivers RELATIVE event paths. Using those
   * verbatim desynchronizes them from the absolute paths the initial
   * `absolute: true` glob produced, so graph lookups and membership checks
   * silently miss and every change falls back to a full rebuild.
   */
  private toCanonicalEventPath(filePath: string): string {
    return norm(path.resolve(filePath));
  }

  private isWithinDirectory(filePath: string, directory: string): boolean {
    return filePath === directory || filePath.startsWith(`${directory}/`);
  }

  /**
   * Checks if a source file is critical and requires full reload
   */
  private isCriticalSourceFile(filePath: string): boolean {
    if (!this.isSourceFile(filePath)) return false;
    
    const normalized = norm(filePath);
    return this.criticalSourcePatterns.some(pattern => 
      picomatch.isMatch(normalized, pattern)
    );
  }

  /**
   * Determines the appropriate update strategy based on what changed
   */
  private determineUpdateStrategy(
    changedFiles: string[],
    changeType: 'add' | 'change' | 'unlink' | 'addDir' | 'unlinkDir'
  ): { type: HmrUpdate['type']; reason: string } {
    const hasSourceChanges = changedFiles.some(f => this.isSourceFile(f));
    const hasTestChanges = changedFiles.some(f => this.isTestFile(f));
    const hasCriticalChanges = changedFiles.some(f => this.isCriticalSourceFile(f));

    // Test-only changes never require full reload
    if (!hasSourceChanges && hasTestChanges) {
      return {
        type: 'test-update',
        reason: 'Test files changed - incremental update'
      };
    }

    // Source file/directory removal - check if critical
    if (changeType === 'unlink' || changeType === 'unlinkDir') {
      if (hasCriticalChanges) {
        return {
          type: 'full-reload',
          reason: 'Critical source file/directory removed'
        };
      }
      // Non-critical source removal can be handled with update
      return {
        type: 'update',
        reason: 'Source file/directory removed - updating dependents'
      };
    }

    // Source file/directory addition
    if (changeType === 'add' || changeType === 'addDir') {
      // New sources don't require full reload, just build them
      return {
        type: 'update',
        reason: 'Source file/directory added - building new modules'
      };
    }

    // Source file modification - apply strategy
    if (hasSourceChanges) {
      if (this.sourceChangeStrategy === 'always-reload') {
        return {
          type: 'full-reload',
          reason: 'Source changed - always-reload strategy'
        };
      }

      if (this.sourceChangeStrategy === 'never-reload') {
        return {
          type: 'update',
          reason: 'Source changed - never-reload strategy'
        };
      }

      // Smart strategy
      if (hasCriticalChanges) {
        return {
          type: 'full-reload',
          reason: 'Critical source file changed'
        };
      }

      return {
        type: 'update',
        reason: 'Source changed - incremental update'
      };
    }

    // Default to update
    return {
      type: 'update',
      reason: 'General update'
    };
  }

  /**
   * Rebuilds the dependency graph using the same AST-based graph builder as
   * result-cache invalidation, so both paths agree on local imports, aliases,
   * query imports, type-only imports, and dynamic imports.
   */
  private async buildDependencyGraph(): Promise<void> {
    const existingFiles = this.allFiles.filter(fs.existsSync);
    this.dependencyGraph = buildSharedDependencyGraph(
      existingFiles,
      this.pathAliases,
    );
    this.reverseDependencyGraph = new Map();
    for (const [file, dependencies] of this.dependencyGraph) {
      for (const dependency of dependencies) {
        if (!this.reverseDependencyGraph.has(dependency)) {
          this.reverseDependencyGraph.set(dependency, new Set());
        }
        this.reverseDependencyGraph.get(dependency)!.add(file);
      }
    }
  }

  private getFilesToRebuild(changedFile: string): Set<string> {
    const filesToRebuild = new Set<string>();

    if (this.rebuildMode === 'all') {
      // ✅ FIX: Only include existing files in "all" mode
      this.allFiles.filter(fs.existsSync).forEach(f => filesToRebuild.add(f));
      return filesToRebuild;
    }

    const normalized = this.toCanonicalEventPath(changedFile);
    if (this.isTestFile(normalized)) {
      // A changed spec invalidates itself and any specs importing it; its own
      // dependency subtree's sibling specs are unrelated to the edit.
      const queue = [normalized];
      const visited = new Set<string>();
      while (queue.length) {
        const current = queue.shift()!;
        if (visited.has(current)) continue;
        visited.add(current);
        if (fs.existsSync(current)) filesToRebuild.add(current);
        this.reverseDependencyGraph.get(current)?.forEach((dependent) => {
          if (fs.existsSync(dependent)) queue.push(dependent);
        });
      }
      return filesToRebuild;
    }

    // Same affected-set algorithm as result-cache invalidation: the changed
    // source subtree plus every transitive dependent.
    for (const file of computeAffectedFiles([normalized], this.dependencyGraph)) {
      if (fs.existsSync(file)) filesToRebuild.add(file);
    }
    return filesToRebuild;
  }

  /**
   * Gets all test files affected by a source change
   */
  private getAffectedTests(sourceFile: string): string[] {
    const allDependents = this.getFilesToRebuild(sourceFile);
    return Array.from(allDependents).filter(f => this.isTestFile(f) && fs.existsSync(f));
  }

  async start(): Promise<void> {
    const watchDirs = [...(this.config.srcDirs || []), ...(this.config.testDirs || [])].filter(Boolean);
    const watchTargets = watchDirs.length > 0 ? watchDirs : [...this.srcDirs, ...this.testDirs];
    await this.initializeTrackedFiles(watchTargets);
    // Populate reverse dependencies before the first edit. Without this,
    // the first library-source change has no known dependent spec and is
    // incorrectly treated as a rebuild with nothing to execute.
    await this.buildDependencyGraph();
    if (this.stopped) throw new Error('HMR startup cancelled during cleanup');
    const watcher = this.createWatcher(watchTargets);
    this.watcher = watcher;

    watcher.on('change', filePath => {
      filePath = this.toCanonicalEventPath(filePath);
      if (!this.matchesFilter(filePath)) return;
      this.queueRebuild(filePath, 'change').catch(error => {
        logger.error(HmrMessages.rebuildFailed(error));
      });
    });
    watcher.on('add', filePath => {
      filePath = this.toCanonicalEventPath(filePath);
      if (!this.matchesFilter(filePath)) return;
      this.handleFileAdd(filePath).catch(error => {
        logger.error(HmrMessages.errorInHandleFileAdd(error));
      });
    });

    watcher.on('unlink', filePath => {
      filePath = this.toCanonicalEventPath(filePath);
      if (!this.matchesFilter(filePath)) return;
      this.handleFileRemove(filePath).catch(error => {
        logger.error(HmrMessages.errorInHandleFileRemove(error));
      });
    });

    watcher.on('addDir', dirPath => this.handleDirectoryAdd(this.toCanonicalEventPath(dirPath)));
    watcher.on('unlinkDir', dirPath => this.handleDirectoryRemove(this.toCanonicalEventPath(dirPath)));

    // Without an 'error' listener, a watcher failure (EACCES/EMFILE) is thrown
    // by EventEmitter as an uncaughtException and kills the watch session with
    // no Testify diagnostic.
    watcher.on('error', (error: unknown) => {
      logger.error(HmrMessages.watcherError(error));
      this.emit('hmr:error', error);
    });

    // Hold start() open until the initial scan finishes so the watcher's
    // summary lands inside the preparation card instead of after it. A watcher
    // error before 'ready' must reject instead of hanging start() forever.
    await new Promise<void>((resolveReady, rejectReady) => {
      let settled = false;
      const onStartupError = (error: unknown) => settle(() => rejectReady(error));
      const settle = (settleFn: () => void) => {
        if (settled) return;
        settled = true;
        this.cancelReady = null;
        watcher.removeListener('error', onStartupError);
        settleFn();
      };
      this.cancelReady = () => settle(() => rejectReady(new Error('HMR startup cancelled during cleanup')));
      watcher.once('ready', () => {
        if (settled) return;
        logger.preparationStep('HMR', HmrMessages.watchingFiles(this.allFiles.length, this.rebuildMode, this.sourceChangeStrategy));
        this.emit('hmr:ready');
        settle(resolveReady);
      });
      watcher.on('error', onStartupError);
    });
  }

  private createWatcher(watchTargets: string[]): FSWatcher {
    return watch(watchTargets, {
      ignored: /(^|[\/\\])\../,
      persistent: true,
      ignoreInitial: true,
    });
  }

  private async initializeTrackedFiles(watchTargets: string[]): Promise<void> {
    const defaultExtensions = this.fileFilter.extensions!.join(',');
    const seen = new Set(this.allFiles);
    for (const target of watchTargets) {
      const normalizedTarget = norm(target);
      if (!fs.existsSync(normalizedTarget)) continue;

      const pattern = norm(path.join(normalizedTarget, `**/*{${defaultExtensions}}`));
      const files = (await glob(pattern, { absolute: true, ignore: ['**/node_modules/**'] }))
        .filter(f => this.matchesFilter(norm(f)));

      for (const file of files) {
        const normalized = norm(file);
        if (!seen.has(normalized)) {
          seen.add(normalized);
          this.allFiles.push(normalized);
        }
      }
    }
  }

  private async handleFileAdd(filePath: string): Promise<void> {
    // ✅ FIX: Use operation queue to prevent race conditions
    this.operationQueue = this.operationQueue.then(async () => {
      filePath = this.toCanonicalEventPath(filePath);
      if (!this.allFiles.includes(filePath)) {
        this.allFiles.push(filePath);
        
        const fileType = this.isTestFile(filePath) ? 'test' :
                        this.isSourceFile(filePath) ? 'source' : 'unknown';
        const output = norm(path.relative(this.displayDirFor(filePath), filePath));
        logger.println(HmrMessages.fileAdded(capitalize(fileType), output));
        
        await this.queueRebuild(
          filePath,
          'add',
        );
      }
    }).catch(error => {
      logger.error(HmrMessages.errorInHandleFileAdd(error));
    });
    
    await this.operationQueue;
  }

  private async handleFileRemove(filePath: string): Promise<void> {
    // ✅ FIX: Use operation queue for atomic file removal
    this.operationQueue = this.operationQueue.then(async () => {
      filePath = this.toCanonicalEventPath(filePath);
      
      if (!this.allFiles.includes(filePath)) return;
      this.viteConfigBuilder.removeFromInputMap(filePath);

      // ✅ CRITICAL: Remove from rebuild queue immediately to prevent build errors
      this.rebuildQueue.delete(filePath);
      this.directChanges.delete(filePath);

      const removedTest = this.isTestFile(filePath);
      const affectedFiles = new Set<string>();
      if (!removedTest) {
        // Result-cache invalidation treats any removed non-spec file as a
        // source removal and invalidates every cached spec.
        for (const file of this.allFiles) {
          if (file !== filePath && this.isTestFile(file) && fs.existsSync(file)) {
            affectedFiles.add(file);
          }
        }
      } else {
        const dependents = this.reverseDependencyGraph.get(filePath);
        dependents?.forEach(d => {
          if (fs.existsSync(d)) {
            affectedFiles.add(d);
          }
        });
      }

      this.allFiles = this.allFiles.filter(f => f !== filePath);
      this.dependencyGraph.delete(filePath);
      this.reverseDependencyGraph.delete(filePath);

      for (const deps of this.dependencyGraph.values()) deps.delete(filePath);
      for (const [depKey, dep] of this.reverseDependencyGraph) {
        dep.delete(filePath);
        if (dep.size === 0) this.reverseDependencyGraph.delete(depKey);
      }

      const fileType = this.isTestFile(filePath) ? 'test' : 
                      this.isSourceFile(filePath) ? 'source' : 'unknown';
      let output = norm(path.relative(this.displayDirFor(filePath), filePath));
      logger.println(HmrMessages.fileRemoved(capitalize(fileType), output));

      // Determine update strategy
      const strategy = this.determineUpdateStrategy([filePath], 'unlink');

      output = norm(path.join(this.config.outDir, this.fileDiscovery.getOutputName(filePath)));

      if (fs.existsSync(output)) fs.rmSync(output);
      // getOutputName() yields '.mjs' names, so the old /\.js$/ rewrite never
      // matched and the real '<name>.mjs.map' file was left behind forever.
      const map = output + '.map';
      if (fs.existsSync(map)) fs.rmSync(map);

      this.emit('hmr:update', {
        type:
          removedTest
            ? 'test-remove'
            : strategy.type,
        paths: [
          this.fileDiscovery
            .getOutputName(filePath),
        ],
        timestamp:
          Date.now(),
        affectedTests:
          removedTest
            ? undefined
            : Array.from(
                affectedFiles,
              ).filter(
                (file) =>
                  this.isTestFile(file),
              ),
        reason:
          removedTest
            ? 'Test file removed'
            : strategy.reason,
      });

      if (this.rebuildMode === 'selective' && affectedFiles.size > 0) {
        affectedFiles.forEach(f => this.queueRebuild(f, 'change'));
      }
    }).catch(error => {
      logger.error(HmrMessages.errorInHandleFileRemove(error));
    });
    
    await this.operationQueue;
  }

  private async handleDirectoryAdd(dirPath: string): Promise<void> {
    // ✅ FIX: Use operation queue
    this.operationQueue = this.operationQueue.then(async () => {
      dirPath = this.toCanonicalEventPath(dirPath);
      // Configured dirs are canonicalized (lowercased on win32) by
      // normalizedAbsolutePath, so classify through the same helper instead
      // of comparing raw casing.
      const dirType = this.isWithinAnyTestDir(dirPath) ? 'test' : 'source';
      const output = norm(path.relative(dirType === 'test' ? this.containingDir(dirPath, this.testDirs) : this.containingDir(dirPath, this.srcDirs), dirPath));
      logger.println(HmrMessages.directoryAdded(capitalize(dirType), output));
      
      const defaultExtensions = this.fileFilter.extensions!.join(',');
      const pattern = norm(path.join(dirPath, `**/*{${defaultExtensions}}`));
      const newFiles = (await glob(pattern, { absolute: true, ignore: ['**/node_modules/**'] }))
        .filter(f => this.matchesFilter(norm(f)));

      const filesToProcess: string[] = [];
      for (const file of newFiles) {
        const normalized = norm(file);
        if (!this.allFiles.includes(normalized)) {
          this.allFiles.push(normalized);
          filesToProcess.push(normalized);
        }
      }

      if (filesToProcess.length) {
        logger.println(HmrMessages.foundFilesInDirectory(filesToProcess.length, dirType));
        
        filesToProcess.forEach(f => this.queueRebuild(f, 'add'));
      }
    }).catch(error => {
      logger.error(HmrMessages.errorInHandleDirectoryAdd(error));
    });
    
    await this.operationQueue;
  }

  private async handleDirectoryRemove(dirPath: string): Promise<void> {
    // ✅ FIX: Use operation queue for atomic directory removal
    this.operationQueue = this.operationQueue.then(async () => {
      dirPath = this.toCanonicalEventPath(dirPath);

      // Configured dirs are canonicalized (lowercased on win32) by
      // normalizedAbsolutePath, so classify through the same helper instead
      // of comparing raw casing.
      const normalizedDirPath = this.normalizedAbsolutePath(dirPath);
      const dirType = this.isWithinAnyTestDir(dirPath) ? 'test' : 'source';
      const output = norm(path.relative(dirType === 'test' ? this.containingDir(dirPath, this.testDirs) : this.containingDir(dirPath, this.srcDirs), dirPath));
      logger.println(HmrMessages.directoryRemoved(capitalize(dirType), output));

      // Tracked paths are forward-slash normalized; path.sep on Windows is
      // '\', so compare via normalized isWithinDirectory instead.
      const removedFiles = this.allFiles.filter(f =>
        this.isWithinDirectory(this.normalizedAbsolutePath(f), normalizedDirPath),
      );
      const removedSet = new Set(removedFiles);
      const affectedFiles = new Set<string>();
      const removedTestArtifacts: string[] = [];
      const removedHasSource = removedFiles.some((file) => !this.isTestFile(file));

      if (removedHasSource) {
        // Removing any source invalidates every spec, matching the result
        // cache's removed-source rule.
        for (const file of this.allFiles) {
          if (!removedSet.has(file) && this.isTestFile(file) && fs.existsSync(file)) {
            affectedFiles.add(file);
          }
        }
      } else {
        for (const file of removedFiles) {
          this.reverseDependencyGraph.get(file)?.forEach(d => {
            if (!removedSet.has(d) && fs.existsSync(d)) {
              affectedFiles.add(d);
            }
          });
        }
      }

      // ✅ Remove all files in directory from rebuild queues to prevent build errors
      for (const file of removedFiles) {
        this.rebuildQueue.delete(file);
        this.directChanges.delete(file);
        const artifact = this.fileDiscovery.getOutputName(file);
        const compiledPath = path.join(this.config.outDir, artifact);
        fs.rmSync(compiledPath, { force: true });
        fs.rmSync(compiledPath + '.map', { force: true });
        if (this.isTestFile(file)) {
          removedTestArtifacts.push(artifact);
        }

        this.dependencyGraph.delete(file);
        this.reverseDependencyGraph.delete(file);

        for (const deps of this.dependencyGraph.values()) deps.delete(file);
        for (const [depKey, dep] of this.reverseDependencyGraph) {
          dep.delete(file);
          if (dep.size === 0) this.reverseDependencyGraph.delete(depKey);
        }
      }

      // Remove all files at once (more efficient)
      this.allFiles = this.allFiles.filter(f => !removedSet.has(f));

      // One batched removal message for the whole directory instead of one
      // per spec.
      if (removedTestArtifacts.length > 0) {
        this.emit('hmr:update', {
          type: 'test-remove',
          paths: removedTestArtifacts,
          timestamp: Date.now(),
          reason: 'Test files removed',
        });
      }

      // Determine strategy based on what was removed
      const strategy = this.determineUpdateStrategy(removedFiles, 'unlinkDir');
      this.viteConfigBuilder.removeMultipleFromInputMap(removedFiles);

      if (strategy.type === 'full-reload' && removedFiles.length > 0) {
        this.emit('hmr:update', {
          type: strategy.type,
          paths: [this.fileDiscovery.getOutputName(removedFiles[0])],
          timestamp: Date.now(),
          reason: strategy.reason,
        });
      }

      if (this.rebuildMode === 'selective' && affectedFiles.size > 0) {
        affectedFiles.forEach(f => this.queueRebuild(f, 'change'));
      }
    }).catch(error => {
      logger.error(HmrMessages.errorInHandleDirectoryRemove(error));
    });
    
    await this.operationQueue;
  }

  private async queueRebuild(filePath: string, changeType: 'add' | 'change' | 'unlink' = 'change') {
    if (this.stopped) return;
    const normalized = this.toCanonicalEventPath(filePath);
    
    // ✅ FIX: Skip if file doesn't exist (for unlink cases)
    if (changeType !== 'unlink' && !fs.existsSync(normalized)) {
      logger.warn(HmrMessages.skippingRebuildNonExistent(normalized));
      return;
    }
    
    this.directChanges.add(normalized);
    this.rebuildQueue.add(normalized);

    // If a rebuild is already in progress, return the same promise.
    // Multiple queued changes will be processed in the same rebuild loop.
    if (this.rebuildPromise) {
      return this.rebuildPromise;
    }

    this.rebuildPromise = this.rebuildAll().catch(error => {
      logger.error(HmrMessages.rebuildFailed(error));
      this.emit('hmr:error', error);
    }).finally(() => {
      this.rebuildPromise = null;
    });
    
    return this.rebuildPromise;
  }

  private async rebuildAll() {
    try {
      while (this.rebuildQueue.size > 0) {
        const startTime = Date.now();

        // ✅ FIX: Filter out deleted files from ALL queues before processing
        const changedFiles = Array.from(this.rebuildQueue).filter(file => {
          if (!fs.existsSync(file)) {
            logger.warn(HmrMessages.skippingDeletedFileFromQueue(file));
            return false;
          }
          return true;
        });

        this.rebuildQueue.clear();

        const directChangedFiles = Array.from(this.directChanges).filter(file => {
          if (!fs.existsSync(file)) {
            logger.warn(HmrMessages.skippingDeletedFileFromDirectChanges(file));
            return false;
          }
          return true;
        });
        this.directChanges.clear();

        if (changedFiles.length === 0) {
          logger.warn(HmrMessages.allQueuedFilesDeleted());
          continue;
        }

        // Refresh the graph from current files before selecting affected
        // specs so new imports and newly added files resolve exactly as they
        // would in a fresh cached run.
        await this.buildDependencyGraph();

        const filesToRebuild = new Set<string>();

        for (const file of changedFiles) {
          const deps = this.getFilesToRebuild(file);
          deps.forEach(f => {
            // ✅ FIX: Double verify files to rebuild still exist
            if (fs.existsSync(f)) {
              filesToRebuild.add(f);
            }
          });
        }

        let rebuiltFiles = Array.from(filesToRebuild);

        if (rebuiltFiles.length === 0) {
          logger.warn(HmrMessages.noValidFilesToRebuild());
          continue;
        }

        // Specs are the only build entries. Source files participate only in
        // dependency analysis and determine which specs are affected.
        const validSourceFiles =
          rebuiltFiles.filter(
            (file) =>
              this.isSourceFile(file) &&
              fs.existsSync(file),
          );

        const validTestFiles =
          rebuiltFiles.filter(
            (file) =>
              this.isTestFile(file) &&
              fs.existsSync(file),
          );

        // No spec depends on the changed files, so there is nothing to
        // rebuild. This matches result-cache invalidation, which also keeps
        // all specs reusable when a changed source affects none of them.
        if (validTestFiles.length === 0) {
          logger.warn(HmrMessages.noAffectedTestFiles());
          continue;
        }

        const viteConfig =
          this.viteConfigBuilder
            .createViteConfigForFiles(
              validTestFiles,
              this.viteCache,
            );

        const build = this.viteBuild ?? await getViteBuild();
        const startBuildTime = Date.now();

        try {
          const result = await build(viteConfig);
          this.viteCache = result;
        } catch (buildError: any) {
          // Check if it's due to missing entry files
          if (buildError.code === 'UNRESOLVED_ENTRY') {
            logger.println(HmrMessages.retryingWithFilteredEntries());
            // Retry with the remaining spec entries only.
            const finalTestFiles =
              validTestFiles.filter(
                fs.existsSync,
              );

            if (
              finalTestFiles.length === 0
            ) {
              logger.warn(
                HmrMessages
                  .allEntryPointsDeleted(),
              );
              continue;
            }

            const retryConfig =
              this.viteConfigBuilder
                .createViteConfigForFiles(
                  finalTestFiles,
                  this.viteCache,
                );
            const result = await build(retryConfig);
            this.viteCache = result;
          } else {
            throw buildError;
          }
        }

        // Only spec entries have stable output names. Source modules are
        // dependency chunks and must never be addressed as HMR entries.
        const strategy = this.determineUpdateStrategy(
          directChangedFiles,
          'change',
        );
        const affectedTests = Array.from(new Set(
          directChangedFiles
            .filter((changedFile) => this.isSourceFile(changedFile))
            .flatMap((changedFile) => this.getAffectedTests(changedFile)),
        ));

        // One batched message per rebuild pass. The browser re-imports each
        // artifact by URL, so the compiled content itself is never sent; the
        // per-file emit loop used to flood the WebSocket and the CLI with one
        // forwarded message per rebuilt spec.
        const updatedPaths = validTestFiles
          .map((file) =>
            this.fileDiscovery.getOutputName(file),
          )
          .filter((relative) =>
            fs.existsSync(
              path.join(
                this.config.outDir,
                relative,
              ),
            ),
          );

        if (updatedPaths.length > 0) {
          this.emit(
            'hmr:update',
            {
              type: strategy.type,
              paths: updatedPaths,
              timestamp:
                Date.now(),
              affectedTests:
                affectedTests.length > 0
                  ? affectedTests
                  : undefined,
              reason:
                strategy.reason,
            },
          );
        }

        const buildDuration = Date.now() - startBuildTime;

        const duration = Date.now() - startTime;
        const sourceChanges = directChangedFiles.filter(f => this.isSourceFile(f));
        const testChanges = directChangedFiles.filter(f => this.isTestFile(f));
        const updateType = sourceChanges.length > 0 ? 'source-change' :
          testChanges.length > 0 ? 'test-only' : 'full';

        this.emit('hmr:rebuild', {
          changedFiles: directChangedFiles,
          rebuiltFiles,
          duration,
          timestamp: Date.now(),
          updateType
        } as RebuildStats);

        // One panel per rebuild pass: summary, build timing, and completion
        // are rows of the same HMR frame instead of four stacked runtime panels.
        logger.preparationStep('HMR', [
          HmrMessages.rebuildSummary(
            directChangedFiles.length,
            rebuiltFiles.length,
            validSourceFiles.length,
            validTestFiles.length,
          ),
          HmrMessages.viteBuildCompleted(buildDuration),
          HmrMessages.rebuildComplete(updateType, rebuiltFiles.length, duration),
        ].join('\n'));
      }
    } catch (error) {
      // queueRebuild owns the boundary diagnostic and the hmr:error emit;
      // rethrow only so the same failure is not rendered twice.
      throw error;
    }
  }

  getDependencyInfo(filePath: string) {
    const normalized = norm(filePath);
    return {
      dependencies: Array.from(this.dependencyGraph.get(normalized) || []),
      dependents: Array.from(this.reverseDependencyGraph.get(normalized) || []),
      isTest: this.isTestFile(normalized),
      isSource: this.isSourceFile(normalized),
      isCritical: this.isCriticalSourceFile(normalized),
      affectedTests: this.isSourceFile(normalized) ? this.getAffectedTests(normalized) : []
    };
  }

  getStats() {
    const sourceFiles = this.allFiles.filter(f => this.isSourceFile(f));
    const testFiles = this.allFiles.filter(f => this.isTestFile(f));
    const criticalFiles = sourceFiles.filter(f => this.isCriticalSourceFile(f));

    return {
      totalFiles: this.allFiles.length,
      sourceFiles: sourceFiles.length,
      testFiles: testFiles.length,
      criticalSourceFiles: criticalFiles.length,
      trackedDependencies: this.dependencyGraph.size,
      rebuildMode: this.rebuildMode,
      sourceChangeStrategy: this.sourceChangeStrategy,
      fileFilter: this.fileFilter,
      pathAliases: this.pathAliases,
      criticalPatterns: this.criticalSourcePatterns
    };
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.cancelReady?.();
    this.stopPromise ??= this.closeWatcher();
    return this.stopPromise;
  }

  private async closeWatcher(): Promise<void> {
    const watcher = this.watcher;
    try {
      if (watcher) await watcher.close();
    } finally {
      this.watcher = null;
      await this.operationQueue;
      await this.rebuildPromise;
      this.dependencyGraph.clear();
      this.reverseDependencyGraph.clear();
      logger.flushPreparation();
    }
  }
}
