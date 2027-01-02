import * as fs from 'node:fs';
import * as path from 'node:path';
import { createRequire, registerHooks, setSourceMapsSupport } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { transformSync } from 'rolldown/utils';

const RELATIVE_SPECIFIER_RE = /^\.{1,2}(?:[\\/]|$)/;
const TYPESCRIPT_FILE_RE = /\.(?:[cm]?ts|tsx|jsx)$/i;
const DECLARATION_FILE_RE = /\.d\.[cm]?ts$/i;
const OX_RUNTIME_PREFIX = '@oxc-project/runtime/';
const runtimeRequire = createRequire(import.meta.url);

export const RELATIVE_IMPORT_EXTENSIONS = [
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
] as const;

interface TsconfigRule {
  pattern: string;
  prefix: string;
  suffix: string;
  wildcard: boolean;
  targets: string[];
}

interface ResolvedTsconfig {
  baseUrl: string | null;
  pathsBaseDir: string;
  rules: TsconfigRule[];
}

interface RawTsconfig {
  baseUrl: string | null;
  pathsBaseDir: string;
  paths: Record<string, string[]> | null;
}

export interface NodeTypeScriptRuntimeOptions {
  /** Use the nearest tsconfig.json when omitted. */
  tsconfig?: string | null;
}

const tsconfigByPath = new Map<string, ResolvedTsconfig | null>();
const nearestTsconfigByDir = new Map<string, string | null>();
const rawTsconfigByPath = new Map<string, RawTsconfig | null>();

function isFile(filePath: string): boolean {
  return fs.statSync(filePath, { throwIfNoEntry: false })?.isFile() ?? false;
}

function isDirectory(filePath: string): boolean {
  return fs.statSync(filePath, { throwIfNoEntry: false })?.isDirectory() ?? false;
}

function hasUrlSuffix(specifier: string): boolean {
  return specifier.includes('?') || specifier.includes('#');
}

const TS_IMPORTER_EXTENSION_REWRITES: Record<string, string[]> = {
  '.js': ['.ts', '.tsx'],
  '.jsx': ['.tsx'],
  '.mjs': ['.mts'],
  '.cjs': ['.cts'],
};

function resolveTsImporterExtensionRewrite(candidate: string): string | null {
  const extension = path.extname(candidate).toLowerCase();
  const rewrites = TS_IMPORTER_EXTENSION_REWRITES[extension];
  if (!rewrites) return null;
  const stem = candidate.slice(0, candidate.length - extension.length);
  for (const replacement of rewrites) {
    const rewritten = `${stem}${replacement}`;
    if (isFile(rewritten)) return rewritten;
  }
  return null;
}

/**
 * Resolve a local relative specifier using the same conveniences developers
 * typically get from TypeScript/Vite-style bundler resolution.
 */
export function resolveRelativePath(
  specifier: string,
  parentFile: string | undefined,
): string | null {
  if (!RELATIVE_SPECIFIER_RE.test(specifier)) return null;
  if (!parentFile) return null;
  if (hasUrlSuffix(specifier)) return null;

  const candidate = path.resolve(path.dirname(parentFile), specifier);

  if (isFile(candidate)) {
    return candidate;
  }

  if (path.extname(candidate) === '') {
    for (const extension of RELATIVE_IMPORT_EXTENSIONS) {
      const filePath = `${candidate}${extension}`;
      if (isFile(filePath)) {
        return filePath;
      }
    }
  } else if (/\.(?:ts|tsx|mts|cts)$/i.test(parentFile)) {
    const rewritten = resolveTsImporterExtensionRewrite(candidate);
    if (rewritten) return rewritten;
  }

  if (isDirectory(candidate)) {
    for (const extension of RELATIVE_IMPORT_EXTENSIONS) {
      const indexPath = path.join(candidate, `index${extension}`);
      if (isFile(indexPath)) {
        return indexPath;
      }
    }
  }

  return null;
}

/**
 * ESM-facing helper retained as a public/testing seam.
 */
export function resolveRelativeImport(
  specifier: string,
  parentURL?: string,
): string | null {
  if (!parentURL?.startsWith('file:')) return null;

  const resolved = resolveRelativePath(
    specifier,
    fileURLToPath(parentURL),
  );

  return resolved ? pathToFileURL(resolved).href : null;
}

function parseJsonc(source: string): any {
  let output = '';
  let quote: string | null = null;
  let escaped = false;

  for (let index = 0; index < source.length; index++) {
    const char = source[index];

    if (quote) {
      output += char;
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === quote) {
        quote = null;
      }
      continue;
    }

    if (char === '"') {
      quote = char;
      output += char;
      continue;
    }

    if (char === '/' && source[index + 1] === '/') {
      index += 1;
      while (index + 1 < source.length && source[index + 1] !== '\n') {
        index += 1;
      }
      continue;
    }

    if (char === '/' && source[index + 1] === '*') {
      index += 2;
      while (
        index + 1 < source.length &&
        !(source[index] === '*' && source[index + 1] === '/')
      ) {
        index += 1;
      }
      index += 1;
      continue;
    }

    output += char;
  }

  return JSON.parse(output.replace(/,\s*([}\]])/g, '$1'));
}

function normalizePaths(value: unknown): Record<string, string[]> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const paths: Record<string, string[]> = {};
  for (const [key, targets] of Object.entries(value)) {
    if (!Array.isArray(targets)) continue;
    const stringTargets = targets.filter(
      (target): target is string => typeof target === 'string',
    );
    if (stringTargets.length > 0) paths[key] = stringTargets;
  }
  return Object.keys(paths).length > 0 ? paths : null;
}

function resolveExtendsPath(configPath: string, extendsValue: string): string | null {
  if (!extendsValue.startsWith('.') && !path.isAbsolute(extendsValue)) {
    return null;
  }
  const configDir = path.dirname(configPath);
  let candidate = path.resolve(configDir, extendsValue);
  if (isFile(candidate)) return candidate;
  if (!candidate.toLowerCase().endsWith('.json')) {
    if (isFile(`${candidate}.json`)) return `${candidate}.json`;
  }
  if (isDirectory(candidate)) {
    const nested = path.join(candidate, 'tsconfig.json');
    if (isFile(nested)) return nested;
  }
  return null;
}

function loadRawTsconfig(
  configPath: string,
  seen = new Set<string>(),
): RawTsconfig | null {
  const normalizedPath = path.resolve(configPath);
  if (seen.has(normalizedPath)) return null;
  if (rawTsconfigByPath.has(normalizedPath)) {
    return rawTsconfigByPath.get(normalizedPath) ?? null;
  }

  seen.add(normalizedPath);
  let parsed: any;
  try {
    parsed = parseJsonc(fs.readFileSync(normalizedPath, 'utf8'));
  } catch (error) {
    void error;
    rawTsconfigByPath.set(normalizedPath, null);
    return null;
  }

  if (!parsed || typeof parsed !== 'object') {
    rawTsconfigByPath.set(normalizedPath, null);
    return null;
  }

  let base: RawTsconfig | null = null;
  if (typeof parsed.extends === 'string') {
    const extendsPath = resolveExtendsPath(normalizedPath, parsed.extends);
    if (extendsPath) base = loadRawTsconfig(extendsPath, seen);
  }

  const ownOptions =
    parsed.compilerOptions &&
    typeof parsed.compilerOptions === 'object' &&
    !Array.isArray(parsed.compilerOptions)
      ? parsed.compilerOptions
      : {};
  const ownBaseUrl =
    typeof ownOptions.baseUrl === 'string'
      ? path.resolve(path.dirname(normalizedPath), ownOptions.baseUrl)
      : null;
  const baseUrl = ownBaseUrl ?? base?.baseUrl ?? null;
  const ownPaths = normalizePaths(ownOptions.paths);
  const configDir = path.dirname(normalizedPath);

  const result: RawTsconfig = {
    baseUrl,
    pathsBaseDir: ownPaths
      ? ownBaseUrl ?? baseUrl ?? configDir
      : ownBaseUrl ?? base?.pathsBaseDir ?? baseUrl ?? configDir,
    paths: ownPaths ?? base?.paths ?? null,
  };

  rawTsconfigByPath.set(normalizedPath, result);
  return result;
}

function createRules(paths: Record<string, string[]> | null): TsconfigRule[] {
  if (!paths) return [];
  return Object.entries(paths)
    .map(([pattern, targets]) => {
      const star = pattern.indexOf('*');
      if (star === -1) {
        return {
          pattern,
          prefix: pattern,
          suffix: '',
          wildcard: false,
          targets,
        };
      }
      return {
        pattern,
        prefix: pattern.slice(0, star),
        suffix: pattern.slice(star + 1),
        wildcard: true,
        targets,
      };
    })
    .sort(
      (left, right) =>
        right.prefix.length - left.prefix.length ||
        right.suffix.length - left.suffix.length,
    );
}

function loadResolvedTsconfig(configPath: string): ResolvedTsconfig | null {
  const normalizedPath = path.resolve(configPath);
  if (tsconfigByPath.has(normalizedPath)) {
    return tsconfigByPath.get(normalizedPath) ?? null;
  }
  const raw = loadRawTsconfig(normalizedPath);
  if (!raw) {
    tsconfigByPath.set(normalizedPath, null);
    return null;
  }
  const resolved: ResolvedTsconfig = {
    baseUrl: raw.baseUrl,
    pathsBaseDir: raw.pathsBaseDir,
    rules: createRules(raw.paths),
  };
  tsconfigByPath.set(normalizedPath, resolved);
  return resolved;
}

function findNearestTsconfig(startDir: string): string | null {
  let current = path.resolve(startDir);
  while (true) {
    const cached = nearestTsconfigByDir.get(current);
    if (cached !== undefined) return cached;
    const candidate = path.join(current, 'tsconfig.json');
    if (isFile(candidate)) {
      nearestTsconfigByDir.set(current, candidate);
      return candidate;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      nearestTsconfigByDir.set(current, null);
      return null;
    }
    current = parent;
  }
}

function resolveFileCandidate(candidate: string): string | null {
  if (isFile(candidate)) return candidate;
  if (path.extname(candidate) === '') {
    for (const extension of RELATIVE_IMPORT_EXTENSIONS) {
      const filePath = `${candidate}${extension}`;
      if (isFile(filePath)) return filePath;
    }
  } else {
    const rewritten = resolveTsImporterExtensionRewrite(candidate);
    if (rewritten) return rewritten;
  }
  if (isDirectory(candidate)) {
    for (const extension of RELATIVE_IMPORT_EXTENSIONS) {
      const indexPath = path.join(candidate, `index${extension}`);
      if (isFile(indexPath)) return indexPath;
    }
  }
  return null;
}

/**
 * Resolve a tsconfig `paths`/`baseUrl` import to an absolute file path.
 */
export function resolveTypeScriptAlias(
  specifier: string,
  importerPath: string,
  tsconfigPath?: string | null,
): string | null {
  if (
    !specifier ||
    specifier.startsWith('.') ||
    specifier.startsWith('/') ||
    specifier.startsWith('node:') ||
    specifier.startsWith('\0') ||
    path.isAbsolute(specifier) ||
    hasUrlSuffix(specifier)
  ) {
    return null;
  }

  const configPath =
    tsconfigPath && isFile(tsconfigPath)
      ? path.resolve(tsconfigPath)
      : findNearestTsconfig(path.dirname(importerPath));
  if (!configPath) return null;

  const tsconfig = loadResolvedTsconfig(configPath);
  if (!tsconfig) return null;

  for (const rule of tsconfig.rules) {
    if (rule.wildcard) {
      if (
        !specifier.startsWith(rule.prefix) ||
        !specifier.endsWith(rule.suffix) ||
        specifier.length < rule.prefix.length + rule.suffix.length
      ) {
        continue;
      }
    } else if (specifier !== rule.pattern) {
      continue;
    }

    const matched = rule.wildcard
      ? specifier.slice(
          rule.prefix.length,
          specifier.length - rule.suffix.length,
        )
      : '';
    for (const target of rule.targets) {
      const starIndex = target.indexOf('*');
      const substituted =
        starIndex === -1
          ? target
          : `${target.slice(0, starIndex)}${matched}${target.slice(starIndex + 1)}`;
      const resolved = resolveFileCandidate(
        path.resolve(tsconfig.pathsBaseDir, substituted),
      );
      if (resolved) return resolved;
    }
  }

  if (tsconfig.baseUrl) {
    const resolved = resolveFileCandidate(
      path.resolve(tsconfig.baseUrl, specifier),
    );
    if (resolved) return resolved;
  }

  return null;
}

let resolvingRuntimeHelper = false;

function resolveRuntimeHelper(specifier: string): string | null {
  if (resolvingRuntimeHelper || !specifier.startsWith(OX_RUNTIME_PREFIX)) {
    return null;
  }
  resolvingRuntimeHelper = true;
  try {
    return runtimeRequire.resolve(specifier);
  } catch (error) {
    void error;
    return null;
  } finally {
    resolvingRuntimeHelper = false;
  }
}

function languageForFile(filePath: string): 'ts' | 'tsx' | 'jsx' | 'js' {
  const extension = path.extname(filePath).toLowerCase();
  if (extension === '.tsx') return 'tsx';
  if (extension === '.jsx') return 'jsx';
  if (extension === '.ts' || extension === '.mts' || extension === '.cts') {
    return 'ts';
  }
  return 'js';
}

export function transformTypeScriptSource(
  filePath: string,
  source: string,
  options: { tsconfig?: string | null; contextFormat?: string | null } = {},
): { code: string; format: 'module' | 'commonjs' } {
  const configPath =
    options.tsconfig && isFile(options.tsconfig)
      ? path.resolve(options.tsconfig)
      : findNearestTsconfig(path.dirname(filePath));
  const result = transformSync(filePath, source, {
    lang: languageForFile(filePath),
    sourcemap: true,
    decorator: { lower: true },
    target: 'es2022',
    tsconfig: configPath ?? false,
  });

  if (result.errors.length > 0) {
    const details = result.errors
      .map((error: { message?: string }) => error.message ?? String(error))
      .join('\n');
    throw new Error(`Failed to transform ${filePath}:\n${details}`);
  }

  let code = result.code;
  if (result.map) {
    const encodedMap = Buffer.from(JSON.stringify(result.map)).toString(
      'base64',
    );
    code += `\n//# sourceMappingURL=data:application/json;base64,${encodedMap}`;
  }

  const extension = path.extname(filePath).toLowerCase();
  const hasEsmSyntax =
    /(^|\n)\s*(?:import\b(?!\s*\()|export\b)/m.test(result.code);
  const commonJsContext =
    extension === '.cts' ||
    options.contextFormat === 'commonjs' ||
    options.contextFormat === 'commonjs-typescript';
  const format: 'module' | 'commonjs' =
    commonJsContext && !hasEsmSyntax ? 'commonjs' : 'module';
  return { code, format };
}

function isTypeScriptFile(filePath: string): boolean {
  return (
    TYPESCRIPT_FILE_RE.test(filePath) && !DECLARATION_FILE_RE.test(filePath)
  );
}

export function registerNodeTypeScriptRuntime(
  options: NodeTypeScriptRuntimeOptions = {},
): () => void {
  const configuredTsconfig =
    options.tsconfig && isFile(options.tsconfig)
      ? path.resolve(options.tsconfig)
      : null;

  if (typeof setSourceMapsSupport === 'function') {
    setSourceMapsSupport(true);
  } else {
    (process as any).setSourceMapsEnabled?.(true);
  }

  const registration = registerHooks({
    resolve(specifier, context, nextResolve) {
      const runtimeHelper = resolveRuntimeHelper(specifier);
      if (runtimeHelper) {
        return {
          url: pathToFileURL(runtimeHelper).href,
          shortCircuit: true,
        };
      }

      const parentFile = context.parentURL?.startsWith('file:')
        ? fileURLToPath(context.parentURL)
        : undefined;
      if (parentFile) {
        const relative = resolveRelativePath(specifier, parentFile);
        if (relative) {
          return {
            url: pathToFileURL(relative).href,
            shortCircuit: true,
          };
        }

        const alias = resolveTypeScriptAlias(
          specifier,
          parentFile,
          configuredTsconfig,
        );
        if (alias) {
          return {
            url: pathToFileURL(alias).href,
            shortCircuit: true,
          };
        }
      }

      return nextResolve(specifier, context);
    },

    load(url, context, nextLoad) {
      if (!url.startsWith('file:')) return nextLoad(url, context);

      let filePath: string;
      try {
        filePath = fileURLToPath(url);
      } catch (error) {
        void error;
        return nextLoad(url, context);
      }
      if (!isTypeScriptFile(filePath)) return nextLoad(url, context);

      const source = fs.readFileSync(filePath, 'utf8');
      const transformed = transformTypeScriptSource(filePath, source, {
        tsconfig: configuredTsconfig,
        contextFormat: context.format,
      });
      return {
        format: transformed.format,
        source: transformed.code,
        shortCircuit: true,
      };
    },
  }) as { deregister?: () => void } | undefined;

  return () => {
    registration?.deregister?.();
  };
}
