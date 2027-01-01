import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { norm } from './utils';
import { hashFile } from './file-hash';
import { inspectSource } from './source-inspection';
import {
  cachePathForFile,
  createFileResolutionSignature,
  filePathFromCachePath,
  type DependencyCacheManifest,
} from './dependency-cache';

const RESOLVE_EXTENSIONS = [
  '',
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
];

interface ParsedImports {
  specifiers: Set<string>;
  hasUnresolvedDynamicImport: boolean;
}

interface ParsedImportCacheEntry {
  hash: string;
  parsed: ParsedImports;
}

// HMR rebuilds the graph on every edit. Parsing is the expensive part of that
// pass, so unchanged file contents reuse the previous AST result; the content
// hash keeps edits correct even within one filesystem timestamp tick.
const parsedImportsCache = new Map<string, ParsedImportCacheEntry>();

function parseImports(filePath: string): ParsedImports {
  let source: string;
  try {
    source = fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    return { specifiers: new Set(), hasUnresolvedDynamicImport: true };
  }

  const hash = createHash('sha256').update(source).digest('hex');
  const cached = parsedImportsCache.get(filePath);
  if (cached?.hash === hash) return cached.parsed;

  let parsed: ParsedImports;
  try {
    const inspection = inspectSource(filePath, source);
    parsed = {
      specifiers: inspection.specifiers,
      hasUnresolvedDynamicImport: inspection.hasUnresolvedDynamicImport,
    };
  } catch (error) {
    return { specifiers: new Set(), hasUnresolvedDynamicImport: true };
  }

  parsedImportsCache.set(filePath, { hash, parsed });
  return parsed;
}

// Vite/esbuild resolve a './foo.js' specifier from a TS importer to foo.ts
// when it exists. Tracking the .js file instead would key the result cache
// on content the bundle never actually uses.
const TS_IMPORTER_EXTENSION_REWRITES: Record<string, string[]> = {
  '.js': ['.ts', '.tsx'],
  '.jsx': ['.tsx'],
  '.mjs': ['.mts'],
  '.cjs': ['.cts'],
};

function isTsImporter(importerPath: string): boolean {
  return /\.(?:ts|tsx|mts|cts)$/i.test(importerPath);
}

function resolveFileCandidate(basePath: string, fromTsImporter = false): string | null {
  if (fromTsImporter) {
    const ext = path.extname(basePath);
    const rewrites = TS_IMPORTER_EXTENSION_REWRITES[ext.toLowerCase()];
    if (rewrites) {
      const stem = basePath.slice(0, basePath.length - ext.length);
      for (const candidateExt of rewrites) {
        const candidate = stem + candidateExt;
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return norm(candidate);
        }
      }
    }
  }

  for (const extension of RESOLVE_EXTENSIONS) {
    const candidate = basePath + extension;
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return norm(candidate);
    }
  }

  for (const extension of RESOLVE_EXTENSIONS.slice(1)) {
    const candidate = path.join(basePath, `index${extension}`);
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return norm(candidate);
    }
  }

  return null;
}

function resolveLocalSpecifier(
  importerPath: string,
  rawSpecifier: string,
  aliases: Record<string, string> = {},
): string | null {
  const specifier = rawSpecifier.split('?')[0].split('#')[0];
  if (!specifier) return null;

  if (
    specifier.startsWith('.') ||
    specifier.startsWith('/') ||
    path.isAbsolute(specifier)
  ) {
    const basePath = specifier.startsWith('/') || path.isAbsolute(specifier)
      ? path.resolve(specifier)
      : path.resolve(path.dirname(importerPath), specifier);
    return resolveFileCandidate(basePath, isTsImporter(importerPath));
  }

  const matchingAliases = Object.entries(aliases)
    .sort(([left], [right]) => right.length - left.length);
  for (const [alias, target] of matchingAliases) {
    const normalizedAlias = alias.replace(/\/\*$/, '');
    if (
      specifier !== normalizedAlias &&
      !specifier.startsWith(`${normalizedAlias}/`)
    ) {
      continue;
    }
    const remainder = specifier.slice(normalizedAlias.length).replace(/^\//, '');
    const resolvedTarget = target.replace(/\/\*$/, '');
    const basePath = path.resolve(resolvedTarget, remainder);
    const resolved = resolveFileCandidate(basePath, isTsImporter(importerPath));
    if (resolved) return resolved;
  }

  return null;
}

/**
 * Build direct local dependency edges for every discovered file (and any local
 * file reached through those imports). An unresolved dynamic import makes the
 * file conservative: it depends on every discovered file.
 */
export function buildDependencyGraph(
  files: string[],
  aliases: Record<string, string> = {},
): Map<string, Set<string>> {
  const parsed = new Map<string, ParsedImports>();
  const getImports = (file: string): ParsedImports => {
    let info = parsed.get(file);
    if (!info) {
      info = parseImports(file);
      parsed.set(file, info);
    }
    return info;
  };

  const normalizedInput = [
    ...new Set(files.map((file) => norm(path.resolve(file)))),
  ];
  const graph = new Map<string, Set<string>>();
  const seen = new Set<string>(normalizedInput);
  const queue = [...normalizedInput];

  while (queue.length > 0) {
    const file = queue.shift()!;
    const info = getImports(file);
    const direct = new Set<string>();
    for (const specifier of info.specifiers) {
      const resolved = resolveLocalSpecifier(file, specifier, aliases);
      if (!resolved || resolved === file) continue;
      if (!fs.existsSync(resolved)) continue;
      direct.add(resolved);
      if (!seen.has(resolved)) {
        seen.add(resolved);
        queue.push(resolved);
      }
    }

    const dependencies = new Set(direct);
    if (info.hasUnresolvedDynamicImport) {
      for (const other of normalizedInput) {
        if (other !== file) dependencies.add(other);
      }
    }
    graph.set(file, dependencies);
  }

  return graph;
}

function resolveCachedDependency(file: string, dependencyPath: string): string {
  const resolved = filePathFromCachePath(dependencyPath);
  // path.resolve(cwd, relative) takes the drive-letter casing from cwd on
  // Windows, while graph keys preserve the input file's casing. Match the
  // referencing file when both are on the same drive.
  const drive = /^[A-Za-z]:/.exec(norm(file))?.[0];
  if (
    drive &&
    /^[A-Za-z]:/.test(resolved) &&
    resolved[0].toLowerCase() === drive[0].toLowerCase() &&
    resolved[0] !== drive[0]
  ) {
    return norm(drive[0] + resolved.slice(1));
  }
  return norm(resolved);
}

export interface CachedDependencyGraphOptions {
  /** Optional precomputed CRC32 per absolute normalized path. */
  hashOf?: (file: string) => string;
  /** Optional source text already read for this file (avoids a second read). */
  sourceOf?: (file: string) => string | undefined;
}

export interface CachedDependencyGraphResult {
  graph: Map<string, Set<string>>;
  /** True when the dependency cache needs to be persisted. */
  changed: boolean;
}

/**
 * Build the same dependency graph using the dependency cache. Unchanged
 * files reuse their cached specifiers/flags (no AST parse), and valid cached
 * dependency edges are reused when the path aliases, input file set, and
 * content hashes are unchanged.
 */
export function buildDependencyGraphWithCache(
  files: string[],
  aliases: Record<string, string>,
  cache: DependencyCacheManifest,
  options: CachedDependencyGraphOptions = {},
): CachedDependencyGraphResult {
  const normalizedInput = [
    ...new Set(files.map((file) => norm(path.resolve(file)))),
  ];
  const resolutionSignature = createFileResolutionSignature(
    normalizedInput,
    aliases,
  );
  const reuseCachedDependencies =
    cache.resolutionSignature === resolutionSignature;
  let changed = !reuseCachedDependencies;
  cache.resolutionSignature = resolutionSignature;
  const graph = new Map<string, Set<string>>();
  const seen = new Set<string>(normalizedInput);
  const queue = [...normalizedInput];
  const hashes = new Map<string, string>();
  const getHash = (file: string): string => {
    let hash = hashes.get(file);
    if (hash === undefined) {
      hash = options.hashOf
        ? options.hashOf(file)
        : fs.existsSync(file)
          ? hashFile(file)
          : 'missing';
      hashes.set(file, hash);
    }
    return hash;
  };

  while (queue.length > 0) {
    const file = queue.shift()!;
    const cachePath = cachePathForFile(file);
    const currentHash = getHash(file);
    let entry = cache.files[cachePath];

    if (entry && entry.hash === currentHash && reuseCachedDependencies) {
      const cachedDependencies = new Set<string>();
      let valid = true;
      for (const dependencyPath of entry.dependencies) {
        const dependency = resolveCachedDependency(file, dependencyPath);
        if (!fs.existsSync(dependency)) {
          valid = false;
          break;
        }
        cachedDependencies.add(dependency);
      }
      if (valid) {
        for (const dependency of cachedDependencies) {
          if (!seen.has(dependency)) {
            seen.add(dependency);
            queue.push(dependency);
          }
        }
        graph.set(file, cachedDependencies);
        continue;
      }
    }

    let specifiers: Set<string>;
    let hasUnresolvedDynamicImport: boolean;
    if (entry && entry.hash === currentHash) {
      specifiers = new Set(entry.specifiers);
      hasUnresolvedDynamicImport = entry.hasUnresolvedDynamicImport;
    } else {
      let inspection;
      try {
        const source =
          options.sourceOf?.(file) ?? fs.readFileSync(file, 'utf8');
        inspection = inspectSource(file, source);
      } catch (error) {
        inspection = {
          specifiers: new Set<string>(),
          hasUnresolvedDynamicImport: true,
          nodeGlobals: false,
        };
      }
      specifiers = inspection.specifiers;
      hasUnresolvedDynamicImport = inspection.hasUnresolvedDynamicImport;
      if (!entry) {
        entry = {
          hash: currentHash,
          dependencies: [],
          specifiers: [],
          hasUnresolvedDynamicImport,
          nodeGlobals: inspection.nodeGlobals,
        };
        cache.files[cachePath] = entry;
      }
      entry.hash = currentHash;
      entry.specifiers = [...specifiers];
      entry.hasUnresolvedDynamicImport = hasUnresolvedDynamicImport;
      entry.nodeGlobals = inspection.nodeGlobals;
      entry.dependencies = [];
      changed = true;
    }

    const direct = new Set<string>();
    for (const specifier of specifiers) {
      const resolved = resolveLocalSpecifier(file, specifier, aliases);
      if (!resolved || resolved === file) continue;
      if (!fs.existsSync(resolved)) continue;
      direct.add(resolved);
      if (!seen.has(resolved)) {
        seen.add(resolved);
        queue.push(resolved);
      }
    }

    const dependencies = new Set(direct);
    if (hasUnresolvedDynamicImport) {
      for (const other of normalizedInput) {
        if (other !== file) dependencies.add(other);
      }
    }
    graph.set(file, dependencies);

    const storedDependencies = [...dependencies]
      .map(cachePathForFile)
      .sort((left, right) => left.localeCompare(right));
    if (JSON.stringify(entry.dependencies) !== JSON.stringify(storedDependencies)) {
      entry.dependencies = storedDependencies;
      changed = true;
    }
  }

  return { graph, changed };
}

/**
 * Compute the transitive set of local files each spec depends on.
 */
export function computeSpecDependencies(
  specFiles: string[],
  allFiles: string[],
  graph: Map<string, Set<string>> = buildDependencyGraph(allFiles),
  aliases: Record<string, string> = {},
): Map<string, Set<string>> {
  if (aliases && Object.keys(aliases).length > 0 && graph.size === 0) {
    graph = buildDependencyGraph(allFiles, aliases);
  }
  const result = new Map<string, Set<string>>();

  for (const specFile of specFiles) {
    const normalizedSpec = norm(path.resolve(specFile));
    const dependencies = new Set<string>();
    const queue = [...(graph.get(normalizedSpec) ?? [])];

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current === normalizedSpec || dependencies.has(current)) continue;
      dependencies.add(current);
      for (const nested of graph.get(current) ?? []) {
        queue.push(nested);
      }
    }

    result.set(normalizedSpec, dependencies);
  }

  return result;
}

/**
 * Collect every file affected by changed source files: the changed source
 * subtree (the files themselves plus their transitive imports) and all files
 * that transitively depend on any file in that subtree. Shared by result-cache
 * invalidation and HMR so both invalidate the same specs.
 */
export function computeAffectedFiles(
  changedSourceFiles: readonly string[],
  graph: Map<string, Set<string>>,
): Set<string> {
  const subtree = new Set<string>();
  const subtreeQueue = changedSourceFiles.map((file) => norm(path.resolve(file)));
  while (subtreeQueue.length > 0) {
    const current = subtreeQueue.shift()!;
    if (subtree.has(current)) continue;
    subtree.add(current);
    for (const dependency of graph.get(current) ?? []) {
      if (!subtree.has(dependency)) subtreeQueue.push(dependency);
    }
  }

  const reverseGraph = new Map<string, Set<string>>();
  for (const [file, dependencies] of graph) {
    for (const dependency of dependencies) {
      if (!reverseGraph.has(dependency)) reverseGraph.set(dependency, new Set());
      reverseGraph.get(dependency)!.add(file);
    }
  }

  const affected = new Set(subtree);
  const queue = [...subtree];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const dependent of reverseGraph.get(current) ?? []) {
      if (!affected.has(dependent)) {
        affected.add(dependent);
        queue.push(dependent);
      }
    }
  }

  return affected;
}

/**
 * Collect every spec affected by changed source files: the changed source
 * subtree (the files themselves plus their transitive imports) and all files
 * that transitively depend on any file in that subtree.
 */
export function computeAffectedSpecs(
  changedSourceFiles: readonly string[],
  specFiles: readonly string[],
  allFiles: readonly string[],
  graph: Map<string, Set<string>> = buildDependencyGraph([...allFiles]),
): Set<string> {
  const normalizedSpecs = new Set(
    specFiles.map((file) => norm(path.resolve(file))),
  );
  const affected = computeAffectedFiles(
    changedSourceFiles.filter((file) => !normalizedSpecs.has(norm(path.resolve(file)))),
    graph,
  );

  return new Set(
    [...normalizedSpecs].filter((spec) => affected.has(spec)),
  );
}
