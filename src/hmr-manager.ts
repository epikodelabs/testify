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
  path: string;
  timestamp: number;
  content?: string;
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

  private primarySrcDir: string;
  private primaryTestDir: string;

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
    const srcDir = Array.isArray(config.srcDirs) && config.srcDirs.length > 0 ? config.srcDirs[0] : './src';
    const testDir = Array.isArray(config.testDirs) && config.testDirs.length > 0 ? config.testDirs[0] : './tests';
    this.primarySrcDir = this.normalizedAbsolutePath(srcDir);
    this.primaryTestDir = this.normalizedAbsolutePath(testDir);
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
      !this.isWithinDirectory(
        normalized,
        this.primaryTestDir,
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
      this.isWithinDirectory(
        normalized,
        this.primarySrcDir,
      ) &&
      !this.isTestFile(
        normalized,
      )
    );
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
   * Rebuilds the dependency graph entry for the given files
   */
  private async buildDependencyGraph(files: string[]): Promise<void> {
    // ✅ FIX: Filter out non-existent files before processing
    const existingFiles = files.filter(fs.existsSync);
    
    for (const file of existingFiles) {
      const normalizedFile = norm(file);
      
      const oldDeps = this.dependencyGraph.get(normalizedFile);

      if (oldDeps) {
        for (const oldDep of oldDeps) {
          this.reverseDependencyGraph.get(oldDep)?.delete(normalizedFile);
        }
      }

      const newDeps = await this.extractDependencies(file);
      if (newDeps.size === 0 && !fs.existsSync(normalizedFile)) {
        // File no longer exists: purge orphaned graph entries
        this.dependencyGraph.delete(normalizedFile);
      } else {
        this.dependencyGraph.set(normalizedFile, newDeps);
      }

      for (const newDep of newDeps) {
        if (!this.reverseDependencyGraph.has(newDep)) {
          this.reverseDependencyGraph.set(newDep, new Set());
        }
        this.reverseDependencyGraph.get(newDep)!.add(normalizedFile);
      }
    }

    // Prune empty entries from reverse dependency graph to prevent memory leaks
    for (const [key, set] of this.reverseDependencyGraph) {
      if (set.size === 0) {
        this.reverseDependencyGraph.delete(key);
      }
    }
  }

  private async extractDependencies(filePath: string): Promise<Set<string>> {
    // ✅ FIX: Skip if file doesn't exist
    if (!fs.existsSync(filePath)) {
      return new Set();
    }
    
    const deps = new Set<string>();
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      const importRegex = /(?:import|export).*?from\s+['"]([^'"]+)['"]/g;
      const requireRegex = /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

      let match;
      while ((match = importRegex.exec(content)) !== null) {
        const resolved = this.resolveImport(filePath, match[1]);
        if (resolved) deps.add(norm(resolved));
      }
      while ((match = requireRegex.exec(content)) !== null) {
        const resolved = this.resolveImport(filePath, match[1]);
        if (resolved) deps.add(norm(resolved));
      }
    } catch (error) {
      logger.error(HmrMessages.cannotExtractDependencies(filePath, (error as Error).message));
    }
    return deps;
  }

  private resolveImport(fromFile: string, importPath: string): string | null {
    if (!fs.existsSync(fromFile)) {
      return null;
    }
    
    if (!importPath.startsWith('.') && !importPath.startsWith('/')) {
      const aliasResolved = this.resolvePathAlias(importPath);
      return aliasResolved || null;
    }

    const dir = path.dirname(fromFile);
    let resolved = path.resolve(dir, importPath);
    const extensions = [...this.fileFilter.extensions!, ''];

    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) return resolved;

    for (const ext of extensions) {
      const withExt = resolved + ext;
      if (fs.existsSync(withExt) && fs.statSync(withExt).isFile()) return withExt;

      const indexFile = path.join(resolved, `index${ext}`);
      if (fs.existsSync(indexFile) && fs.statSync(indexFile).isFile()) return indexFile;
    }

    return null;
  }

  private resolvePathAlias(importPath: string): string | null {
    const extensions = [...this.fileFilter.extensions!, ''];
    for (const [alias, aliasPath] of Object.entries(this.pathAliases)) {
      if (importPath === alias || importPath.startsWith(alias.replace(/\/\*$/, '') + '/')) {
        const relativePart = importPath.slice(alias.replace(/\/\*$/, '').length);
        const resolvedBase = norm(path.join(aliasPath.replace(/\/\*$/, ''), relativePart));
        for (const ext of extensions) {
          const withExt = resolvedBase + ext;
          if (fs.existsSync(withExt) && fs.statSync(withExt).isFile()) return withExt;

          const indexFile = path.join(resolvedBase, `index${ext}`);
          if (fs.existsSync(indexFile) && fs.statSync(indexFile).isFile()) return indexFile;
        }
      }
    }
    return null;
  }

  private getFilesToRebuild(changedFile: string): Set<string> {
    const filesToRebuild = new Set<string>();

    if (this.rebuildMode === 'all') {
      // ✅ FIX: Only include existing files in "all" mode
      this.allFiles.filter(fs.existsSync).forEach(f => filesToRebuild.add(f));
      return filesToRebuild;
    }

    const queue = [this.toCanonicalEventPath(changedFile)];
    const visited = new Set<string>();

    while (queue.length) {
      const current = queue.shift()!;
      if (visited.has(current)) continue;

      visited.add(current);
      
      // ✅ FIX: Only add to rebuild set if file exists
      if (fs.existsSync(current)) {
        filesToRebuild.add(current);
      }

      const dependents = this.reverseDependencyGraph.get(current);
      if (dependents) {
        dependents.forEach(d => {
          // ✅ FIX: Only queue dependents that exist
          if (fs.existsSync(d)) {
            queue.push(d);
          }
        });
      }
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
    const watchTargets = watchDirs.length > 0 ? watchDirs : [this.primarySrcDir, this.primaryTestDir];
    await this.initializeTrackedFiles(watchTargets);
    // Populate reverse dependencies before the first edit. Without this,
    // the first library-source change has no known dependent spec and is
    // incorrectly treated as a rebuild with nothing to execute.
    await this.buildDependencyGraph(this.allFiles);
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
        const output = norm(this.isTestFile(filePath) ? path.relative(this.primaryTestDir, filePath) : path.relative(this.primarySrcDir, filePath)); 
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
      
      const affectedFiles = new Set<string>();
      const dependents = this.reverseDependencyGraph.get(filePath);
      dependents?.forEach(d => {
        if (fs.existsSync(d)) {
          affectedFiles.add(d);
        }
      });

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
      let output = norm(this.isTestFile(filePath) ? path.relative(this.primaryTestDir, filePath) : path.relative(this.primarySrcDir, filePath)); 
      logger.println(HmrMessages.fileRemoved(capitalize(fileType), output));

      // Determine update strategy
      const strategy = this.determineUpdateStrategy([filePath], 'unlink');

      output = norm(path.join(this.config.outDir, this.fileDiscovery.getOutputName(filePath)));

      if (fs.existsSync(output)) fs.rmSync(output);
      // getOutputName() yields '.mjs' names, so the old /\.js$/ rewrite never
      // matched and the real '<name>.mjs.map' file was left behind forever.
      const map = output + '.map';
      if (fs.existsSync(map)) fs.rmSync(map);
    
      const removedTest =
        this.isTestFile(filePath);

      this.emit('hmr:update', {
        type:
          removedTest
            ? 'test-remove'
            : strategy.type,
        path:
          this.fileDiscovery
            .getOutputName(filePath),
        timestamp:
          Date.now(),
        affectedTests:
          this.isSourceFile(filePath)
            ? Array.from(
                affectedFiles,
              ).filter(
                (file) =>
                  this.isTestFile(file),
              )
            : undefined,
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
      // primaryTestDir is canonicalized (lowercased on win32) by
      // normalizedAbsolutePath, so classify through the same helper instead
      // of comparing raw casing.
      const dirType = this.isWithinDirectory(this.normalizedAbsolutePath(dirPath), this.primaryTestDir) ? 'test' : 'source';
      const output = norm(dirType === 'test' ? path.relative(this.primaryTestDir, dirPath) : path.relative(this.primarySrcDir, dirPath));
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

      // primaryTestDir is canonicalized (lowercased on win32) by
      // normalizedAbsolutePath, so classify through the same helper instead
      // of comparing raw casing.
      const normalizedDirPath = this.normalizedAbsolutePath(dirPath);
      const dirType = this.isWithinDirectory(normalizedDirPath, this.primaryTestDir) ? 'test' : 'source';
      const output = norm(dirType === 'test' ? path.relative(this.primaryTestDir, dirPath) : path.relative(this.primarySrcDir, dirPath));
      logger.println(HmrMessages.directoryRemoved(capitalize(dirType), output));

      // Tracked paths are forward-slash normalized; path.sep on Windows is
      // '\', so compare via normalized isWithinDirectory instead.
      const removedFiles = this.allFiles.filter(f =>
        this.isWithinDirectory(this.normalizedAbsolutePath(f), normalizedDirPath),
      );
      const removedSet = new Set(removedFiles);
      const affectedFiles = new Set<string>();

      // ✅ Remove all files in directory from rebuild queues to prevent build errors
      for (const file of removedFiles) {
        this.rebuildQueue.delete(file);
        this.directChanges.delete(file);
        const artifact = this.fileDiscovery.getOutputName(file);
        const compiledPath = path.join(this.config.outDir, artifact);
        fs.rmSync(compiledPath, { force: true });
        fs.rmSync(compiledPath + '.map', { force: true });
        if (this.isTestFile(file)) {
          this.emit('hmr:update', {
            type: 'test-remove',
            path: artifact,
            timestamp: Date.now(),
          });
        }
        
        const dependents = this.reverseDependencyGraph.get(file);
        dependents?.forEach(d => {
          if (fs.existsSync(d)) {
            affectedFiles.add(d);
          }
        });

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

      // Determine strategy based on what was removed
      const strategy = this.determineUpdateStrategy(removedFiles, 'unlinkDir');
      this.viteConfigBuilder.removeMultipleFromInputMap(removedFiles);
    
      if (strategy.type === 'full-reload' && removedFiles.length > 0) {
        this.emit('hmr:update', {
          type: strategy.type,
          path: this.fileDiscovery.getOutputName(removedFiles[0]),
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

        let validTestFiles =
          rebuiltFiles.filter(
            (file) =>
              this.isTestFile(file) &&
              fs.existsSync(file),
          );

        // A missing or incomplete graph must never make a library edit a
        // no-op. Rebuild all known specs as a safe fallback; future edits use
        // the precise reverse-dependency set populated above.
        if (
          validTestFiles.length === 0 &&
          directChangedFiles.some((file) => this.isSourceFile(file))
        ) {
          validTestFiles = this.allFiles.filter(
            (file) => this.isTestFile(file) && fs.existsSync(file),
          );
          const rebuilt = new Set(rebuiltFiles);
          for (const file of validTestFiles) rebuilt.add(file);
          rebuiltFiles = Array.from(rebuilt);
        }

        logger.preparationStep(
          'HMR',
          HmrMessages.rebuildSummary(
            directChangedFiles.length,
            rebuiltFiles.length,
            validSourceFiles.length,
            validTestFiles.length,
          ),
        );

        // A source change with no dependent spec does not require a browser
        // build. The source will be pulled transitively the next time a spec
        // that imports it is rebuilt.
        if (validTestFiles.length === 0) {
          logger.warn(HmrMessages.noValidSourceOrTestFiles());
          continue;
        }

        await this.buildDependencyGraph(
          rebuiltFiles,
        );

        const viteConfig =
          this.viteConfigBuilder
            .createViteConfigForFiles(
              validTestFiles,
              this.viteCache,
            );

        const build = await getViteBuild();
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

        for (
          const file of
          validTestFiles
        ) {
          const relative =
            this.fileDiscovery
              .getOutputName(file);

          const outputPath =
            path.join(
              this.config.outDir,
              relative,
            );

          if (
            fs.existsSync(
              outputPath,
            )
          ) {
            const content =
              fs.readFileSync(
                outputPath,
                'utf-8',
              );

            this.emit(
              'hmr:update',
              {
                type: strategy.type,
                path: relative,
                timestamp:
                  Date.now(),
                content,
                affectedTests:
                  affectedTests.length > 0
                    ? affectedTests
                    : undefined,
                reason:
                  strategy.reason,
              },
            );
          }
        }

        logger.println(HmrMessages.viteBuildCompleted(Date.now() - startBuildTime));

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

        logger.println(HmrMessages.rebuildComplete(updateType, rebuiltFiles.length, duration));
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
