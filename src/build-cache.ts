import fs from 'node:fs';
import path from 'node:path';
import { hashBuffer, hashFile } from './file-hash';
import { logger } from './logger';
import { getTestifyVersion } from './testify-version';
import type { ViteJasmineConfig } from './vite-jasmine-config';

export const BUILD_CACHE_FILE_NAME = '.testify-build-cache.json';
// v2 adds outputHash: without a content hash of the emitted artifact, an
// out-of-band overwrite (a browser-mode build writing over node-mode outputs,
// an HMR incremental build, a manual edit) was adopted as a valid cache hit
// and then "laundered" by the re-record step, permanently poisoning the
// manifest. Bumping the version also discards already-poisoned v1 manifests.
// v3 discards outputs from build configs that bundled public assets or Vite's
// optional peer stubs; those stale extras could otherwise survive partial builds.
export const BUILD_CACHE_VERSION = 3;

export interface BuildCacheFileEntry {
  crc32: string;
  output: string | null;
  /** CRC32 of the output file content at save time; null when output is null. */
  outputHash: string | null;
}

export interface BuildCacheManifest {
  version: number;
  signature: string;
  coverage: boolean;
  files: Record<string, BuildCacheFileEntry>;
  extraOutputs: string[];
}

export function getBuildCachePath(outDir: string): string {
  return path.join(outDir, BUILD_CACHE_FILE_NAME);
}

function isValidFileEntry(entry: unknown): entry is BuildCacheFileEntry {
  if (!entry || typeof entry !== 'object') return false;
  const candidate = entry as Record<string, unknown>;
  return (
    typeof candidate.crc32 === 'string' &&
    (typeof candidate.output === 'string' || candidate.output === null) &&
    (typeof candidate.outputHash === 'string' || candidate.outputHash === null)
  );
}

export function loadBuildCache(outDir: string): BuildCacheManifest | null {
  const cachePath = getBuildCachePath(outDir);
  if (!fs.existsSync(cachePath)) return null;

  try {
    const parsed = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.version !== BUILD_CACHE_VERSION) return null;
    if (typeof parsed.signature !== 'string') return null;
    if (typeof parsed.coverage !== 'boolean') return null;
    if (!parsed.files || typeof parsed.files !== 'object') return null;
    if (!Array.isArray(parsed.extraOutputs)) return null;
    for (const entry of Object.values(parsed.files)) {
      if (!isValidFileEntry(entry)) return null;
    }
    return parsed as BuildCacheManifest;
  } catch (error) {
    logger.warn(
      `Ignoring unreadable build cache: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

export function saveBuildCache(outDir: string, manifest: BuildCacheManifest): void {
  try {
    fs.mkdirSync(outDir, { recursive: true });
    // Atomic write: a crash or a concurrent run mid-write must never leave a
    // truncated manifest at the final path.
    const cachePath = getBuildCachePath(outDir);
    const tempPath = `${cachePath}.${process.pid}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(manifest, null, 2), 'utf8');
    fs.renameSync(tempPath, cachePath);
  } catch (error) {
    logger.warn(
      `Unable to write build cache: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

function trySerialize(value: unknown): string | null {
  try {
    return (
      // Fingerprint functions by a hash of their source, not just their name:
      // two different plugin implementations sharing a name must not produce
      // the same signature.
      JSON.stringify(value, (_key, item) =>
        typeof item === 'function'
          ? `[Function:${item.name || 'anonymous'}:${hashBuffer(Buffer.from(Function.prototype.toString.call(item), 'utf8'))}]`
          : item
      ) ?? 'undefined'
    );
  } catch (error) {
    return null;
  }
}

function fileFingerprint(filePath: string): string {
  if (!fs.existsSync(filePath)) return 'none';
  try {
    return hashFile(filePath);
  } catch (error) {
    return 'unreadable';
  }
}

export function createBuildCacheSignature(config: ViteJasmineConfig): string {
  const viteConfig = trySerialize(config.viteConfig ?? null);
  if (viteConfig === null) {
    // Non-serializable user configs cannot be compared reliably across runs.
    return `uncacheable:${Date.now()}:${process.hrtime.bigint()}`;
  }

  const cwd = process.cwd();
  const tsconfigOption = config.tsconfig ?? null;
  const tsconfigFingerprint = tsconfigOption
    ? fileFingerprint(path.resolve(cwd, tsconfigOption))
    : fileFingerprint(path.resolve(cwd, 'tsconfig.json'));

  return hashBuffer(
    JSON.stringify({
      // Artifacts and cached results must not survive an engine upgrade:
      // Testify's own pipeline changes output shape and test semantics.
      testifyVersion: getTestifyVersion(),
      browser: config.browser === 'node' ? 'node' : 'browser',
      viteBuildOptions: config.viteBuildOptions ?? null,
      viteConfig,
      tsconfig: tsconfigOption,
      tsconfigFingerprint,
      packageFingerprint: fileFingerprint(path.resolve(cwd, 'package.json')),
      lockFingerprint: [
        fileFingerprint(path.resolve(cwd, 'package-lock.json')),
        fileFingerprint(path.resolve(cwd, 'npm-shrinkwrap.json')),
        fileFingerprint(path.resolve(cwd, 'yarn.lock')),
        fileFingerprint(path.resolve(cwd, 'pnpm-lock.yaml')),
      ],
    })
  );
}
