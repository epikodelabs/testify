import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { builtinModules, createRequire } from 'node:module';
import { globSync } from 'glob';
import picomatch from 'picomatch';
import { InlineConfig, type Plugin } from 'vite';
import type { WarningHandlerWithDefault } from 'rollup';
import { ViteJasmineConfig } from './vite-jasmine-config';
import { norm, splitTestFileName } from './utils';
import JSONCleaner from './json-cleaner';
import { logger } from './logger';
import { ViteConfigMessages } from './log-messages';
import { EXIT_CODES, ExitCodeError } from './exit-codes';

const nodeRequire = createRequire(import.meta.url);

interface ResolvedTsconfigAliases {
  aliases: Record<string, string>;
  baseUrl: string;
}

interface ResolvedTsconfigData extends ResolvedTsconfigAliases {
  compilerOptions: Record<string, any>;
}

interface PackageManifest {
  name?: string;
  main?: string;
  module?: string;
  browser?: string;
  exports?: unknown;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

export class ViteConfigBuilder {
  private inputMap: Record<string, string> = {};

  private knownOutputNames = new Map<string, string>();

  private pathAliases:
    Record<string, string> | null = null;

  private static readonly DEFAULT_EXCLUDED_DIRS = new Set([
    'node_modules',
    'dist',
    'build',
    '.git',
    '.vite',
    '.cache',
    '.turbo'
  ]);

  constructor(private readonly config: ViteJasmineConfig) {}

  /* -------------------------------------------------- */
  /* Helpers                                            */
  /* -------------------------------------------------- */

  private isNodeExternal(
    id: string,
  ): boolean {
    // Testify-owned/project modules still go through the build.
    if (
      id.startsWith('.') ||
      id.startsWith('/') ||
      path.isAbsolute(id)
    ) {
      return false;
    }

    // Node built-ins must stay native imports.
    if (
      id.startsWith('node:') ||
      builtinModules.includes(id)
    ) {
      return true;
    }

    // TypeScript path aliases are project source, not installed packages.
    // Keep them inside Vite's module graph so resolve.alias can replace the
    // bare specifier before the generated Node runner reaches it.
    if (this.isPathAlias(id)) {
      return false;
    }

    // Generated transform helpers belong to Testify, not the consumer.
    // Resolve and bundle these even when the consumer has no runtime package.
    if (id.startsWith('@oxc-project/runtime/')) {
      return false;
    }

    // Any remaining bare specifier is a package import.
    // In Node mode, Node owns package resolution. Bundling these is what
    // allowed Vite to substitute browser stubs such as __vite-browser-external.
    return true;
  }

  private runtimeHelpersPlugin(): Plugin {
    return {
      name: 'testify-runtime-helpers',
      enforce: 'pre',
      resolveId(id) {
        if (id.startsWith('@oxc-project/runtime/')) {
          // Resolve from Testify's own dependency tree, including nested
          // installs. The consumer's cwd need not contain this package.
          return nodeRequire.resolve(id);
        }
        return null;
      },
    };
  }

  /**
   * Serves source text already read for build-cache hashing (and dependency
   * inspection) instead of making Vite read the same entry files from disk
   * again. Query/hash imports keep their own asset semantics.
   */
  private preloadedSourcesPlugin(
    sources: ReadonlyMap<string, string>,
  ): Plugin {
    return {
      name: 'testify-preloaded-sources',
      enforce: 'pre',
      load(id) {
        if (id.includes('?') || id.includes('#')) return null;
        if (!path.isAbsolute(id)) return null;
        return sources.get(norm(path.resolve(id))) ?? null;
      },
    };
  }

  /**
   * First-party modules are emitted as separate stable entry files. Leaving
   * local imports external keeps each output addressable through its
   * deterministic output name, so an unchanged file can be reused from the
   * build cache without recompiling its dependents or its dependencies.
   */
  private localOutputExternalPlugin(): Plugin {
    const knownOutputNames = this.knownOutputNames;
    return {
      name: 'testify-local-output-external',
      enforce: 'pre',
      async resolveId(source, importer) {
        if (!importer || source.startsWith('\0')) return null;
        const resolved = await this.resolve(source, importer, { skipSelf: true });
        if (!resolved || resolved.external) return null;
        // Query/hash imports (`?raw`, `?url`, `?inline`, ...) carry asset
        // semantics that Vite must transform itself. Externalizing them to
        // the compiled module would drop the query and break default imports.
        if (resolved.id.includes('?') || resolved.id.includes('#')) return null;
        if (!path.isAbsolute(resolved.id)) return null;
        const outputName = knownOutputNames.get(norm(path.resolve(resolved.id)));
        if (!outputName) return null;
        return { id: `./${outputName}`, external: true };
      },
    };
  }

  private setKnownOutputNames(files: string[]): void {
    this.knownOutputNames = new Map(
      files.map((file) => [
        norm(path.resolve(file)),
        `${this.buildOutputName(file)}.mjs`,
      ]),
    );
  }

  private isPathAlias(id: string): boolean {
    return Object.keys(this.createPathAliases()).some(
      (alias) => id === alias || id.startsWith(`${alias}/`),
    );
  }

  private normalizeDirs(
    value: string | string[] | undefined,
    fallback: string
  ): string[] {
    if (!value) return [fallback];
    return Array.isArray(value) ? value : [value];
  }

  private srcDirs(): string[] {
    return this.normalizeDirs(this.config.srcDirs, './src');
  }

  private testDirs(): string[] {
    return this.normalizeDirs(this.config.testDirs, './tests');
  }

  private shouldSkipDirectory(dirPath: string): boolean {
    const name = path.basename(dirPath);

    if (ViteConfigBuilder.DEFAULT_EXCLUDED_DIRS.has(name)) {
      return true;
    }

    if (this.config.exclude?.some(p => picomatch.isMatch(dirPath, p, { dot: true }))) {
      return true;
    }

    return false;
  }

  private isValidSourceFile(file: string, isTest: boolean): boolean {
    const ext = path.extname(file).toLowerCase();
    if (!['.ts', '.js', '.mjs'].includes(ext)) return false;
    if (file.endsWith('.d.ts')) return false;

    const isTestFile = /\.(?:spec|test)\./i.test(file);
    return isTest ? isTestFile : !isTestFile;
  }

  /* -------------------------------------------------- */
  /* Synchronous discovery                              */
  /* -------------------------------------------------- */

  private discoverFilesSync(): string[] {
    const all: string[] = [];

    for (const dir of this.srcDirs()) {
      if (fs.existsSync(dir)) all.push(...this.walk(dir, false));
    }

    for (const dir of this.testDirs()) {
      if (fs.existsSync(dir)) all.push(...this.walk(dir, true));
    }

    return [...new Set(all)];
  }

  private walk(dir: string, isTest: boolean): string[] {
    const out: string[] = [];

    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);

      if (e.isDirectory()) {
        if (this.shouldSkipDirectory(full)) continue;
        out.push(...this.walk(full, isTest));
        continue;
      }

      if (e.isFile() && this.isValidSourceFile(full, isTest)) {
        out.push(full);
      }
    }

    return out;
  }

  /* -------------------------------------------------- */
  /* Input map (flattened, deterministic)               */
  /* -------------------------------------------------- */

  private buildInputMap(
    files: string[],
    preloadedSources?: ReadonlyMap<string, string>,
  ): Record<string, string> {
    const map: Record<string, string> = {};

    for (const file of files) {
      if (this.isTypeOnlyModule(file, preloadedSources)) {
        continue;
      }
      const outputName =
        this.buildOutputName(
          file,
        );
      map[outputName] = norm(file);
    }

    return map;
  }

  private matchOutputDirectory(normalizedPath: string, directories: string[]): string | null {
    const comparable = (value: string) =>
      process.platform === 'win32' ? value.toLowerCase() : value;
    const target = comparable(normalizedPath);
    for (const candidate of directories) {
      const normalizedCandidate = comparable(candidate);
      if (target === normalizedCandidate || target.startsWith(`${normalizedCandidate}/`)) {
        return candidate;
      }
    }
    return null;
  }

  private sanitizeOutputSegment(segment: string): string {
    if (segment === '..') return 'up';
    if (segment === '.') return 'dot';
    return segment;
  }

  private buildOutputName(filePath: string): string {
    const srcDirs = this.srcDirs().map((dir) => norm(path.resolve(dir)));
    const testDirs = this.testDirs().map((dir) => norm(path.resolve(dir)));
    const normalizedPath = norm(path.resolve(filePath));
    const baseSrc =
      this.matchOutputDirectory(normalizedPath, srcDirs) ??
      srcDirs[0] ??
      norm(path.resolve('./src'));
    const base = this.matchOutputDirectory(normalizedPath, testDirs) ?? baseSrc;

    const relativeNormalized = norm(path.relative(base, normalizedPath));
    const relativeWithoutExt = relativeNormalized.replace(/\.(ts|js|mjs)$/, '');
    const { isTestFile: isSpecFile, stemPath } = splitTestFileName(relativeWithoutExt);
    const segments = stemPath
      .split('/')
      .filter(Boolean)
      .map((segment) => this.sanitizeOutputSegment(segment));
    const fileName =
      segments.pop() ?? this.sanitizeOutputSegment(path.basename(stemPath) || 'index');
    const sanitizedBaseName =
      segments.length > 0 ? `${segments.join('_')}__${fileName}` : fileName;
    const hash = createHash('sha1').update(normalizedPath).digest('hex').slice(0, 8);
    return `${sanitizedBaseName}__${hash}${isSpecFile ? '.spec' : ''}`;
  }

  private stripCommentsAndStrings(input: string): string {
    let out = input.replace(/\/\*[\s\S]*?\*\//g, '');
    out = out
      .split('\n')
      .map((line) => {
        const commentStart = line.indexOf('//');
        return commentStart === -1 ? line : line.slice(0, commentStart);
      })
      .join('\n');
    return out.replace(/(['"`])(?:\\.|(?!\1)[^\\])*\1/g, '');
  }

  private hasRuntimeExportList(code: string): boolean {
    for (const match of code.matchAll(/export\s*(?:type\s*)?\{([^}]*)\}/g)) {
      const hasRuntimeSpec = match[1]
        .split(',')
        .map((spec) => spec.trim())
        .some((spec) => spec.length > 0 && !spec.startsWith('type '));
      if (hasRuntimeSpec) return true;
    }
    return false;
  }

  private isTypeOnlyModule(
    filePath: string,
    preloadedSources?: ReadonlyMap<string, string>,
  ): boolean {
    const ext = path.extname(filePath).toLowerCase();
    if (!['.ts', '.mts', '.cts'].includes(ext)) return false;
    if (filePath.endsWith('.d.ts')) return true;

    const normalizedPath = norm(path.resolve(filePath));
    let content = preloadedSources?.get(normalizedPath);
    if (content === undefined) {
      if (!fs.existsSync(filePath)) return false;
      try {
        content = fs.readFileSync(filePath, 'utf8');
      } catch (error) {
        logger.warn(`Unable to inspect TypeScript source ${filePath}: ${error instanceof Error ? error.message : String(error)}`);
        return false;
      }
    }

    const code = this.stripCommentsAndStrings(content);
    const hasRuntimeCode =
      /\bexport\s+\*\s+from\b/.test(code) ||
      /\bexport\s+default\b/.test(code) ||
      /\bexport\s+(const|let|var|function|class|enum)\b/.test(code) ||
      /\bimport\s+(?!type\b)/.test(code) ||
      /\b(const|let|var|function|class|enum)\b/.test(code) ||
      this.hasRuntimeExportList(code);
    return !hasRuntimeCode;
  }

  /* -------------------------------------------------- */
  /* Vendor chunk logic                                 */
  /* -------------------------------------------------- */

  private vendorChunk(id: string): string | undefined {
    return id.includes('node_modules') ? 'vendor' : undefined;
  }

  /* -------------------------------------------------- */
  /* Base config factory                                */
  /* -------------------------------------------------- */

    private baseConfig(
      input: Record<string, string>,
      incremental: boolean,
    ): InlineConfig {
      const onwarn: WarningHandlerWithDefault = (warning, warn) => {
        if (warning.code === 'EMPTY_BUNDLE') return;
        if (warning.code === 'CIRCULAR_DEPENDENCY') return;
        warn(warning);
      };

      const tsconfigData = this.loadResolvedTsconfigData();
      const isNodeTarget = this.config.browser === 'node';

      return {
        root: process.cwd(),
        configFile: incremental ? false : undefined,

        build: {
          outDir: this.config.outDir,
          emptyOutDir: false,
          sourcemap: this.config.viteBuildOptions?.sourcemap ?? true,
          target: this.config.viteBuildOptions?.target ?? 'es2022',
          minify: this.config.viteBuildOptions?.minify ?? false,
          // Node mode must use Node/SSR resolution semantics so Vite never
          // substitutes browser stubs for built-ins such as `events`.
          ssr:
            isNodeTarget
              ? true
              : undefined,

          modulePreload: !isNodeTarget,

          rolldownOptions: {
            input,
            external:
              isNodeTarget
                ? (id) =>
                    this.isNodeExternal(
                      id,
                    )
                : undefined,
            preserveEntrySignatures: incremental
              ? 'allow-extension'
              : 'strict',

            onwarn,

            output: {
              format: 'es',
              entryFileNames: '[name].mjs',
              // A literal 'vendor.mjs' template would rename EVERY shared
              // chunk — including first-party modules rolldown splits out
              // between spec entries — to vendor.mjs, which the Istanbul
              // instrumenter then skips by name: executed code silently
              // missing from coverage. '[name].mjs' keeps manualChunks'
              // 'vendor' name for dependency chunks (still skipped by the
              // instrumenter) while first-party chunks keep their own names.
              chunkFileNames: '[name].mjs',
              manualChunks:
                isNodeTarget
                  ? undefined
                  : id =>
                      this.vendorChunk(
                        id,
                      )
            }
          }
        },

        resolve: {
          alias: {
            ...this.createPathAliases(),
            ...(!isNodeTarget
              ? { ink: path.resolve(process.cwd(), 'src/browser-ink-shim.ts') }
              : {}),
          },
        },
        esbuild: {
          target: this.config.viteBuildOptions?.target ?? 'es2022',
          keepNames: false,
          tsconfigRaw: tsconfigData ? { compilerOptions: tsconfigData.compilerOptions } : undefined,
        },
        define: {
          'process.env.NODE_ENV': '"test"',
          'process.env.DEV': 'false',
          'import.meta.env.DEV': 'false',
          // Some CommonJS dependencies refer to Node's `global` directly.
          // Browser test chunks need the standards-based global object.
          global: 'globalThis',
        },
        // Testify owns the terminal surface. Vite diagnostics must never write
        // directly into the live preparation/results UI. Build failures still
        // propagate as exceptions and are rendered through Testify's logger.
        logLevel: 'silent',
        clearScreen: false,
      };
    }

  /* -------------------------------------------------- */
  /* FULL BUILD                                         */
  /* -------------------------------------------------- */

  createViteConfig(
    entryFiles?: string[],
    preloadedSources?: ReadonlyMap<string, string>,
  ): InlineConfig {
    const files = entryFiles && entryFiles.length > 0 ? entryFiles : this.discoverFilesSync();
    this.inputMap = this.buildInputMap(files, preloadedSources);
    this.setKnownOutputNames(files);

    return this.finalizeConfig(
      this.normalizeGeneratedOutput(
        this.normalizeAliasConfig(
          this.mergeUserConfig(
            this.baseConfig(
              this.inputMap,
              false,
            ),
          ),
        ),
      ),
      preloadedSources,
    );
  }

  /**
   * Build only the given entries while keeping every project file addressable
   * for local import externalization. Used when the build cache reuses
   * unchanged output files.
   */
  createViteConfigForEntries(
    entryFiles: string[],
    knownFiles: string[] = entryFiles,
    preloadedSources?: ReadonlyMap<string, string>,
  ): InlineConfig {
    this.setKnownOutputNames(knownFiles);
    this.inputMap = this.buildInputMap(entryFiles, preloadedSources);

    return this.finalizeConfig(
      this.normalizeGeneratedOutput(
        this.normalizeAliasConfig(
          this.mergeUserConfig(
            this.baseConfig(
              this.inputMap,
              false,
            ),
          ),
        ),
      ),
      preloadedSources,
    );
  }

  /* -------------------------------------------------- */
  /* INCREMENTAL BUILD                                  */
  /* -------------------------------------------------- */

  createViteConfigForFiles(
    sourceFiles: string[],
    testFilesOrCache?: any,
  ): InlineConfig {
    const testFiles = Array.isArray(testFilesOrCache) ? testFilesOrCache : [];
    const changedFiles = [...sourceFiles, ...testFiles];
    const updates = this.buildInputMap(changedFiles);
    this.inputMap = { ...this.inputMap, ...updates };
    this.setKnownOutputNames(Object.values(this.inputMap));

    for (const [k, v] of Object.entries(this.inputMap)) {
      if (!fs.existsSync(v)) delete this.inputMap[k];
    }

    return this.finalizeConfig(
      this.normalizeGeneratedOutput(
        this.normalizeAliasConfig(
          this.mergeUserConfig(
            this.baseConfig(
              this.inputMap,
              true,
            ),
          ),
        ),
      ),
    );
  }

  removeFromInputMap(filePath: string): void {
    const normalized = norm(filePath);
    for (const [key, value] of Object.entries(this.inputMap)) {
      if (value === normalized || !fs.existsSync(value)) {
        delete this.inputMap[key];
      }
    }
  }

  removeMultipleFromInputMap(filePaths: string[]): void {
    const normalizedSet = new Set(filePaths.map(norm));
    for (const [key, value] of Object.entries(this.inputMap)) {
      if (normalizedSet.has(value) || !fs.existsSync(value)) {
        delete this.inputMap[key];
      }
    }
  }

  /* -------------------------------------------------- */
  /* Final config invariants                            */
  /* -------------------------------------------------- */

  private matchesExternalOption(option: unknown, id: string, importer?: string): boolean {
    if (Array.isArray(option)) {
      return option.some((entry) => this.matchesExternalOption(entry, id, importer));
    }
    if (typeof option === 'string') return option === id;
    if (option instanceof RegExp) return option.test(id);
    if (typeof option === 'function') {
      return Boolean((option as (id: string, importer?: string) => unknown)(id, importer));
    }
    return false;
  }

  private finalizeConfig(
    config: InlineConfig,
    preloadedSources?: ReadonlyMap<string, string>,
  ): InlineConfig {
    const rolldownOptions = config.build?.rolldownOptions;
    const userExternal = (rolldownOptions as any)?.external;
    const external =
      rolldownOptions && this.config.browser === 'node'
        ? (id: string, importer?: string) =>
            this.isNodeExternal(id) ||
            this.matchesExternalOption(userExternal, id, importer)
        : userExternal;
    const normalizedConfig: InlineConfig = {
      ...config,
      ...(rolldownOptions
        ? {
            build: {
              ...config.build,
              rolldownOptions: {
                ...rolldownOptions,
                ...(external !== undefined ? { external } : {}),
              },
            },
          }
        : {}),
    };
    return {
      ...normalizedConfig,
      // The browser test page and Jasmine assets are generated/served by
      // Testify itself. Copying the consumer's public/ directory into the
      // test bundle would add unrelated static assets to every build.
      publicDir: false,
      // Keep helper resolution when consumers provide their own plugins.
      plugins: [
        this.localOutputExternalPlugin(),
        this.runtimeHelpersPlugin(),
        ...(normalizedConfig.plugins ?? []),
        ...(preloadedSources && preloadedSources.size > 0
          ? [this.preloadedSourcesPlugin(preloadedSources)]
          : []),
      ],
      // Testify renders build warnings/errors through its own logger and live
      // preparation surface. Vite must not print or clear the terminal itself,
      // even when a consumer viteConfig requests a different log level.
      logLevel: 'silent',
      clearScreen: false,
    };
  }

  /* -------------------------------------------------- */
  /* Safe user config merge                             */
  /* -------------------------------------------------- */

  private mergeUserConfig(base: InlineConfig): InlineConfig {
    const user = this.config.viteConfig;
    if (!user) return base;

    // Deep-merge nested objects so user settings augment rather than replace defaults
    const merge = (a: any, b: any): any => {
      // Only `undefined` means "not provided". Explicit falsy overrides
      // (false, 0, '', null) are deliberate user choices — `if (!b)` silently
      // replaced e.g. `sourcemap: false` with the default `true`.
      if (b === undefined) return a;
      if (b === null || typeof b !== 'object' || Array.isArray(b)) return b;
      const result = { ...a };
      for (const key of Object.keys(b)) {
        result[key] = merge(a?.[key], b[key]);
      }
      return result;
    };

    return merge(base, user);
  }

  private normalizeGeneratedOutput(
    config: InlineConfig,
  ): InlineConfig {
    const rolldownOptions =
      config.build
        ?.rolldownOptions;

    if (!rolldownOptions) {
      return config;
    }

    const normalizeOutput = (
      entry: NonNullable<
        typeof rolldownOptions.output
      > extends readonly (infer T)[]
        ? T
        : NonNullable<
            typeof rolldownOptions.output
          >,
    ) => ({
      ...(entry as any),
      entryFileNames:
        '[name].mjs',
    });

    const output =
      Array.isArray(
        rolldownOptions.output,
      )
        ? rolldownOptions.output.map(
            (entry) =>
              normalizeOutput(
                entry as any,
              ),
          )
        : normalizeOutput(
            (
              rolldownOptions.output ??
              {}
            ) as any,
          );

    return {
      ...config,
      build: {
        ...config.build,
        rolldownOptions: {
          ...rolldownOptions,
          output,
        },
      },
    };
  }

  private normalizeAliasConfig(config: InlineConfig): InlineConfig {
    if (!config.resolve?.alias) {
      return config;
    }

    return {
      ...config,
      resolve: {
        ...config.resolve,
        alias: this.normalizeAliasEntries(config.resolve.alias),
      },
    };
  }

  private normalizeAliasEntries(alias: NonNullable<InlineConfig['resolve']>['alias']) {
    if (Array.isArray(alias)) {
      return alias.map((entry) => ({
        ...entry,
        replacement: this.normalizeAliasReplacement(entry.replacement),
      }));
    }

    const normalized: Record<string, string> = {};
    for (const [find, replacement] of Object.entries(alias!)) {
      normalized[find] = this.normalizeAliasReplacement(replacement);
    }

    return normalized;
  }

  private normalizeAliasReplacement(replacement: string): string {
    if (!replacement) {
      return replacement;
    }

    if (path.isAbsolute(replacement)) {
      return norm(replacement);
    }

    if (replacement.startsWith('./') || replacement.startsWith('../')) {
      return norm(path.resolve(process.cwd(), replacement));
    }

    return replacement;
  }

  /* -------------------------------------------------- */
  /* tsconfig aliases                                   */
  /* -------------------------------------------------- */

  private loadResolvedTsconfigData(): ResolvedTsconfigData | null {
    try {
      const tsconfigPath = path.resolve(this.config.tsconfig ?? 'tsconfig.json');
      if (!fs.existsSync(tsconfigPath)) {
        if (this.config.tsconfig) throw new Error(`Configured tsconfig does not exist: ${tsconfigPath}`);
        return null;
      }

      return this.resolveTsconfigData(tsconfigPath);
    } catch (err) {
      throw new ExitCodeError(EXIT_CODES.CONFIG_ERROR, ViteConfigMessages.tsconfigParseFailed(err), { cause: err });
    }
  }

  createPathAliases(): Record<string, string> {
    if (this.pathAliases) {
      return this.pathAliases;
    }

    const tsconfigAliases = this.loadResolvedTsconfigData()?.aliases;
    const projectAliases = this.createProjectBuildAliases();
    this.pathAliases = tsconfigAliases
      ? { ...tsconfigAliases, ...projectAliases }
      : projectAliases;
    return this.pathAliases;
  }

  private createProjectBuildAliases(): Record<string, string> {
    if (!this.config.project) {
      return {};
    }

    const projectPackageJsonPath = path.join(
      path.resolve(this.config.project),
      'package.json'
    );

    if (!fs.existsSync(projectPackageJsonPath)) {
      return {};
    }

    const cleaner = new JSONCleaner();
    let projectPackage: PackageManifest;

    try {
      projectPackage = cleaner.parse<PackageManifest>(
        fs.readFileSync(projectPackageJsonPath, 'utf8')
      );
    } catch (error) {
      logger.warn(`Unable to read project package ${projectPackageJsonPath}: ${error instanceof Error ? error.message : String(error)}`);
      return {};
    }

    if (!projectPackage.name) {
      return {};
    }

    const builtPackageRoot = this.findBuiltPackageRoot(projectPackage.name);
    if (!builtPackageRoot) {
      return {};
    }

    try {
      const builtPackageJsonPath = path.join(builtPackageRoot, 'package.json');
      const builtPackage = cleaner.parse<PackageManifest>(
        fs.readFileSync(builtPackageJsonPath, 'utf8')
      );

      return this.resolveBuiltPackageAliases(
        projectPackage.name,
        builtPackageRoot,
        builtPackage
      );
    } catch (error) {
      logger.warn(`Unable to read built package ${builtPackageRoot}: ${error instanceof Error ? error.message : String(error)}`);
      return {};
    }
  }

  private findBuiltPackageRoot(packageName: string): string | null {
    const candidates = globSync('dist/**/package.json', {
      absolute: true,
      nodir: true,
      ignore: ['**/node_modules/**'],
    }).sort((a, b) => a.length - b.length || a.localeCompare(b));

    const cleaner = new JSONCleaner();

    for (const candidate of candidates) {
      try {
        const manifest = cleaner.parse<PackageManifest>(
          fs.readFileSync(candidate, 'utf8')
        );
        if (manifest.name === packageName) {
          return norm(path.dirname(candidate));
        }
      } catch (error) {
        logger.warn(`Skipping unreadable package ${candidate}: ${error instanceof Error ? error.message : String(error)}`);
        continue;
      }
    }

    return null;
  }

  private resolvePackageExportMapAliases(
    exportMap: Record<string, unknown>,
    packageName: string,
    builtPackageRoot: string
  ): Record<string, string> {
    const aliases: Record<string, string> = {};
    const rootEntry = this.resolvePackageExportTarget(
      exportMap['.'] ?? exportMap,
      builtPackageRoot
    );
    if (rootEntry) {
      aliases[packageName] = rootEntry;
    }

    for (const [key, value] of Object.entries(exportMap)) {
      if (key === '.' || !key.startsWith('./')) {
        continue;
      }
      const resolvedTarget = this.resolvePackageExportTarget(value, builtPackageRoot);
      if (resolvedTarget) {
        aliases[`${packageName}/${key.slice(2)}`] = resolvedTarget;
      }
    }
    return aliases;
  }

  private resolveBuiltPackageAliases(
    packageName: string,
    builtPackageRoot: string,
    manifest: PackageManifest
  ): Record<string, string> {
    const exportsField = manifest.exports;
    const isExportMap =
      !!exportsField &&
      typeof exportsField === 'object' &&
      !Array.isArray(exportsField);
    let aliases: Record<string, string>;
    if (isExportMap) {
      aliases = this.resolvePackageExportMapAliases(
        exportsField as Record<string, unknown>,
        packageName,
        builtPackageRoot
      );
    } else {
      const rootEntry = this.resolvePackageExportTarget(exportsField, builtPackageRoot);
      aliases = rootEntry ? { [packageName]: rootEntry } : {};
    }

    if (!aliases[packageName]) {
      const fallbackEntry = this.resolvePackageMainEntry(
        packageName,
        builtPackageRoot,
        manifest
      );
      if (fallbackEntry) {
        aliases[packageName] = fallbackEntry;
      }
    }

    return aliases;
  }

  private resolveFirstExportTarget(
    targets: unknown[],
    builtPackageRoot: string
  ): string | null {
    for (const candidate of targets) {
      const resolved = this.resolvePackageExportTarget(candidate, builtPackageRoot);
      if (resolved) {
        return resolved;
      }
    }
    return null;
  }

  private resolveRecordExportTarget(
    record: Record<string, unknown>,
    builtPackageRoot: string
  ): string | null {
    const preferredKeys = [
      'browser',
      'import',
      'module',
      'default',
      'development',
      'production',
      'node',
      'require',
    ];
    for (const key of preferredKeys) {
      if (!(key in record)) {
        continue;
      }
      const resolved = this.resolvePackageExportTarget(record[key], builtPackageRoot);
      if (resolved) {
        return resolved;
      }
    }
    return this.resolveFirstExportTarget(Object.values(record), builtPackageRoot);
  }

  private resolvePackageExportTarget(
    target: unknown,
    builtPackageRoot: string
  ): string | null {
    if (!target) {
      return null;
    }
    if (typeof target === 'string') {
      return this.resolveBuiltFileTarget(target, builtPackageRoot);
    }
    if (Array.isArray(target)) {
      return this.resolveFirstExportTarget(target, builtPackageRoot);
    }
    if (typeof target !== 'object') {
      return null;
    }
    return this.resolveRecordExportTarget(
      target as Record<string, unknown>,
      builtPackageRoot
    );
  }

  private resolveBuiltFileTarget(
    relativeTarget: string,
    builtPackageRoot: string
  ): string | null {
    if (!relativeTarget.startsWith('.')) {
      return null;
    }

    const resolvedPath = path.resolve(builtPackageRoot, relativeTarget);
    const stats = fs.statSync(resolvedPath, { throwIfNoEntry: false });
    if (!stats?.isFile()) {
      return null;
    }

    return norm(resolvedPath);
  }

  private resolvePackageMainEntry(
    packageName: string,
    builtPackageRoot: string,
    manifest: PackageManifest
  ): string | null {
    for (const field of [manifest.module, manifest.main, manifest.browser]) {
      const resolved = this.resolvePackageExportTarget(field, builtPackageRoot);
      if (resolved) {
        return resolved;
      }
    }

    const packageBaseName = packageName.split('/').pop() ?? packageName;
    const fallbacks = [
      `./fesm2022/${packageBaseName}.mjs`,
      `./esm2022/${packageBaseName}.mjs`,
      './index.mjs',
      './index.js',
    ];

    for (const candidate of fallbacks) {
      const resolved = this.resolveBuiltFileTarget(candidate, builtPackageRoot);
      if (resolved) {
        return resolved;
      }
    }

    return null;
  }

  private resolveTsconfigData(
    tsconfigPath: string,
    seen = new Set<string>()
  ): ResolvedTsconfigData {
    const normalizedTsconfigPath = norm(path.resolve(tsconfigPath));
    if (seen.has(normalizedTsconfigPath)) {
      return {
        aliases: {},
        baseUrl: path.dirname(normalizedTsconfigPath),
        compilerOptions: {},
      };
    }

    seen.add(normalizedTsconfigPath);

    const cleaner = new JSONCleaner();
    const configDir = path.dirname(normalizedTsconfigPath);
    const tsconfig = cleaner.parse<any>(fs.readFileSync(normalizedTsconfigPath, 'utf8'));
    const compilerOptions = tsconfig.compilerOptions ?? {};

    let inherited: ResolvedTsconfigData = {
      aliases: {},
      baseUrl: configDir,
      compilerOptions: {},
    };

    if (typeof tsconfig.extends === 'string' && tsconfig.extends.trim().length > 0) {
      const extendsPath = this.resolveExtendedTsconfigPath(tsconfig.extends, configDir);
      if (extendsPath && fs.existsSync(extendsPath)) {
        inherited = this.resolveTsconfigData(extendsPath, seen);
      } else {
        throw new Error(`Cannot resolve tsconfig extends '${tsconfig.extends}' from ${normalizedTsconfigPath}`);
      }
    }

    const baseUrl = compilerOptions.baseUrl
      ? path.resolve(configDir, compilerOptions.baseUrl)
      : inherited.baseUrl;

    const aliases = { ...inherited.aliases };
    const paths = compilerOptions.paths ?? {};

    for (const [alias, values] of Object.entries(paths)) {
      if (!Array.isArray(values) || !values.length) continue;

      aliases[alias.replace(/\/\*$/, '')] = norm(
        path.resolve(baseUrl, String(values[0]).replace(/\/\*$/, ''))
      );
    }

    const mergedCompilerOptions = {
      ...inherited.compilerOptions,
      ...compilerOptions,
    };

    delete mergedCompilerOptions.paths;
    delete mergedCompilerOptions.baseUrl;

    return {
      aliases,
      baseUrl,
      compilerOptions: mergedCompilerOptions,
    };
  }

  private resolveExtendedTsconfigPath(extendsRef: string, configDir: string): string | null {
    const localCandidates = this.candidateTsconfigPaths(path.resolve(configDir, extendsRef));
    for (const candidate of localCandidates) {
      if (fs.existsSync(candidate)) return candidate;
    }

    try {
      return nodeRequire.resolve(extendsRef, { paths: [configDir] });
    } catch (error) {
      // Expected candidate miss; report the complete resolution failure once.
      if ((error as NodeJS.ErrnoException).code !== 'MODULE_NOT_FOUND') throw error;
    }

    for (const candidate of [extendsRef + '.json', extendsRef + '/tsconfig.json']) {
      try {
        return nodeRequire.resolve(candidate, { paths: [configDir] });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'MODULE_NOT_FOUND') throw error;
      }
    }

    return null;
  }

  private candidateTsconfigPaths(basePath: string): string[] {
    const candidates = [basePath];

    if (!basePath.endsWith('.json')) {
      candidates.push(`${basePath}.json`);
    }

    candidates.push(path.join(basePath, 'tsconfig.json'));

    return [...new Set(candidates.map((candidate) => path.resolve(candidate)))];
  }
}
