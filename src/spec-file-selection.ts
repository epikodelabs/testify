import path from 'node:path';
import { EXIT_CODES, ExitCodeError } from './exit-codes';
import { norm } from './utils';

export function findSpecFileMatches(files: string[], selector: string, cwd = process.cwd()): string[] {
  const fold = (value: string) => process.platform === 'win32' ? value.toLowerCase() : value;
  const value = norm(selector.trim());
  const hasPath = value.includes('/') || path.isAbsolute(value);
  const requested = fold(hasPath ? norm(path.resolve(cwd, value)) : value);
  const candidate = (file: string) => fold(hasPath ? norm(path.resolve(cwd, file)) : path.posix.basename(norm(file)));
  const unique = [...new Set(files)].sort((a, b) => a.localeCompare(b));
  const exact = unique.filter(file => candidate(file) === requested);
  if (exact.length) return exact;
  const stem = (file: string) => file.replace(/\.(?:[cm]?[jt]sx?)$/i, '');
  const extensionless = unique.filter(file => stem(candidate(file)) === stem(requested));
  if (extensionless.length) return extensionless;
  // `--file myspec` selects `myspec.spec.ts` or `myspec.test.ts`: match the
  // stem before the conventional `.spec`/`.test` segment as a final fallback.
  const bareStem = (file: string) => stem(file).replace(/\.(?:spec|test)$/i, '');
  return unique.filter(file => bareStem(candidate(file)) === bareStem(requested));
}

export function resolveSpecFiles(files: string[], selector: string): string[] {
  const matches = findSpecFileMatches(files, selector);
  if (matches.length === 0) {
    throw new ExitCodeError(EXIT_CODES.INVALID_USAGE, `No spec file matches ${JSON.stringify(selector)}. Check the path relative to ${process.cwd()}.`);
  }
  return matches;
}
