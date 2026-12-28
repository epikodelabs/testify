import fs from 'node:fs';
import path from 'node:path';
import { createBuildCacheSignature } from './build-cache';
import { hashBuffer } from './file-hash';
import { logger } from './logger';
import type { ExecutionSpecResult } from './execution-result';
import type { ViteJasmineConfig } from './vite-jasmine-config';

export const RESULT_CACHE_FILE_NAME = '.testify-result-cache.json';
export const RESULT_CACHE_VERSION = 1;

export interface ResultCacheEntry {
  crc32: string;
  dependencies: Record<string, string>;
  duration: string;
  result: string;
  specResults: ExecutionSpecResult[];
}

export interface ResultCacheManifest {
  version: number;
  configSignature: string;
  specs: Record<string, ResultCacheEntry>;
}

export interface ResultCacheReplayEntry {
  specResults: ExecutionSpecResult[];
}

export type ResultCacheReplayInput = Record<string, ResultCacheReplayEntry>;

export function getResultCachePath(outDir: string): string {
  return path.join(outDir, RESULT_CACHE_FILE_NAME);
}

export function isResultCacheEnabled(config: ViteJasmineConfig): boolean {
  return (
    config.browser === 'node' &&
    !config.coverage &&
    !config.watch &&
    !config.fileFilter &&
    !config.selector &&
    !config.jasmineConfig?.env?.stopSpecOnExpectationFailure
  );
}

export function createResultCacheSignature(config: ViteJasmineConfig): string {
  return hashBuffer(
    JSON.stringify({
      build: createBuildCacheSignature(config),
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

function isValidEntry(entry: unknown): entry is ResultCacheEntry {
  if (!entry || typeof entry !== 'object') return false;
  const candidate = entry as Record<string, unknown>;
  return (
    typeof candidate.crc32 === 'string' &&
    !!candidate.dependencies &&
    typeof candidate.dependencies === 'object' &&
    Array.isArray(candidate.specResults)
  );
}

export function loadResultCache(outDir: string): ResultCacheManifest | null {
  const cachePath = getResultCachePath(outDir);
  if (!fs.existsSync(cachePath)) return null;

  try {
    const parsed = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.version !== RESULT_CACHE_VERSION) return null;
    if (typeof parsed.configSignature !== 'string') return null;
    if (!parsed.specs || typeof parsed.specs !== 'object') return null;
    for (const entry of Object.values(parsed.specs)) {
      if (!isValidEntry(entry)) return null;
    }
    return parsed as ResultCacheManifest;
  } catch (error) {
    logger.warn(
      `Ignoring unreadable result cache: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

export function saveResultCache(
  outDir: string,
  manifest: ResultCacheManifest,
): void {
  try {
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(
      getResultCachePath(outDir),
      JSON.stringify(manifest, null, 2),
      'utf8'
    );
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
function mapCachedResultsToCatalog(catalog: any, resultCacheEntries: any) {
  const specsByFile: Record<string, any[]> = {};
  for (const spec of catalog?.specs ?? []) {
    if (!spec.file) continue;
    if (!specsByFile[spec.file]) specsByFile[spec.file] = [];
    specsByFile[spec.file].push(spec);
  }

  const cachedById: Record<string, any> = {};
  const cachedResults: any[] = [];
  for (const [file, entry] of Object.entries(resultCacheEntries ?? {})) {
    const specs = specsByFile[file];
    const results = (entry as any)?.specResults;
    if (!specs || !Array.isArray(results) || results.length !== specs.length) {
      continue;
    }

    const remaining = results.map((result: any) => ({ ...result }));
    const mapped: any[] = [];
    let matchedAll = true;
    for (const spec of specs) {
      const index = remaining.findIndex(
        (cached: any) =>
          cached.fullName === spec.fullName ||
          cached.description === spec.description
      );
      if (index === -1) {
        matchedAll = false;
        break;
      }
      const [cached] = remaining.splice(index, 1);
      mapped.push({
        ...cached,
        id: spec.id,
        description: cached.description ?? spec.description,
        fullName: cached.fullName ?? spec.fullName,
        file,
      });
    }

    if (!matchedAll) continue;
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
      return call('specDone', cached ? [cached] : args);
    },
    suiteDone(...args: any[]) {
      return call('suiteDone', args);
    },
    jasmineDone(...args: any[]) {
      const [result] = args;
      const hasCachedFailure = cachedState.cachedResults.some(
        (cached: any) => cached.status === 'failed'
      );
      const adjusted = hasCachedFailure
        ? { ...(result ?? {}), overallStatus: 'failed' }
        : result;
      return call('jasmineDone', adjusted === undefined ? args : [adjusted]);
    },
  };
}

function collectResultCacheEntries(catalog: any, specResults: any) {
  const specsByFile: Record<string, any[]> = {};
  for (const spec of catalog?.specs ?? []) {
    if (!spec.file) continue;
    if (!specsByFile[spec.file]) specsByFile[spec.file] = [];
    specsByFile[spec.file].push(spec);
  }

  const resultsById: Record<string, any> = {};
  for (const result of specResults ?? []) {
    if (result && typeof result.id === 'string') {
      resultsById[result.id] = result;
    }
  }

  const entries: Record<string, any> = {};
  for (const [file, specs] of Object.entries(specsByFile)) {
    const fileResults: any[] = [];
    let complete = true;
    for (const spec of specs) {
      const result = resultsById[spec.id];
      if (!result) {
        complete = false;
        break;
      }
      fileResults.push({ ...result, file });
    }
    if (complete && fileResults.length > 0) {
      entries[file] = fileResults;
    }
  }

  return entries;
}

export function getEmbeddedResultCacheRuntimeSource(): string {
  return [
    mapCachedResultsToCatalog,
    createCachedResultReporter,
    collectResultCacheEntries,
  ]
    .map((fn) => fn.toString())
    .join('\n\n');
}
