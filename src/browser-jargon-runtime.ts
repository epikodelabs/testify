import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const jargonRequire = createRequire(import.meta.url);
let cachedSource: string | null = null;

/**
 * Inline the dependency-free Jargon codec into generated browser pages so
 * the classic browser runtime can encode/decode binary WebSocket frames
 * without a module loader.
 */
export function getBrowserJargonRuntimeSource(): string {
  if (cachedSource !== null) return cachedSource;

  const packagePath = jargonRequire.resolve('@epikodelabs/jargon/package.json');
  const source = fs
    .readFileSync(path.join(path.dirname(packagePath), 'index.js'), 'utf8')
    .replace(/\bexport\s*\{[\s\S]*?\};?\s*$/, '');

  cachedSource = `const Jargon = (function() {\n${source}\nreturn { encode, decode };\n})();`;
  return cachedSource;
}
