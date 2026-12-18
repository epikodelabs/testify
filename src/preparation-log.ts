import fs from 'node:fs';
import path from 'node:path';
import { ANSI_FULL_REGEX, norm } from './utils';

let logFilePath: string | null = null;
let hasEntries = false;

const LOG_HEADER = '# Testify log\n\n';

export function createPreparationLogFileName(date = new Date()): string {
  const pad = (value: number, length = 2) => String(value).padStart(length, '0');
  const stamp = [
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    `${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}-${pad(date.getMilliseconds(), 3)}`,
  ].join('_');
  return `testify-${stamp}.log`;
}

/**
 * Route preparation diagnostics to a per-run log file. Passing null detaches
 * the log so later runs and callers fall back to terminal output.
 */
export function configurePreparationLog(filePath: string | null): void {
  hasEntries = false;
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

export function getPreparationLogFilePath(): string | null {
  return logFilePath;
}

export function hasPreparationLogEntries(): boolean {
  return logFilePath !== null && hasEntries;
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
  if (!logFilePath || lines.length === 0) return;
  appendSection(title, lines.join('\n'));
}

/** Record raw detail text (e.g. suppressed console output) without terminal styling. */
export function appendLogText(title: string, text: string): void {
  if (!logFilePath || !text) return;
  const lines = text
    .replace(ANSI_FULL_REGEX, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((line) => line.length > 0);
  if (lines.length > 0) appendSection(title, lines.join('\n'));
}

function appendSection(title: string, body: string): void {
  if (!logFilePath) return;

  try {
    fs.appendFileSync(
      logFilePath,
      `[${new Date().toISOString()}] ${title}\n${body}\n\n`,
      'utf8'
    );
    hasEntries = true;
  } catch (error) {
    // Logging is diagnostic: never let an unwritable path fail the run.
  }
}
