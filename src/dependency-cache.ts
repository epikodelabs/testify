import fs from 'node:fs';
import path from 'node:path';
import { hashBuffer } from './file-hash';
import { getTestifyVersion } from './testify-version';
import { logger } from './logger';
import { norm } from './utils';

export const DEPENDENCY_CACHE_FILE_NAME = '.testify-dependency-cache.json';
export const DEPENDENCY_CACHE_VERSION = 4;
const FILE_RESOLUTION_VERSION = 1;

export interface DependencyCacheEntry {
  /** CRC32 of the source file content. */
  hash: string;
  /** Resolved direct local dependencies, as project-relative cache paths. */
  dependencies: string[];
  /** Raw static import/export/require/dynamic-import specifiers. */
  specifiers: string[];
  /** A dynamic import or glob whose targets cannot be resolved statically. */
  hasUnresolvedDynamicImport: boolean;
  /** Raw Node-global usage before the env.spec exemption is applied. */
  nodeGlobals: boolean;
}

export interface DependencyCacheManifest {
  version: number;
  testifyVersion: string;
  resolutionSignature: string;
  files: Record<string, DependencyCacheEntry>;
}

export function getDependencyCachePath(outDir: string): string {
  return path.join(outDir, DEPENDENCY_CACHE_FILE_NAME);
}

export function cachePathForFile(filePath: string): string {
  const absolute = norm(path.resolve(filePath));
  return norm(path.relative(process.cwd(), absolute)) || absolute;
}

export function filePathFromCachePath(cachePath: string): string {
  return norm(path.resolve(process.cwd(), cachePath));
}

export function createEmptyDependencyCache(): DependencyCacheManifest {
  return {
    version: DEPENDENCY_CACHE_VERSION,
    testifyVersion: getTestifyVersion(),
    resolutionSignature: '',
    files: {},
  };
}

export function createFileResolutionSignature(
  files: readonly string[],
  aliases: Record<string, string>,
): string {
  return hashBuffer(
    JSON.stringify({
      version: FILE_RESOLUTION_VERSION,
      testifyVersion: getTestifyVersion(),
      aliases: Object.entries(aliases).sort(([left], [right]) =>
        left.localeCompare(right)
      ),
      files: [...new Set(files.map(cachePathForFile))].sort((left, right) =>
        left.localeCompare(right)
      ),
    })
  );
}

function isValidEntry(entry: unknown): entry is DependencyCacheEntry {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
  const candidate = entry as Record<string, unknown>;
  return (
    typeof candidate.hash === 'string' &&
    Array.isArray(candidate.dependencies) &&
    candidate.dependencies.every((dependency) => typeof dependency === 'string') &&
    Array.isArray(candidate.specifiers) &&
    candidate.specifiers.every((specifier) => typeof specifier === 'string') &&
    typeof candidate.hasUnresolvedDynamicImport === 'boolean' &&
    typeof candidate.nodeGlobals === 'boolean'
  );
}

export function loadDependencyCache(outDir: string): DependencyCacheManifest | null {
  const cachePath = getDependencyCachePath(outDir);
  if (!fs.existsSync(cachePath)) return null;

  try {
    const parsed = JSON.parse(fs.readFileSync(cachePath, 'utf8')) as Partial<DependencyCacheManifest>;
    if (
      !parsed ||
      parsed.version !== DEPENDENCY_CACHE_VERSION ||
      parsed.testifyVersion !== getTestifyVersion() ||
      typeof parsed.resolutionSignature !== 'string' ||
      !parsed.files ||
      typeof parsed.files !== 'object' ||
      Array.isArray(parsed.files)
    ) {
      return null;
    }
    const files: Record<string, DependencyCacheEntry> = {};
    for (const [file, entry] of Object.entries(parsed.files)) {
      if (!isValidEntry(entry)) return null;
      files[norm(file)] = {
        hash: entry.hash,
        dependencies: entry.dependencies.map(norm),
        specifiers: entry.specifiers,
        hasUnresolvedDynamicImport: entry.hasUnresolvedDynamicImport,
        nodeGlobals: entry.nodeGlobals,
      };
    }
    return {
      version: DEPENDENCY_CACHE_VERSION,
      testifyVersion: parsed.testifyVersion,
      resolutionSignature: parsed.resolutionSignature,
      files,
    };
  } catch (error) {
    logger.warn(
      `Ignoring unreadable dependency cache: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

export function saveDependencyCache(outDir: string, manifest: DependencyCacheManifest): void {
  try {
    fs.mkdirSync(outDir, { recursive: true });
    const files = Object.fromEntries(
      Object.entries(manifest.files)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([file, entry]) => [
          norm(file),
          {
            hash: entry.hash,
            dependencies: entry.dependencies.map(norm),
            specifiers: entry.specifiers,
            hasUnresolvedDynamicImport: entry.hasUnresolvedDynamicImport,
            nodeGlobals: entry.nodeGlobals,
          },
        ])
    );
    const cachePath = getDependencyCachePath(outDir);
    const tempPath = `${cachePath}.${process.pid}.tmp`;
    fs.writeFileSync(
      tempPath,
      JSON.stringify(
        {
          version: DEPENDENCY_CACHE_VERSION,
          testifyVersion: manifest.testifyVersion,
          resolutionSignature: manifest.resolutionSignature,
          files,
        },
        null,
        2
      ) + '\n',
      'utf8'
    );
    fs.renameSync(tempPath, cachePath);
  } catch (error) {
    logger.warn(
      `Unable to write dependency cache: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}
