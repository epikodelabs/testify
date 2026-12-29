import fs from 'node:fs';
import path from 'node:path';
import { ANSI_FULL_REGEX, norm } from './utils';

interface PreparationLogEntry {
  timestamp: string;
  title: string;
  data: string | Record<string, unknown>;
}

interface PreparationLogDocument {
  version: number;
  startedAt: string | null;
  entries: PreparationLogEntry[];
}

const LOG_VERSION = 1;

let logFilePath: string | null = null;
let logStartedAt: string | null = null;
let logEntries: PreparationLogEntry[] = [];
let hasEntries = false;

export function createPreparationLogFileName(date = new Date()): string {
  const pad = (value: number, length = 2) => String(value).padStart(length, '0');
  const stamp = [
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    `${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}-${pad(date.getMilliseconds(), 3)}`,
  ].join('_');
  return `testify-${stamp}.json`;
}

function serializeLog(entries: readonly PreparationLogEntry[]): string {
  const document: PreparationLogDocument = {
    version: LOG_VERSION,
    startedAt: logStartedAt,
    entries: [...entries],
  };
  return `${JSON.stringify(document, null, 2)}\n`;
}

/**
 * Route preparation diagnostics to a per-run JSON log file. Passing null
 * detaches the log so later runs and callers fall back to terminal output.
 */
export function configurePreparationLog(filePath: string | null): void {
  hasEntries = false;
  logEntries = [];
  logStartedAt = null;
  if (!filePath) {
    logFilePath = null;
    return;
  }

  logFilePath = path.resolve(filePath);
  logStartedAt = new Date().toISOString();

  try {
    fs.mkdirSync(path.dirname(logFilePath), { recursive: true });
    fs.writeFileSync(logFilePath, serializeLog(logEntries), 'utf8');
  } catch (error) {
    // Logging is diagnostic: never let an unwritable path fail the run.
    logFilePath = null;
    logStartedAt = null;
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

/** Record a structured JSON section for the log. */
export function appendPreparationData(
  title: string,
  data: Record<string, unknown>
): void {
  if (!logFilePath) return;
  appendEntry(title, data);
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
  appendEntry(title, body);
}

function appendEntry(title: string, data: string | Record<string, unknown>): void {
  if (!logFilePath) return;

  const entry: PreparationLogEntry = {
    timestamp: new Date().toISOString(),
    title,
    data,
  };
  const nextEntries = [...logEntries, entry];

  try {
    fs.writeFileSync(logFilePath, serializeLog(nextEntries), 'utf8');
    logEntries = nextEntries;
    hasEntries = true;
  } catch (error) {
    // Logging is diagnostic: never let an unwritable path fail the run.
  }
}
