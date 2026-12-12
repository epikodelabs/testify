import fs from 'node:fs';
import path from 'node:path';
import { norm } from './utils';

let logFilePath: string | null = null;

const LOG_HEADER = '# Testify log\n\n';

/**
 * Route preparation diagnostics to a per-run log file. Passing null detaches
 * the log so later runs and callers fall back to terminal output.
 */
export function configurePreparationLog(filePath: string | null): void {
  if (!filePath) {
    logFilePath = null;
    return;
  }

  logFilePath = path.resolve(filePath);

  try {
    fs.mkdirSync(path.dirname(logFilePath), { recursive: true });
    fs.writeFileSync(logFilePath, LOG_HEADER, 'utf8');
  } catch (error) {
    // Logging is diagnostic: never let an unwritable path fail the run.
    logFilePath = null;
  }
}

export function hasPreparationLog(): boolean {
  return logFilePath !== null;
}

export function getPreparationLogDisplayPath(): string | null {
  if (!logFilePath) return null;
  return norm(path.relative(process.cwd(), logFilePath)) || logFilePath;
}

/** Record a full preparation warning; only the headline is shown in-terminal. */
export function appendPreparationWarning(message: string, hint?: string): void {
  if (!logFilePath) return;
  appendSection('WARNING', hint ? `${message}\nHint: ${hint}` : message);
}

/** Record supporting details (skipped specs, exclusion lists) for the log. */
export function appendPreparationDetails(
  title: string,
  lines: readonly string[]
): void {
  if (!logFilePath) return;
  appendSection(title, lines.join('\n'));
}

function appendSection(title: string, body: string): void {
  if (!logFilePath) return;

  try {
    fs.appendFileSync(
      logFilePath,
      `[${new Date().toISOString()}] ${title}\n${body}\n\n`,
      'utf8'
    );
  } catch (error) {
    // Logging is diagnostic: never let an unwritable path fail the run.
  }
}
