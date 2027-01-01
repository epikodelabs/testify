import { parseSync, Visitor } from 'vite';

export interface SourceInspection {
  /** Static import/export/require/dynamic-import specifiers. */
  specifiers: Set<string>;
  /** A dynamic import or glob whose targets cannot be resolved statically. */
  hasUnresolvedDynamicImport: boolean;
  /** Raw use of Node-only globals before the env.spec exemption is applied. */
  nodeGlobals: boolean;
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

/**
 * Parse a source file once for both dependency tracking and browser
 * compatibility inspection. Callers handle read/parse failures according to
 * their own behavior (dependency tracking is conservative, discovery throws).
 */
export function inspectSource(filePath: string, source: string): SourceInspection {
  const specifiers = new Set<string>();
  let hasUnresolvedDynamicImport = false;
  let nodeGlobals = false;

  const { program } = parseSync(filePath, source, {
    sourceType: 'unambiguous',
    preserveParens: false,
  });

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
        return;
      }
      if (callee?.type === 'Identifier' && callee.name === 'Buffer') {
        nodeGlobals = true;
      }
    },
    MemberExpression(node: any) {
      if (
        node.object?.type === 'Identifier' &&
        (node.object.name === 'process' || node.object.name === 'Buffer')
      ) {
        nodeGlobals = true;
      }
    },
    Identifier(node: any) {
      if (node.name === '__dirname' || node.name === '__filename') {
        nodeGlobals = true;
      }
    },
  });
  visitor.visit(program);

  return { specifiers, hasUnresolvedDynamicImport, nodeGlobals };
}
