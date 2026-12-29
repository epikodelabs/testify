import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parseSync, Visitor } from 'vite';
import { norm } from './utils';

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

function staticString(node: any): string | null {
  if (!node) return null;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (
    node.type === 'TemplateLiteral' &&
    Array.isArray(node.expressions) &&
    node.expressions.length === 0 &&
    node.quasis?.length === 1
  ) {
    return node.quasis[0].value?.cooked ?? node.quasis[0].value?.raw ?? null;
  }
  return null;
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
  const specifiers = new Set<string>();
  let hasUnresolvedDynamicImport = false;

  let source: string;
  try {
    source = fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    return { specifiers, hasUnresolvedDynamicImport: true };
  }

  const hash = createHash('sha256').update(source).digest('hex');
  const cached = parsedImportsCache.get(filePath);
  if (cached?.hash === hash) return cached.parsed;

  let program: any;
  try {
    ({ program } = parseSync(filePath, source, {
      sourceType: 'unambiguous',
      preserveParens: false,
    }));
  } catch (error) {
    return { specifiers, hasUnresolvedDynamicImport: true };
  }

  const addStatic = (node: any, dynamic: boolean) => {
    const value = staticString(node);
    if (value !== null) {
      specifiers.add(value);
    } else if (dynamic) {
      hasUnresolvedDynamicImport = true;
    }
  };

  const visitor = new Visitor({
    ImportDeclaration(node: any) {
      if (
        node.importKind !== 'type' &&
        (node.specifiers.length === 0 ||
          node.specifiers.some(
            (specifier: any) =>
              specifier.type !== 'ImportSpecifier' ||
              specifier.importKind !== 'type',
          ))
      ) {
        addStatic(node.source, false);
      }
    },
    ExportNamedDeclaration(node: any) {
      if (node.exportKind !== 'type') addStatic(node.source, false);
    },
    ExportAllDeclaration(node: any) {
      if (node.exportKind !== 'type') addStatic(node.source, false);
    },
    ImportExpression(node: any) {
      addStatic(node.source, true);
    },
    TSImportEqualsDeclaration(node: any) {
      if (
        node.importKind !== 'type' &&
        node.moduleReference?.type === 'TSExternalModuleReference'
      ) {
        addStatic(node.moduleReference.expression, false);
      }
    },
    CallExpression(node: any) {
      const callee = node.callee;
      if (
        callee?.type === 'MemberExpression' &&
        callee.object?.type === 'MetaProperty' &&
        callee.object.meta?.name === 'import' &&
        callee.object.property?.name === 'meta' &&
        callee.property?.type === 'Identifier' &&
        (callee.property.name === 'glob' || callee.property.name === 'globEager')
      ) {
        // Glob matches are expanded by Vite after parsing; we cannot see the
        // matched modules here, so depend conservatively on every input file.
        hasUnresolvedDynamicImport = true;
        return;
      }
      if (
        callee?.type === 'Identifier' &&
        callee.name === 'require' &&
        node.arguments?.length === 1
      ) {
        addStatic(node.arguments[0], true);
      }
    },
  });
  visitor.visit(program);

  const parsed = { specifiers, hasUnresolvedDynamicImport };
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
