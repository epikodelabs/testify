import fs from 'node:fs';
import path from 'node:path';
import { createBuildCacheSignature } from './build-cache';
import { hashBuffer } from './file-hash';
import { logger } from './logger';
import { formatDurationWithUnit, norm, parseDurationWithUnit } from './utils';
import type { ExecutionSpecResult } from './execution-result';
import type { ViteJasmineConfig } from './vite-jasmine-config';

export const RESULT_CACHE_FILE_NAME = '.testify-result-cache.json';
export const RESULT_CACHE_VERSION = 2;
const RESULT_CACHE_FILE_PATTERN =
  /^\.testify-result-cache-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}-\d{3}\.json$/;

let activeResultCachePath: string | null = null;

export function setResultCacheDisplayPath(filePath: string | null): void {
  activeResultCachePath = filePath;
}

export function getResultCacheDisplayPath(): string | null {
  if (!activeResultCachePath) return null;
  return norm(path.relative(process.cwd(), activeResultCachePath)) || activeResultCachePath;
}

/**
 * Content-addressed snapshot of the local import graph.
 *
 * Every file is stored once (`paths` + parallel `hashes`) and `edges` holds
 * direct dependency node indices, so specs sharing a library closure share
 * the same nodes instead of repeating a per-spec closure map.
 */
export interface ResultCacheGraph {
  paths: string[];
  hashes: string[];
  edges: number[][];
}

export interface ResultCacheEntry {
  duration: string;
  result: string;
  specResults: ExecutionSpecResult[];
}

export interface ResultCacheManifest {
  version: number;
  configSignature: string;
  graph: ResultCacheGraph;
  specs: Record<string, ResultCacheEntry>;
}

export interface ResultCacheReplayEntry {
  specResults: ExecutionSpecResult[];
}

export type ResultCacheReplayInput = Record<string, ResultCacheReplayEntry>;

export function createResultCacheFileName(date = new Date()): string {
  const pad = (value: number, length = 2) => String(value).padStart(length, '0');
  const stamp = [
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    `${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}-${pad(date.getMilliseconds(), 3)}`,
  ].join('_');
  return `.testify-result-cache-${stamp}.json`;
}

export function isResultCacheFileName(name: string): boolean {
  return name === RESULT_CACHE_FILE_NAME || RESULT_CACHE_FILE_PATTERN.test(name);
}

export function getResultCachePath(outDir: string, date = new Date()): string {
  return path.join(outDir, createResultCacheFileName(date));
}

export function getLatestResultCachePath(outDir: string): string | null {
  // Called outside loadResultCache's try block (and from beginPreparation and
  // cleanOutputDirectory): a cache file vanishing mid-scan or an EBUSY/EPERM
  // from antivirus must degrade to a cache miss, never abort the whole run.
  try {
    if (!fs.existsSync(outDir)) return null;
    const candidates = fs
      .readdirSync(outDir)
      .filter((name) => isResultCacheFileName(name))
      .map((name) => {
        const filePath = path.join(outDir, name);
        return { filePath, mtimeMs: fs.statSync(filePath).mtimeMs, name };
      })
      .sort((left, right) => right.mtimeMs - left.mtimeMs || right.name.localeCompare(left.name));
    return candidates[0]?.filePath ?? null;
  } catch (error) {
    logger.warn(
      `Ignoring unreadable result cache directory: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

export function getActiveResultCachePath(outDir: string): string {
  return getLatestResultCachePath(outDir) ?? getResultCachePath(outDir);
}

export function isResultCacheEnabled(config: ViteJasmineConfig): boolean {
  return (
    !config.coverage &&
    !config.watch &&
    !config.jasmineConfig?.env?.stopSpecOnExpectationFailure
  );
}

export function createResultCacheSignature(config: ViteJasmineConfig): string {
  const browser = config.browser ?? 'chrome';
  const mode =
    browser === 'node'
      ? 'node'
      : config.headless
        ? 'headless'
        : 'headed';
  return hashBuffer(
    JSON.stringify({
      build: createBuildCacheSignature(config),
      browser,
      mode,
      timeout: config.jasmineConfig?.env?.timeout ?? null,
      random: config.jasmineConfig?.env?.random ?? null,
      stopSpecOnExpectationFailure:
        !!config.jasmineConfig?.env?.stopSpecOnExpectationFailure,
    })
  );
}

export function sameSourceHashes(
  left: Record<string, string>,
  right: Record<string, string>,
): boolean {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every((key) => left[key] === right[key]);
}

/**
 * Build the deduplicated graph snapshot from the current dependency map.
 * `toCachePath` converts graph paths to their stored relative form and
 * `hashOf` returns the content hash for a graph path.
 */
export function createResultCacheGraph(
  dependencyGraph: Map<string, Set<string>>,
  toCachePath: (file: string) => string,
  hashOf: (file: string) => string,
): ResultCacheGraph {
  const filesByPath = new Map<string, string>();
  for (const [file, dependencies] of dependencyGraph) {
    const cachePath = toCachePath(file);
    if (!filesByPath.has(cachePath)) filesByPath.set(cachePath, file);
    for (const dependency of dependencies) {
      const dependencyPath = toCachePath(dependency);
      if (!filesByPath.has(dependencyPath)) filesByPath.set(dependencyPath, dependency);
    }
  }

  const paths = [...filesByPath.keys()].sort((left, right) => left.localeCompare(right));
  const indexByPath = new Map(paths.map((cachePath, index) => [cachePath, index]));
  const hashes = paths.map((cachePath) => hashOf(filesByPath.get(cachePath)!));
  const edges = paths.map((cachePath) => {
    const dependencies = dependencyGraph.get(filesByPath.get(cachePath)!) ?? new Set<string>();
    const indices = new Set<number>();
    for (const dependency of dependencies) {
      const dependencyIndex = indexByPath.get(toCachePath(dependency));
      if (dependencyIndex !== undefined) indices.add(dependencyIndex);
    }
    return [...indices].sort((left, right) => left - right);
  });

  return { paths, hashes, edges };
}

export function indexResultCacheGraph(graph: ResultCacheGraph): Map<string, number> {
  const index = new Map<string, number>();
  for (let nodeIndex = 0; nodeIndex < graph.paths.length; nodeIndex++) {
    index.set(graph.paths[nodeIndex], nodeIndex);
  }
  return index;
}

export function getResultCacheSpecHash(
  graph: ResultCacheGraph,
  graphIndex: Map<string, number>,
  specPath: string,
): string | undefined {
  const nodeIndex = graphIndex.get(specPath);
  return nodeIndex === undefined ? undefined : graph.hashes[nodeIndex];
}

/**
 * Returns the stored `path -> hash` map for every transitive dependency of the
 * spec (excluding the spec itself), or null when the spec is not in the graph.
 */
export function getResultCacheClosureHashes(
  graph: ResultCacheGraph,
  graphIndex: Map<string, number>,
  specPath: string,
): Record<string, string> | null {
  const start = graphIndex.get(specPath);
  if (start === undefined) return null;
  const seen = new Set<number>([start]);
  const queue = [start];
  const dependencies: Record<string, string> = {};
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current !== start) {
      const hash = graph.hashes[current];
      if (typeof hash !== 'string') return null;
      dependencies[graph.paths[current]] = hash;
    }
    for (const next of graph.edges[current] ?? []) {
      if (next < 0 || next >= graph.paths.length) return null;
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return dependencies;
}

/**
 * A cached spec result is reusable when the spec and its full transitive
 * dependency closure resolve to the same files with the same content hashes
 * in the current graph as in the cached graph snapshot.
 */
export function isResultCacheSpecReusable(
  currentGraph: ResultCacheGraph,
  currentIndex: Map<string, number>,
  specPath: string,
  cachedGraph: ResultCacheGraph,
  cachedIndex: Map<string, number>,
): boolean {
  const currentSpecHash = getResultCacheSpecHash(currentGraph, currentIndex, specPath);
  const cachedSpecHash = getResultCacheSpecHash(cachedGraph, cachedIndex, specPath);
  if (currentSpecHash === undefined || currentSpecHash !== cachedSpecHash) return false;
  const currentDependencies = getResultCacheClosureHashes(currentGraph, currentIndex, specPath);
  const cachedDependencies = getResultCacheClosureHashes(cachedGraph, cachedIndex, specPath);
  return (
    currentDependencies !== null &&
    cachedDependencies !== null &&
    sameSourceHashes(cachedDependencies, currentDependencies)
  );
}

function isValidEntry(entry: unknown): entry is ResultCacheEntry {
  if (!entry || typeof entry !== 'object') return false;
  const candidate = entry as Record<string, unknown>;
  return Array.isArray(candidate.specResults);
}

function isValidResultCacheGraph(candidate: unknown): candidate is ResultCacheGraph {
  if (!candidate || typeof candidate !== 'object') return false;
  const graph = candidate as Record<string, unknown>;
  if (
    !Array.isArray(graph.paths) ||
    !Array.isArray(graph.hashes) ||
    !Array.isArray(graph.edges)
  ) {
    return false;
  }
  const length = graph.paths.length;
  if (graph.hashes.length !== length || graph.edges.length !== length) return false;
  for (let index = 0; index < length; index++) {
    if (typeof graph.paths[index] !== 'string' || typeof graph.hashes[index] !== 'string') {
      return false;
    }
    const edges = graph.edges[index];
    if (
      !Array.isArray(edges) ||
      !edges.every(
        (dependency) =>
          Number.isInteger(dependency) && dependency >= 0 && dependency < length,
      )
    ) {
      return false;
    }
  }
  return true;
}

function normalizeResultFilenames(result: ExecutionSpecResult): ExecutionSpecResult {
  const normalized: ExecutionSpecResult & { filename?: unknown; file?: string } = { ...result };
  if (typeof normalized.file === 'string') {
    normalized.file = norm(normalized.file);
  }
  if (typeof normalized.filename === 'string') {
    normalized.filename = norm(normalized.filename);
  }
  const duration = (normalized as { duration?: unknown }).duration;
  if (typeof duration === 'string') {
    const parsed = parseDurationWithUnit(duration);
    if (parsed !== undefined) normalized.duration = parsed;
  }
  return normalized;
}

function serializeResultDuration(result: ExecutionSpecResult): ExecutionSpecResult {
  const duration = (result as { duration?: unknown }).duration;
  if (typeof duration !== 'number' || !Number.isFinite(duration)) return result;
  return {
    ...result,
    duration: formatDurationWithUnit(duration),
  } as unknown as ExecutionSpecResult;
}

function normalizeResultCacheManifest(manifest: ResultCacheManifest): ResultCacheManifest {
  const specs: Record<string, ResultCacheEntry> = {};
  for (const [file, entry] of Object.entries(manifest.specs)) {
    specs[norm(file)] = {
      ...entry,
      specResults: Array.isArray(entry.specResults)
        ? entry.specResults.map(normalizeResultFilenames)
        : entry.specResults,
    };
  }
  return {
    ...manifest,
    graph: {
      paths: manifest.graph.paths.map(norm),
      hashes: [...manifest.graph.hashes],
      edges: manifest.graph.edges.map((dependencies) => [...dependencies]),
    },
    specs,
  };
}

export function loadResultCache(outDir: string): ResultCacheManifest | null {
  const cachePath = getLatestResultCachePath(outDir);
  if (!cachePath) return null;

  try {
    const parsed = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    if (!isResultCacheManifest(parsed)) return null;
    return normalizeResultCacheManifest(parsed);
  } catch (error) {
    logger.warn(
      `Ignoring unreadable result cache: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

function isResultCacheManifest(candidate: unknown): candidate is ResultCacheManifest {
  if (!candidate || typeof candidate !== 'object') return false;
  const manifest = candidate as Record<string, unknown>;
  return (
    manifest.version === RESULT_CACHE_VERSION &&
    typeof manifest.configSignature === 'string' &&
    isValidResultCacheGraph(manifest.graph) &&
    !!manifest.specs &&
    typeof manifest.specs === 'object' &&
    Object.values(manifest.specs as Record<string, unknown>).every(isValidEntry)
  );
}

export function saveResultCache(
  outDir: string,
  manifest: ResultCacheManifest,
  filePath: string = getResultCachePath(outDir),
): void {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const normalized = normalizeResultCacheManifest(manifest);
    for (const entry of Object.values(normalized.specs)) {
      entry.specResults = entry.specResults.map(serializeResultDuration);
    }
    // Atomic write: an interrupted run must not leave a truncated file that
    // matches the cache pattern and gets discarded (or worse, linked from the
    // summary) on the next run.
    const tempPath = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(
      tempPath,
      JSON.stringify(normalized),
      'utf8'
    );
    fs.renameSync(tempPath, filePath);
  } catch (error) {
    logger.warn(
      `Unable to write result cache: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

/**
 * Runtime helpers embedded in the generated Node runner. They match cached
 * spec results against the current Jasmine catalog and let live execution
 * skip those specs while still replaying their results to the reporter.
 */
function groupCatalogSpecsByFile(catalog: any): Record<string, any[]> {
  const specsByFile: Record<string, any[]> = {};
  for (const spec of catalog?.specs ?? []) {
    if (!spec.file) continue;
    if (!specsByFile[spec.file]) specsByFile[spec.file] = [];
    specsByFile[spec.file].push(spec);
  }
  return specsByFile;
}

function mapCachedFileResults(
  file: string,
  specs: any[] | undefined,
  results: any,
): any[] | null {
  if (!specs || !Array.isArray(results) || results.length !== specs.length) {
    return null;
  }
  const remaining = results.map((result: any) => ({ ...result }));
  const mapped: any[] = [];
  for (const spec of specs) {
    // Match on fullName first; the description-only fallback can cross-bind
    // duplicate descriptions ("should create") to the wrong spec. Use it only
    // for legacy entries without a fullName, and only when unambiguous.
    let index = remaining.findIndex(
      (cached: any) => cached.fullName === spec.fullName
    );
    if (index === -1) {
      const byDescription = remaining.filter(
        (cached: any) => !cached.fullName && cached.description === spec.description
      );
      if (byDescription.length === 1) index = remaining.indexOf(byDescription[0]);
    }
    if (index === -1) return null;
    const [cached] = remaining.splice(index, 1);
    mapped.push({
      ...cached,
      id: spec.id,
      description: cached.description ?? spec.description,
      fullName: cached.fullName ?? spec.fullName,
      file,
    });
  }
  return mapped;
}

function mapCachedResultsToCatalog(catalog: any, resultCacheEntries: any) {
  const specsByFile = groupCatalogSpecsByFile(catalog);
  const cachedById: Record<string, any> = {};
  const cachedResults: any[] = [];
  for (const [file, entry] of Object.entries(resultCacheEntries ?? {})) {
    const mapped = mapCachedFileResults(
      file,
      specsByFile[file],
      (entry as any)?.specResults,
    );
    if (!mapped) continue;
    for (const result of mapped) {
      cachedById[result.id] = result;
      cachedResults.push(result);
    }
  }
  return { cachedById, cachedResults };
}

function createCachedResultReporter(reporter: any, cachedState: any) {
  const call = (event: string, args: any[]) => {
    const handler = reporter?.[event];
    if (typeof handler === 'function') {
      return handler.apply(reporter, args);
    }
    return undefined;
  };

  return {
    setCatalog(...args: any[]) {
      return call('setCatalog', args);
    },
    jasmineStarted(...args: any[]) {
      return call('jasmineStarted', args);
    },
    suiteStarted(...args: any[]) {
      return call('suiteStarted', args);
    },
    specStarted(...args: any[]) {
      return call('specStarted', args);
    },
    specDone(...args: any[]) {
      const [result] = args;
      const cached = result ? cachedState.cachedById[result.id] : undefined;
      const active = cached && (
        !cachedState.activeSpecIds ||
        cachedState.activeSpecIds.has(result.id)
      );
      return call('specDone', active ? [cached] : args);
    },
    suiteDone(...args: any[]) {
      return call('suiteDone', args);
    },
    jasmineDone(...args: any[]) {
      const [result] = args;
      // Only cached failures inside the active selection may flip the run:
      // an unselected file's stale failure otherwise contradicted the exit
      // code (report FAILED, result passed) for --suite/--file runs.
      const hasCachedFailure = cachedState.cachedResults.some(
        (cached: any) =>
          cached.status === 'failed' &&
          (!cachedState.activeSpecIds ||
            cachedState.activeSpecIds.has(cached.id))
      );
      const adjusted = hasCachedFailure
        ? { ...result, overallStatus: 'failed' }
        : result;
      return call('jasmineDone', adjusted === undefined ? args : [adjusted]);
    },
  };
}

function collectFileResultCacheResults(
  file: string,
  specs: any[],
  resultsById: Record<string, any>,
): any[] | null {
  const fileResults: any[] = [];
  for (const spec of specs) {
    const result = resultsById[spec.id];
    if (!result) return null;
    fileResults.push({ ...result, file });
  }
  return fileResults.length > 0 ? fileResults : null;
}

function collectResultCacheEntries(catalog: any, specResults: any) {
  const specsByFile = groupCatalogSpecsByFile(catalog);
  const resultsById: Record<string, any> = {};
  for (const result of specResults ?? []) {
    if (result && typeof result.id === 'string') {
      resultsById[result.id] = result;
    }
  }

  const entries: Record<string, any> = {};
  for (const [file, specs] of Object.entries(specsByFile)) {
    const fileResults = collectFileResultCacheResults(
      file,
      specs,
      resultsById,
    );
    if (fileResults) entries[file] = fileResults;
  }
  return entries;
}

export function getEmbeddedResultCacheRuntimeSource(): string {
  return [
    groupCatalogSpecsByFile,
    mapCachedFileResults,
    mapCachedResultsToCatalog,
    createCachedResultReporter,
    collectFileResultCacheResults,
    collectResultCacheEntries,
  ]
    .map((fn) => fn.toString())
    .join('\n\n');
}
