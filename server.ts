import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createBrowserPage } from './src/browser-page';
import {
  getWatchPageHtml,
  getWatchPageStatusScript,
  getWatchPageStyles,
} from './src/browser-watch-page';
import {
  getTestRunPageHtml,
  getTestRunPageStyles,
} from './src/browser-test-run-page';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = __dirname;
const CACHE_DIR = path.join(ROOT_DIR, 'dist/.vite-jasmine-build');
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

function buildRainbowDivider(): string {
  const dots = ['#e63946', '#f77f00', '#fcbf49', '#2a9d8f', '#277da1', '#5e60ce', '#f15bb5']
    .map((c, idx) => `<circle cx="${372 + idx * 14}" cy="10" r="2.6" fill="${c}"/>`)
    .join('');
  return `<div class="mg-ornament-divider" aria-hidden="true">
  <svg viewBox="0 0 828 20" width="100%" height="20" preserveAspectRatio="xMidYMid meet">
    <line x1="0" y1="10" x2="352" y2="10" stroke="#e5e2da" stroke-width="1"/>
    ${dots}
    <line x1="476" y1="10" x2="828" y2="10" stroke="#e5e2da" stroke-width="1"/>
  </svg>
</div>`;
}

function buildRainbowCornerOrnament(className: string): string {
  const spectrum = ['#e63946', '#f77f00', '#fcbf49', '#2a9d8f', '#277da1', '#5e60ce', '#9b5de5', '#f15bb5'];
  const petals = spectrum
    .map(
      (c, i) =>
        `<path d="M0 -84 C16 -56 16 -26 0 -10 C-16 -26 -16 -56 0 -84 Z" fill="none" stroke="${c}" stroke-width="1.6" transform="rotate(${i * 45})"/>`,
    )
    .join('');
  const inner = spectrum
    .map(
      (c, i) =>
        `<path d="M0 -52 C9 -34 9 -18 0 -8 C-9 -18 -9 -34 0 -52 Z" fill="${c}" opacity="0.28" transform="rotate(${i * 45 + 22.5})"/>`,
    )
    .join('');
  return `<svg class="${className}" viewBox="-100 -100 200 200" aria-hidden="true">
  <circle r="92" fill="none" stroke="#fcbf49" stroke-width="0.9" stroke-dasharray="10 6" opacity="0.65"/>
  <circle r="70" fill="none" stroke="#2a9d8f" stroke-width="0.8" stroke-dasharray="6 5" opacity="0.5"/>
  ${inner}
  ${petals}
  <circle r="10" fill="none" stroke="#5e60ce" stroke-width="1.4" opacity="0.7"/>
  <circle r="3.5" fill="#e63946" opacity="0.7"/>
</svg>`;
}

function buildRainbowSprigOrnament(className: string): string {
  return `<svg class="${className}" viewBox="0 0 220 120" aria-hidden="true">
  <path d="M6 114 Q70 52 210 24" fill="none" stroke="#2a9d8f" stroke-width="1.8" opacity="0.55"/>
  <path d="M24 114 Q96 72 196 62" fill="none" stroke="#5e60ce" stroke-width="1.3" opacity="0.45"/>
  <path d="M58 76 C46 48 64 30 82 40 C86 58 74 72 58 76 Z" fill="#f77f00" opacity="0.34"/>
  <path d="M102 52 C96 24 118 10 134 24 C132 42 118 50 102 52 Z" fill="#e63946" opacity="0.32"/>
  <path d="M148 38 C148 16 170 8 182 22 C176 36 162 40 148 38 Z" fill="#277da1" opacity="0.34"/>
  <path d="M108 76 C126 60 148 68 144 86 C128 92 114 86 108 76 Z" fill="#fcbf49" opacity="0.42"/>
  <path d="M158 64 C178 52 198 64 190 80 C174 84 162 76 158 64 Z" fill="#f15bb5" opacity="0.32"/>
  <circle cx="42" cy="86" r="4.5" fill="#9b5de5" opacity="0.4"/>
  <circle cx="196" cy="26" r="3.5" fill="#fcbf49" opacity="0.55"/>
</svg>`;
}

const GOOGLE_FONTS_LINK =
  '<link rel="preconnect" href="https://fonts.googleapis.com">' +
  '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600&family=DM+Sans:wght@400;500&family=IBM+Plex+Mono:wght@400;500&display=swap">';

interface PackageManifest {
  name?: string;
  version?: string;
  description?: string;
}

interface RawExpectation {
  matcherName?: string;
  message?: string;
  stack?: string;
  passed?: boolean;
}

interface RawSpecResult {
  id?: string;
  description?: string;
  fullName?: string;
  status?: string;
  duration?: string;
  pendingReason?: string;
  passedExpectations?: RawExpectation[];
  failedExpectations?: RawExpectation[];
}

interface RawCacheFileEntry {
  duration?: string;
  result?: string;
  dependencies?: Record<string, string>;
  specResults?: RawSpecResult[];
}

interface RawResultCache {
  specs?: Record<string, RawCacheFileEntry>;
}

interface StructuredSpec {
  id: string;
  description: string;
  fullName: string;
  status: 'passed' | 'failed' | 'pending' | 'excluded';
  duration: string;
  durationMs: number;
  passedCount: number;
  failedCount: number;
  matchers: string[];
  pendingReason: string;
  failures: Array<{ message: string; stack: string; matcherName: string }>;
}

interface StructuredFileResult {
  file: string;
  result: string;
  duration: string;
  durationMs: number;
  dependencies: string[];
  passed: number;
  failed: number;
  pending: number;
  totalAssertions: number;
  specs: StructuredSpec[];
}

interface StructuredRunData {
  generatedAt: string | null;
  totalFiles: number;
  totalSpecs: number;
  passedSpecs: number;
  failedSpecs: number;
  pendingSpecs: number;
  totalAssertions: number;
  totalDurationMs: number;
  files: StructuredFileResult[];
}

interface RunState {
  running: boolean;
  lastExitCode: number | null;
  lastTarget: string | null;
  errorMessage: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  runCount: number;
  progress: number;
  phase: string;
}

const runState: RunState = {
  running: false,
  lastExitCode: null,
  lastTarget: null,
  errorMessage: null,
  startedAt: null,
  finishedAt: null,
  runCount: 0,
  progress: 0,
  phase: 'Idle',
};

let activeProcess: ChildProcess | null = null;
let cachedResults: StructuredRunData | null = null;
let stderrTail = '';
let stdoutLineBuf = '';

function readManifest(): PackageManifest {
  try {
    return JSON.parse(
      fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'),
    ) as PackageManifest;
  } catch {
    return {};
  }
}

function getFaviconDataUri(): string {
  const faviconPath = path.join(ROOT_DIR, 'assets/favicon.ico');
  if (!fs.existsSync(faviconPath)) return '';
  const base64 = fs.readFileSync(faviconPath).toString('base64');
  return `<link rel="icon" type="image/x-icon" href="data:image/x-icon;base64,${base64}">`;
}

function discoverSpecs(): string[] {
  const srcDir = path.join(ROOT_DIR, 'src');
  if (!fs.existsSync(srcDir)) return [];
  return fs
    .readdirSync(srcDir)
    .filter((entry) => /\.(spec|test)\.ts$/.test(entry))
    .sort((a, b) => a.localeCompare(b))
    .map((entry) => `src/${entry}`);
}

function parseDurationMs(value: string | undefined): number {
  if (!value) return 0;
  const trimmed = value.trim().toLowerCase();
  const msMatch = trimmed.match(/^([0-9.]+)\s*ms$/);
  if (msMatch) return Number(msMatch[1]) || 0;
  const sMatch = trimmed.match(/^([0-9.]+)\s*s$/);
  if (sMatch) return (Number(sMatch[1]) || 0) * 1000;
  return 0;
}

function normalizeStatus(status: string | undefined): StructuredSpec['status'] {
  if (status === 'passed') return 'passed';
  if (status === 'failed') return 'failed';
  if (status === 'pending') return 'pending';
  return 'excluded';
}

function loadStructuredResults(): StructuredRunData | null {
  if (!fs.existsSync(CACHE_DIR)) return null;
  let candidates: Array<{ file: string; mtimeMs: number }> = [];
  try {
    candidates = fs
      .readdirSync(CACHE_DIR)
      .filter((name) => name.startsWith('.testify-result-cache-') && name.endsWith('.json'))
      .map((name) => {
        const full = path.join(CACHE_DIR, name);
        return { file: full, mtimeMs: fs.statSync(full).mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
  } catch {
    return null;
  }
  if (candidates.length === 0) return null;

  const latest = candidates[0];
  let parsed: RawResultCache;
  try {
    parsed = JSON.parse(fs.readFileSync(latest.file, 'utf8')) as RawResultCache;
  } catch {
    return null;
  }

  const rawSpecs = parsed.specs ?? {};
  const files: StructuredFileResult[] = [];
  let totalSpecs = 0;
  let passedSpecs = 0;
  let failedSpecs = 0;
  let pendingSpecs = 0;
  let totalAssertions = 0;
  let totalDurationMs = 0;

  for (const [file, entry] of Object.entries(rawSpecs)) {
    const rawList = Array.isArray(entry.specResults) ? entry.specResults : [];
    const specs: StructuredSpec[] = [];
    let filePassed = 0;
    let fileFailed = 0;
    let filePending = 0;
    let fileAssertions = 0;

    for (const raw of rawList) {
      const status = normalizeStatus(raw.status);
      const passedExp = Array.isArray(raw.passedExpectations) ? raw.passedExpectations : [];
      const failedExp = Array.isArray(raw.failedExpectations) ? raw.failedExpectations : [];
      const matcherSet = new Set<string>();
      for (const exp of [...passedExp, ...failedExp]) {
        if (exp.matcherName) matcherSet.add(exp.matcherName);
      }
      const durationMs = parseDurationMs(raw.duration);

      if (status === 'passed') filePassed++;
      else if (status === 'failed') fileFailed++;
      else filePending++;

      fileAssertions += passedExp.length + failedExp.length;

      specs.push({
        id: String(raw.id ?? ''),
        description: String(raw.description ?? ''),
        fullName: String(raw.fullName ?? raw.description ?? ''),
        status,
        duration: String(raw.duration ?? '0ms'),
        durationMs,
        passedCount: passedExp.length,
        failedCount: failedExp.length,
        matchers: Array.from(matcherSet).slice(0, 6),
        pendingReason: String(raw.pendingReason ?? ''),
        failures: failedExp.map((f) => ({
          message: String(f.message ?? 'Assertion failed'),
          stack: String(f.stack ?? ''),
          matcherName: String(f.matcherName ?? ''),
        })),
      });
    }

    const durationMs = parseDurationMs(entry.duration) || specs.reduce((acc, s) => acc + s.durationMs, 0);
    totalSpecs += specs.length;
    passedSpecs += filePassed;
    failedSpecs += fileFailed;
    pendingSpecs += filePending;
    totalAssertions += fileAssertions;
    totalDurationMs += durationMs;

    files.push({
      file,
      result: entry.result ?? (fileFailed > 0 ? 'failed' : 'passed'),
      duration: String(entry.duration ?? `${Math.round(durationMs)}ms`),
      durationMs,
      dependencies: Object.keys(entry.dependencies ?? {}).sort((a, b) => a.localeCompare(b)),
      passed: filePassed,
      failed: fileFailed,
      pending: filePending,
      totalAssertions: fileAssertions,
      specs,
    });
  }

  files.sort((a, b) => {
    if (a.failed !== b.failed) return b.failed - a.failed;
    return a.file.localeCompare(b.file);
  });

  return {
    generatedAt: new Date(latest.mtimeMs).toISOString(),
    totalFiles: files.length,
    totalSpecs,
    passedSpecs,
    failedSpecs,
    pendingSpecs,
    totalAssertions,
    totalDurationMs: Math.round(totalDurationMs),
    files,
  };
}

function getFilteredResults(filterFile?: string | null): StructuredRunData | null {
  const data = cachedResults ?? loadStructuredResults();
  if (!data) return null;
  if (!filterFile || filterFile === 'all specs') return data;

  const matched = data.files.filter((f) => f.file === filterFile);
  let totalSpecs = 0;
  let passedSpecs = 0;
  let failedSpecs = 0;
  let pendingSpecs = 0;
  let totalAssertions = 0;
  let totalDurationMs = 0;
  for (const f of matched) {
    totalSpecs += f.specs.length;
    passedSpecs += f.passed;
    failedSpecs += f.failed;
    pendingSpecs += f.pending;
    totalAssertions += f.totalAssertions;
    totalDurationMs += f.durationMs;
  }

  return {
    generatedAt: data.generatedAt,
    totalFiles: matched.length,
    totalSpecs,
    passedSpecs,
    failedSpecs,
    pendingSpecs,
    totalAssertions,
    totalDurationMs: Math.round(totalDurationMs),
    files: matched,
  };
}

function getMinimalPageStyles(): string {
  return `${getWatchPageStyles()}
<style>
*, *::before, *::after {
  box-sizing: border-box;
}
body {
  display: block;
  margin: 0;
  padding: 0;
  min-height: 100vh;
  background: var(--tf-canvas);
  color: var(--tf-ink);
  font-family: var(--tf-font-sans);
}
.mg-ornament-divider {
  width: 100%;
  margin: 28px 0 6px;
}
.mg-topbar {
  max-width: 960px;
  margin: 0 auto;
  padding: 32px 28px 0;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 24px;
}
.mg-brand {
  font-family: var(--tf-font-serif);
  font-size: 22px;
  font-weight: 500;
  letter-spacing: -0.01em;
  color: var(--tf-ink);
  text-decoration: none;
  white-space: nowrap;
  flex-shrink: 0;
}
.mg-topbar__meta {
  font-family: var(--tf-font-mono);
  font-size: 12px;
  color: var(--tf-ink-muted);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.mg-select:focus-visible,
.mg-ghost-btn:focus-visible,
.mg-filter-btn:focus-visible,
.mg-file-row__btn:focus-visible {
  outline: 1.5px solid var(--tf-green);
  outline-offset: 3px;
}
.mg-main {
  position: relative;
  max-width: 960px;
  margin: 0 auto;
  padding: 36px 28px 72px;
  overflow: hidden;
}
.mg-main > *:not(.mg-ornament-corner):not(.mg-ornament-sprig) {
  position: relative;
  z-index: 1;
}
.mg-ornament-corner {
  position: absolute;
  top: -42px;
  right: -46px;
  width: 260px;
  height: 260px;
  opacity: 0.56;
  transform: rotate(-14deg);
  pointer-events: none;
  z-index: 0;
}
.mg-ornament-sprig {
  position: absolute;
  bottom: 14px;
  left: -18px;
  width: 250px;
  height: 136px;
  opacity: 0.78;
  transform: rotate(4deg);
  pointer-events: none;
  z-index: 0;
}
.mg-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  padding-bottom: 24px;
  border-bottom: 1px solid var(--tf-rule);
}
.mg-eyebrow {
  margin: 0 0 2px;
  color: var(--tf-ink-muted);
  font-size: 12.5px;
  letter-spacing: 0.02em;
}
.mg-title {
  margin: 0;
  font-family: var(--tf-font-serif);
  font-size: 42px;
  font-weight: 500;
  line-height: 1.06;
  letter-spacing: -0.015em;
  color: var(--tf-ink);
  text-wrap: balance;
}
.mg-cadence {
  display: flex;
  align-items: baseline;
  gap: 28px;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}
.mg-figure {
  text-align: right;
}
.mg-figure__num {
  margin: 0;
  font-family: var(--tf-font-serif);
  font-size: 32px;
  font-weight: 500;
  line-height: 1;
  color: var(--tf-ink);
}
.mg-figure__num[data-tone="passed"] {
  color: var(--tf-green);
}
.mg-figure__num[data-tone="failed"] {
  color: var(--tf-red);
}
.mg-figure__num[data-tone="running"] {
  color: var(--tf-amber);
}
.mg-figure__label {
  margin: 5px 0 0;
  font-size: 12px;
  color: var(--tf-ink-muted);
}

/* === Light Madrigal Suite Score + Jasmine Mandala Spinner === */
.mg-score-section {
  padding: 28px 0 22px;
  border-bottom: 1px solid var(--tf-rule);
}
.mg-score-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
}
.mg-score-title-wrap {
  display: flex;
  align-items: center;
  gap: 12px;
}
.mg-mandala {
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  display: block;
}
.mg-mandala__outer,
.mg-mandala__inner {
  transform-box: fill-box;
  transform-origin: center;
}
.mg-mandala__outer {
  animation: mg-mandala-spin 26s linear infinite;
}
.mg-mandala__inner {
  animation: mg-mandala-spin-rev 19s linear infinite;
}
.mg-mandala[data-state="running"] .mg-mandala__outer {
  animation-duration: 5.5s;
}
.mg-mandala[data-state="running"] .mg-mandala__inner {
  animation-duration: 4s;
}
.mg-mandala[data-state="failed"] .mg-mandala__outer,
.mg-mandala[data-state="failed"] .mg-mandala__inner {
  animation-play-state: paused;
}
.mg-mandala__petal-outer {
  stroke: var(--tf-green);
  transition: stroke 240ms cubic-bezier(0.16, 1, 0.3, 1);
}
.mg-mandala__petal-inner,
.mg-mandala__core {
  fill: var(--tf-green);
  transition: fill 240ms cubic-bezier(0.16, 1, 0.3, 1);
}
.mg-mandala[data-state="running"] .mg-mandala__petal-outer {
  stroke: var(--tf-amber);
}
.mg-mandala[data-state="running"] .mg-mandala__petal-inner,
.mg-mandala[data-state="running"] .mg-mandala__core {
  fill: var(--tf-amber);
}
.mg-mandala[data-state="failed"] .mg-mandala__petal-outer {
  stroke: var(--tf-red);
}
.mg-mandala[data-state="failed"] .mg-mandala__petal-inner,
.mg-mandala[data-state="failed"] .mg-mandala__core {
  fill: var(--tf-red);
}
.mg-mandala--rainbow .mg-mandala__petal-inner {
  fill: unset;
}
.mg-mandala--rainbow[data-state="failed"] .mg-mandala__core {
  fill: var(--tf-red);
}
.mg-mandala--rainbow[data-state="running"] .mg-mandala__core {
  fill: var(--tf-amber);
}
.mg-mandala--rainbow[data-state="passed"] .mg-mandala__core {
  fill: var(--tf-green);
}
@keyframes mg-mandala-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
@keyframes mg-mandala-spin-rev {
  from { transform: rotate(360deg); }
  to { transform: rotate(0deg); }
}
.mg-score-title {
  margin: 0;
  font-family: var(--tf-font-serif);
  font-size: 22px;
  font-weight: 500;
  line-height: 1.1;
  color: var(--tf-ink);
}
.mg-score-sub {
  margin: 0;
  font-size: 12.5px;
  color: var(--tf-ink-muted);
  font-variant-numeric: tabular-nums;
}
.mg-score-canvas {
  position: relative;
  width: 100%;
  min-height: 128px;
  overflow: hidden;
}
.mg-score-svg {
  display: block;
  width: 100%;
  height: 128px;
}
.mg-note {
  cursor: pointer;
  transition: opacity 180ms cubic-bezier(0.16, 1, 0.3, 1);
}
.mg-note__stem {
  transform-box: fill-box;
  transform-origin: center bottom;
}
.mg-note__stem--bloom {
  animation: mg-stem-bloom 420ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
.mg-note--running {
  animation: mg-staff-breathe 1.6s ease-in-out infinite;
}
.mg-playhead {
  transition: opacity 220ms cubic-bezier(0.16, 1, 0.3, 1);
  pointer-events: none;
}
.mg-progress-rail {
  width: 100%;
  height: 2px;
  margin-top: 6px;
  background: var(--tf-rule);
  overflow: hidden;
}
.mg-progress-fill {
  width: 100%;
  height: 100%;
  background: linear-gradient(90deg, #e63946, #f77f00, #fcbf49, #2a9d8f, #277da1, #5e60ce, #c77dff);
  transform-origin: left center;
  transform: scaleX(0);
  transition: opacity 320ms cubic-bezier(0.16, 1, 0.3, 1);
}
.mg-progress-fill[data-tone="passed"] {
  background: linear-gradient(90deg, #2e5e4e, #2a9d8f, #48cae4, #5e60ce, #c77dff);
}
.mg-progress-fill[data-tone="failed"] {
  background: var(--tf-red);
}
@keyframes mg-stem-bloom {
  0% {
    opacity: 0.15;
    transform: scaleY(0.08);
  }
  100% {
    opacity: 0.9;
    transform: scaleY(1);
  }
}
@keyframes mg-staff-breathe {
  0%, 100% { opacity: 0.2; }
  50% { opacity: 0.65; }
}
.mg-score-caption {
  margin: 14px 0 0;
  min-height: 22px;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  font-size: 12.5px;
  color: var(--tf-ink-secondary);
  font-variant-numeric: tabular-nums;
}
.mg-score-caption__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mg-score-caption__meta {
  font-family: var(--tf-font-mono);
  font-size: 11.5px;
  color: var(--tf-ink-muted);
  flex-shrink: 0;
}

/* === Minimal Filter & File Selector === */
.mg-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 0;
  border-bottom: 1px solid var(--tf-rule);
}
.mg-filters {
  display: flex;
  align-items: center;
  gap: 18px;
}
.mg-filter-btn {
  border: 0;
  padding: 0;
  background: transparent;
  font-family: var(--tf-font-sans);
  font-size: 13px;
  color: var(--tf-ink-muted);
  cursor: pointer;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  transition: color 150ms cubic-bezier(0.16, 1, 0.3, 1);
}
.mg-filter-btn:hover {
  color: var(--tf-ink);
}
.mg-filter-btn[aria-pressed="true"] {
  color: var(--tf-ink);
  font-weight: 500;
  text-decoration: underline;
  text-underline-offset: 4px;
}
.mg-controls__right {
  display: flex;
  align-items: center;
  gap: 18px;
  min-width: 0;
}
.mg-select {
  max-width: 260px;
  min-width: 150px;
  padding: 4px 0;
  border: 0;
  border-bottom: 1px solid var(--tf-rule-strong);
  border-radius: 0;
  background: transparent;
  color: var(--tf-ink-secondary);
  font-family: var(--tf-font-mono);
  font-size: 12px;
  cursor: pointer;
}
.mg-select:hover {
  border-bottom-color: var(--tf-ink);
  color: var(--tf-ink);
}
.mg-ghost-btn {
  border: 0;
  padding: 4px 0;
  background: transparent;
  font-family: var(--tf-font-sans);
  font-size: 13px;
  font-weight: 500;
  color: var(--tf-ink);
  border-bottom: 1px solid var(--tf-rule-strong);
  cursor: pointer;
  white-space: nowrap;
  transition: color 150ms cubic-bezier(0.16, 1, 0.3, 1), border-color 150ms cubic-bezier(0.16, 1, 0.3, 1);
}
.mg-ghost-btn:hover:not(:disabled) {
  color: var(--tf-green);
  border-bottom-color: var(--tf-green);
}
.mg-ghost-btn:disabled {
  color: var(--tf-ink-muted);
  border-bottom-color: transparent;
  cursor: default;
}

/* === Suite Ledger === */
.mg-ledger {
  list-style: none;
  margin: 0;
  padding: 0;
}
.mg-file-item {
  border-bottom: 1px solid var(--tf-rule);
}
.mg-ledger-head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 128px 64px 58px;
  align-items: center;
  gap: 16px;
  padding: 10px 0 8px;
  border-bottom: 1px solid var(--tf-rule);
  font-size: 11.5px;
  color: var(--tf-ink-muted);
}
.mg-ledger-head__assertions {
  text-align: right;
  white-space: nowrap;
}
.mg-ledger-head__right {
  text-align: right;
  white-space: nowrap;
}
.mg-file-row__btn {
  width: 100%;
  border: 0;
  padding: 13px 0;
  background: transparent;
  color: inherit;
  font-family: inherit;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 128px 64px 58px;
  align-items: center;
  gap: 16px;
  text-align: left;
  cursor: pointer;
  transition: background-color 150ms cubic-bezier(0.16, 1, 0.3, 1);
}
.mg-file-row__btn:hover {
  background: rgba(229, 226, 218, 0.32);
}
.mg-file-row__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--tf-font-mono);
  font-size: 12.5px;
  color: var(--tf-ink);
}
.mg-file-row__name[data-failed="true"] {
  color: var(--tf-red);
}
.mg-file-row__assertions {
  text-align: right;
  font-family: var(--tf-font-mono);
  font-size: 12px;
  color: var(--tf-ink-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.mg-file-row__ratio {
  text-align: right;
  font-family: var(--tf-font-mono);
  font-size: 12px;
  color: var(--tf-ink-secondary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.mg-file-row__ratio[data-failed="true"] {
  color: var(--tf-red);
}
.mg-file-row__dur {
  text-align: right;
  font-family: var(--tf-font-mono);
  font-size: 12px;
  color: var(--tf-ink-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.mg-file-detail {
  padding: 4px 0 18px 20px;
}
.mg-spec-detail-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.mg-spec-detail {
  padding: 8px 0;
  border-top: 1px solid rgba(229, 226, 218, 0.65);
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 16px;
}
.mg-spec-detail:first-child {
  border-top: 0;
}
.mg-spec-detail__title {
  flex: 1 1 320px;
  min-width: 0;
  font-size: 13.5px;
  color: var(--tf-ink-secondary);
  line-height: 1.45;
}
.mg-spec-detail__title[data-status="failed"] {
  color: var(--tf-red);
}
.mg-spec-detail__meta {
  display: flex;
  align-items: baseline;
  gap: 12px;
  font-family: var(--tf-font-mono);
  font-size: 11.5px;
  color: var(--tf-ink-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.mg-spec-detail__status[data-status="passed"] {
  color: var(--tf-green);
}
.mg-spec-detail__status[data-status="failed"] {
  color: var(--tf-red);
}
.mg-spec-detail__status[data-status="pending"] {
  color: var(--tf-amber);
}
.mg-failure-msg {
  flex: 1 0 100%;
  margin: 4px 0 0;
  padding: 10px 0 0;
  border-top: 1px solid var(--tf-rule);
  font-family: var(--tf-font-mono);
  font-size: 12px;
  line-height: 1.55;
  color: var(--tf-red);
  white-space: pre-wrap;
  word-break: break-word;
}
.mg-deps {
  margin: 12px 0 0;
  font-family: var(--tf-font-mono);
  font-size: 11.5px;
  color: var(--tf-ink-muted);
}
.mg-empty {
  padding: 40px 0;
  color: var(--tf-ink-muted);
  font-size: 14px;
  line-height: 1.65;
}
.mg-error-note {
  margin: 16px 0 0;
  padding: 12px 0;
  border-top: 1px solid var(--tf-rule);
  border-bottom: 1px solid var(--tf-rule);
  color: var(--tf-red);
  font-size: 13.5px;
}
.mg-foot-row {
  margin-top: 32px;
  padding-top: 18px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 12.5px;
  color: var(--tf-ink-muted);
}
.mg-watch-wrap .testify-watch {
  width: 100%;
}
.mg-watch-states {
  margin-top: 32px;
  padding-top: 18px;
  border-top: 1px solid var(--tf-rule);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.mg-watch-states__list {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
}
.mg-state-link {
  border: 0;
  padding: 0;
  background: transparent;
  font-family: var(--tf-font-sans);
  font-size: 12.5px;
  color: var(--tf-ink-muted);
  cursor: pointer;
  transition: color 150ms cubic-bezier(0.16, 1, 0.3, 1);
}
.mg-state-link:hover {
  color: var(--tf-ink);
}
.mg-state-link[aria-pressed="true"] {
  color: var(--tf-ink);
  font-weight: 500;
  text-decoration: underline;
  text-underline-offset: 4px;
}
@media (max-width: 720px) {
  body {
    padding: 20px 14px 40px;
  }
  .mg-topbar {
    padding: 20px 20px 0;
  }
  .mg-main {
    padding: 24px 20px 44px;
  }
  .mg-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 18px;
  }
  .mg-cadence {
    gap: 20px;
  }
  .mg-figure {
    text-align: left;
  }
  .mg-title {
    font-size: 34px;
  }
  .mg-ledger-head {
    grid-template-columns: minmax(0, 1fr) 56px 52px;
    gap: 10px;
  }
  .mg-ledger-head__assertions {
    display: none;
  }
  .mg-file-row__btn {
    grid-template-columns: minmax(0, 1fr) 56px 52px;
    gap: 10px;
  }
  .mg-file-row__assertions {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation: none !important;
    transition: none !important;
  }
}
</style>`;
}

function getClientScript(): string {
  return `(() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const specSelect = document.getElementById('spec-select');
  const rerunBtn = document.getElementById('rerun-btn');
  const figPassed = document.getElementById('fig-passed');
  const figPassedLabel = document.getElementById('fig-passed-label');
  const figAssertions = document.getElementById('fig-assertions');
  const figDuration = document.getElementById('fig-duration');
  const scoreSub = document.getElementById('score-sub');
  const scoreSvg = document.getElementById('score-svg');
  const mandalaEl = document.getElementById('score-mandala');
  const progressFill = document.getElementById('progress-fill');
  const captionName = document.getElementById('caption-name');
  const captionMeta = document.getElementById('caption-meta');
  const errorBox = document.getElementById('error-box');
  const ledgerEl = document.getElementById('ledger');
  const filterBtns = Array.from(document.querySelectorAll('.mg-filter-btn'));

  let specs = [];
  let statusFilter = 'all';
  let selectedFile = '';
  let latestResults = null;
  let expandedFiles = new Set();
  let pollTimer = null;
  let elapsedTimer = null;
  let animFrame = null;
  let isRunning = false;
  let wasRunning = false;
  let hasAutoTriggered = false;
  let lastRenderedKey = '';
  let playheadGroup = null;
  let stemNodes = [];
  let activeStartedMs = 0;
  let visualProgress = 0;
  let targetProgress = 0;
  let lastPhaseLabel = 'Running specs';
  let lastAnimTs = 0;
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const COLORS = {
    passed: '#2e5e4e',
    failed: '#9b3a32',
    pending: '#966820',
    excluded: '#b7b2a6',
    rule: '#e5e2da',
    group: '#d4cfc4',
  };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function svgEl(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, String(v));
    }
    return node;
  }

  function setCaption(name, meta) {
    if (captionName) captionName.textContent = name;
    if (captionMeta) captionMeta.textContent = meta;
  }

  function applyProgressVisual(progress, running) {
    const pct = Math.max(0, Math.min(100, Number(progress) || 0));
    const width = 900;
    const x = (pct / 100) * width;

    if (progressFill) {
      progressFill.style.transform = 'scaleX(' + (pct / 100).toFixed(4) + ')';
      progressFill.style.opacity = running || pct > 0 ? '1' : '0';
      if (running) {
        progressFill.dataset.tone = 'running';
      } else if (latestResults && latestResults.failedSpecs > 0) {
        progressFill.dataset.tone = 'failed';
      } else {
        progressFill.dataset.tone = 'passed';
      }
    }

    if (playheadGroup) {
      playheadGroup.setAttribute('opacity', running ? '1' : '0');
      playheadGroup.setAttribute('transform', 'translate(' + x.toFixed(1) + ', 0)');
    }

    if (running && stemNodes.length > 0) {
      const total = stemNodes.length;
      for (let i = 0; i < total; i++) {
        const passed = (i / total) * 100 <= pct;
        stemNodes[i].setAttribute('opacity', passed ? '0.92' : '0.26');
      }
    }

    if (running && scoreSub) {
      scoreSub.textContent = lastPhaseLabel + ' · ' + Math.round(pct) + '%';
    }
  }

  function stepAnimation(ts) {
    if (!lastAnimTs) lastAnimTs = ts;
    const dt = Math.min(64, Math.max(8, ts - lastAnimTs));
    lastAnimTs = ts;

    if (reducedMotion) {
      visualProgress = targetProgress;
      applyProgressVisual(visualProgress, isRunning);
      animFrame = null;
      return;
    }

    // Gently advance within the active phase window while waiting on the next server milestone.
    let desired = targetProgress;
    if (isRunning && activeStartedMs > 0) {
      const elapsedSec = Math.max(0, (Date.now() - activeStartedMs) / 1000);
      if (targetProgress < 40) {
        const drift = Math.min(34, 6 + (1 - Math.exp(-elapsedSec / 1.4)) * 28);
        desired = Math.max(targetProgress, drift);
      } else if (targetProgress < 96) {
        const drift = Math.min(94, 38 + (1 - Math.exp(-Math.max(0, elapsedSec - 1.2) / 1.6)) * 56);
        desired = Math.max(targetProgress, drift);
      }
    }

    const speed = isRunning ? (desired > visualProgress ? 0.0042 : 0.002) : 0.011;
    const alpha = 1 - Math.exp(-speed * dt);
    visualProgress += (desired - visualProgress) * alpha;

    if (Math.abs(desired - visualProgress) < 0.15) {
      visualProgress = desired;
    }

    applyProgressVisual(visualProgress, isRunning);

    if (isRunning || Math.abs(targetProgress - visualProgress) >= 0.2) {
      animFrame = requestAnimationFrame(stepAnimation);
    } else {
      visualProgress = targetProgress;
      applyProgressVisual(visualProgress, false);
      animFrame = null;
      lastAnimTs = 0;
    }
  }

  function updatePlayhead(progress, running) {
    const pct = Math.max(0, Math.min(100, Number(progress) || 0));
    if (running) {
      targetProgress = Math.max(targetProgress, pct);
    } else {
      targetProgress = pct;
    }

    if (reducedMotion || (!running && !wasRunning)) {
      visualProgress = targetProgress;
      applyProgressVisual(visualProgress, running);
      return;
    }

    applyProgressVisual(visualProgress, running);
    if (!animFrame) {
      lastAnimTs = 0;
      animFrame = requestAnimationFrame(stepAnimation);
    }
  }

  function renderScoreStaff(data, running, progress, bloom) {
    if (!scoreSvg) return;
    while (scoreSvg.firstChild) scoreSvg.removeChild(scoreSvg.firstChild);
    stemNodes = [];
    playheadGroup = null;

    const width = 900;
    const height = 128;
    const baseLine = 98;
    scoreSvg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);

    for (const y of [30, 64, baseLine]) {
      scoreSvg.appendChild(svgEl('line', {
        x1: 0, y1: y, x2: width, y2: y,
        stroke: COLORS.rule,
        'stroke-width': y === baseLine ? 1.2 : 0.75,
      }));
    }

    if (running && (!data || data.totalSpecs === 0)) {
      const bars = 64;
      const step = width / bars;
      for (let i = 0; i < bars; i++) {
        const wave = 16 + Math.abs(Math.sin(i * 0.34)) * 42;
        const line = svgEl('line', {
          x1: (i * step + step * 0.5).toFixed(1),
          y1: baseLine,
          x2: (i * step + step * 0.5).toFixed(1),
          y2: (baseLine - wave).toFixed(1),
          stroke: '#b7b2a6',
          'stroke-width': 1.2,
          'stroke-linecap': 'round',
        });
        line.classList.add('mg-note--running');
        line.style.animationDelay = ((i % 16) * 65) + 'ms';
        scoreSvg.appendChild(line);
      }
      playheadGroup = svgEl('g', { class: 'mg-playhead', opacity: '1' });
      playheadGroup.appendChild(svgEl('line', {
        x1: 0, y1: 14, x2: 0, y2: baseLine + 10,
        stroke: COLORS.pending,
        'stroke-width': 1.4,
      }));
      playheadGroup.appendChild(svgEl('circle', {
        cx: 0, cy: baseLine, r: 3, fill: COLORS.pending,
      }));
      scoreSvg.appendChild(playheadGroup);
      updatePlayhead(progress, true);
      setCaption('Listening across the suite…', 'executing specs in Node.js');
      return;
    }

    if (!data || data.files.length === 0) {
      setCaption('No spec results available yet.', '');
      return;
    }

    const flat = [];
    for (const fileEntry of data.files) {
      for (const spec of fileEntry.specs) {
        flat.push({ file: fileEntry.file, spec });
      }
    }

    if (flat.length === 0) return;

    const maxAssert = Math.max(4, ...flat.map((item) => item.spec.passedCount + item.spec.failedCount));
    const step = width / flat.length;
    const strokeW = Math.max(1, Math.min(4.5, step * 0.56));
    let prevFile = null;

    flat.forEach((item, index) => {
      const x = index * step + step / 2;
      if (prevFile !== null && item.file !== prevFile) {
        scoreSvg.appendChild(svgEl('line', {
          x1: (index * step).toFixed(1),
          y1: 20,
          x2: (index * step).toFixed(1),
          y2: baseLine + 10,
          stroke: COLORS.group,
          'stroke-width': 0.5,
          opacity: 0.5,
        }));
      }
      prevFile = item.file;

      const assertions = item.spec.passedCount + item.spec.failedCount;
      const ratio = assertions / maxAssert;
      const stemH = Math.max(10, Math.min(72, 12 + Math.pow(ratio, 0.72) * 60));
      const yTop = baseLine - stemH;
      const color = COLORS[item.spec.status] || COLORS.excluded;

      const group = svgEl('g', { class: 'mg-note' });
      const stem = svgEl('line', {
        x1: x.toFixed(2),
        y1: baseLine,
        x2: x.toFixed(2),
        y2: yTop.toFixed(2),
        stroke: color,
        'stroke-width': item.spec.status === 'failed' ? Math.max(2, strokeW) : strokeW,
        'stroke-linecap': 'round',
        opacity: running ? 0.3 : item.spec.status === 'failed' ? 1 : 0.85,
        class: bloom ? 'mg-note__stem mg-note__stem--bloom' : 'mg-note__stem',
      });
      if (bloom) {
        const delayMs = Math.min(540, Math.round((index / flat.length) * 520));
        stem.style.animationDelay = delayMs + 'ms';
      }
      group.appendChild(stem);
      stemNodes.push(stem);

      if (item.spec.status === 'failed' || item.spec.status === 'pending' || flat.length <= 90) {
        group.appendChild(svgEl('circle', {
          cx: x.toFixed(2),
          cy: yTop.toFixed(2),
          r: item.spec.status === 'failed' ? 3.2 : Math.max(1.8, Math.min(3, strokeW * 0.9)),
          fill: color,
        }));
      }

      group.appendChild(svgEl('rect', {
        x: (index * step).toFixed(2),
        y: 8,
        width: Math.max(2, step).toFixed(2),
        height: baseLine,
        fill: 'transparent',
      }));

      const metaParts = [
        item.file.replace(/^src\\//, ''),
        assertions + (assertions === 1 ? ' assertion' : ' assertions'),
        item.spec.duration,
      ];
      if (item.spec.matchers.length > 0) metaParts.push(item.spec.matchers.join(', '));

      const showInfo = () => {
        setCaption(item.spec.fullName, metaParts.join(' · '));
        stem.setAttribute('opacity', '1');
      };
      const clearInfo = () => {
        stem.setAttribute('opacity', running ? '0.45' : item.spec.status === 'failed' ? '1' : '0.85');
      };

      group.addEventListener('mouseenter', showInfo);
      group.addEventListener('mouseleave', clearInfo);
      group.addEventListener('click', () => {
        expandedFiles.add(item.file);
        renderLedger(data);
        showInfo();
      });

      scoreSvg.appendChild(group);
    });

    playheadGroup = svgEl('g', { class: 'mg-playhead', opacity: running ? '1' : '0' });
    playheadGroup.appendChild(svgEl('line', {
      x1: 0, y1: 14, x2: 0, y2: baseLine + 10,
      stroke: COLORS.pending,
      'stroke-width': 1.4,
    }));
    playheadGroup.appendChild(svgEl('circle', {
      cx: 0, cy: baseLine, r: 3, fill: COLORS.pending,
    }));
    scoreSvg.appendChild(playheadGroup);

    updatePlayhead(progress, running);

    if (running) {
      setCaption('Re-running suite in Node.js…', 'playhead tracks live phase');
    } else if (data.failedSpecs > 0) {
      setCaption(
        data.failedSpecs + ' failing spec' + (data.failedSpecs === 1 ? '' : 's') + ' highlighted in brick.',
        'hover any stem to inspect',
      );
    } else {
      setCaption(
        'Hover or select any stem to inspect its spec and matchers.',
        data.totalSpecs + ' specs · ' + data.totalFiles + (data.totalFiles === 1 ? ' file' : ' files'),
      );
    }
  }

  function renderLedger(data) {
    if (!ledgerEl) return;
    ledgerEl.textContent = '';

    if (!data || data.files.length === 0) {
      const empty = el('li', 'mg-empty', isRunning
        ? 'Executing Jasmine specs in Node.js…'
        : 'No spec results recorded yet.');
      ledgerEl.appendChild(empty);
      return;
    }

    const filteredFiles = data.files.filter((fileEntry) => {
      if (statusFilter === 'all') return true;
      if (statusFilter === 'passed') return fileEntry.failed === 0 && fileEntry.passed > 0;
      if (statusFilter === 'failed') return fileEntry.failed > 0;
      if (statusFilter === 'pending') return fileEntry.pending > 0;
      return true;
    });

    if (filteredFiles.length === 0) {
      ledgerEl.appendChild(el('li', 'mg-empty', 'No spec files match this filter.'));
      return;
    }

    for (const fileEntry of filteredFiles) {
      const li = el('li', 'mg-file-item');
      li.setAttribute('data-file', fileEntry.file);
      const isExpanded = expandedFiles.has(fileEntry.file) || filteredFiles.length === 1;

      const btn = el('button', 'mg-file-row__btn');
      btn.type = 'button';
      btn.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');

      const nameEl = el('span', 'mg-file-row__name', fileEntry.file.replace(/^src\\//, ''));
      if (fileEntry.failed > 0) nameEl.dataset.failed = 'true';

      const assertionsEl = el(
        'span',
        'mg-file-row__assertions',
        fileEntry.totalAssertions + (fileEntry.totalAssertions === 1 ? ' assertion' : ' assertions'),
      );

      const ratioEl = el('span', 'mg-file-row__ratio', fileEntry.passed + '/' + fileEntry.specs.length);
      if (fileEntry.failed > 0) ratioEl.dataset.failed = 'true';

      const durEl = el('span', 'mg-file-row__dur', fileEntry.duration);

      btn.appendChild(nameEl);
      btn.appendChild(assertionsEl);
      btn.appendChild(ratioEl);
      btn.appendChild(durEl);

      btn.addEventListener('click', () => {
        if (expandedFiles.has(fileEntry.file)) expandedFiles.delete(fileEntry.file);
        else expandedFiles.add(fileEntry.file);
        renderLedger(data);
      });

      li.appendChild(btn);

      if (isExpanded) {
        const detail = el('div', 'mg-file-detail');
        const specUl = el('ul', 'mg-spec-detail-list');

        for (const s of fileEntry.specs) {
          if (statusFilter === 'failed' && s.status !== 'failed') continue;
          if (statusFilter === 'pending' && s.status !== 'pending' && s.status !== 'excluded') continue;

          const sLi = el('li', 'mg-spec-detail');
          const title = el('span', 'mg-spec-detail__title', s.description);
          title.dataset.status = s.status;

          const meta = el('span', 'mg-spec-detail__meta');
          if (s.matchers.length > 0) {
            meta.appendChild(el('span', '', s.matchers.slice(0, 3).join(', ')));
          }
          const assertTotal = s.passedCount + s.failedCount;
          meta.appendChild(el('span', '', assertTotal + ' exp'));
          meta.appendChild(el('span', '', s.duration));
          const statusWord = el('span', 'mg-spec-detail__status',
            s.status === 'passed' ? 'Passed' : s.status === 'failed' ? 'Failed' : 'Pending');
          statusWord.dataset.status = s.status;
          meta.appendChild(statusWord);

          sLi.appendChild(title);
          sLi.appendChild(meta);

          for (const f of s.failures) {
            const msg = el('pre', 'mg-failure-msg', f.message + (f.stack ? '\\n' + f.stack : ''));
            sLi.appendChild(msg);
          }

          specUl.appendChild(sLi);
        }

        detail.appendChild(specUl);

        if (fileEntry.dependencies.length > 0) {
          detail.appendChild(el('p', 'mg-deps', 'Depends on ' + fileEntry.dependencies.join(', ')));
        }

        li.appendChild(detail);
      }

      ledgerEl.appendChild(li);
    }
  }

  function updateFilterCounts(data) {
    const counts = {
      all: data ? data.totalFiles : 0,
      passed: data ? data.files.filter((f) => f.failed === 0 && f.passed > 0).length : 0,
      failed: data ? data.files.filter((f) => f.failed > 0).length : 0,
      pending: data ? data.files.filter((f) => f.pending > 0).length : 0,
    };
    const labels = {
      all: 'All',
      passed: 'Passed',
      failed: 'Failed',
      pending: 'Pending',
    };
    for (const btn of filterBtns) {
      const key = btn.getAttribute('data-filter') || 'all';
      btn.textContent = labels[key] + ' ' + counts[key];
      btn.setAttribute('aria-pressed', statusFilter === key ? 'true' : 'false');
    }
  }

  function renderAll(statusPayload) {
    if (!statusPayload) return;
    isRunning = Boolean(statusPayload.running);
    const data = statusPayload.results || null;
    latestResults = data;

    if (figPassed) {
      if (isRunning && !data) {
        figPassed.textContent = '…';
        figPassed.dataset.tone = 'running';
        if (figPassedLabel) figPassedLabel.textContent = 'running';
      } else if (data) {
        figPassed.textContent = data.passedSpecs + '/' + data.totalSpecs;
        figPassed.dataset.tone = isRunning ? 'running' : data.failedSpecs > 0 ? 'failed' : 'passed';
        if (figPassedLabel) {
          figPassedLabel.textContent = data.failedSpecs > 0
            ? data.failedSpecs + ' failed'
            : isRunning ? 'running' : 'passed';
        }
      } else {
        figPassed.textContent = '—';
        delete figPassed.dataset.tone;
      }
    }

    if (figAssertions) {
      figAssertions.textContent = data ? String(data.totalAssertions) : '—';
    }

    if (figDuration) {
      if (isRunning) {
        const elapsed = activeStartedMs > 0 ? ((Date.now() - activeStartedMs) / 1000).toFixed(1) + 's' : '…';
        figDuration.textContent = elapsed;
      } else {
        figDuration.textContent = data ? data.totalDurationMs + 'ms' : '—';
      }
    }

    const progress = typeof statusPayload.progress === 'number'
      ? statusPayload.progress
      : isRunning ? 8 : data ? 100 : 0;

    if (isRunning && !wasRunning) {
      visualProgress = Math.min(visualProgress, 6);
      targetProgress = progress;
    }

    if (isRunning) {
      lastPhaseLabel = statusPayload.phase || 'Running specs';
    }

    if (scoreSub) {
      if (isRunning) {
        scoreSub.textContent = lastPhaseLabel + ' · ' + Math.round(visualProgress || progress) + '%';
      } else if (data) {
        scoreSub.textContent = 'One stroke per spec · height = assertions';
      } else {
        scoreSub.textContent = 'Awaiting first run';
      }
    }

    if (rerunBtn) {
      rerunBtn.disabled = isRunning;
      rerunBtn.textContent = isRunning ? 'Running…' : 'Re-run';
    }

    if (mandalaEl) {
      mandalaEl.dataset.state = isRunning
        ? 'running'
        : data && data.failedSpecs > 0
          ? 'failed'
          : 'passed';
    }

    if (errorBox) {
      if (statusPayload.errorMessage && !isRunning) {
        errorBox.hidden = false;
        errorBox.textContent = statusPayload.errorMessage;
      } else {
        errorBox.hidden = true;
      }
    }

    const justFinished = wasRunning && !isRunning;
    const renderKey = [
      data ? data.generatedAt || '' : '',
      data ? data.totalSpecs : 0,
      isRunning ? 'R' : 'I',
      selectedFile,
    ].join('|');

    if (renderKey !== lastRenderedKey || justFinished) {
      lastRenderedKey = renderKey;
      updateFilterCounts(data);
      renderScoreStaff(data, isRunning, progress, justFinished || !wasRunning && Boolean(data));
      renderLedger(data);
    } else {
      updatePlayhead(progress, isRunning);
    }

    if (isRunning) {
      if (!activeStartedMs) {
        activeStartedMs = statusPayload.startedAt ? Date.parse(statusPayload.startedAt) || Date.now() : Date.now();
      }
      if (!pollTimer) pollTimer = setInterval(refresh, 220);
      if (!elapsedTimer) {
        elapsedTimer = setInterval(() => {
          if (isRunning && figDuration && activeStartedMs > 0) {
            figDuration.textContent = ((Date.now() - activeStartedMs) / 1000).toFixed(1) + 's';
          }
        }, 100);
      }
    } else {
      activeStartedMs = 0;
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      if (elapsedTimer) {
        clearInterval(elapsedTimer);
        elapsedTimer = null;
      }
    }

    wasRunning = isRunning;
  }

  async function refresh() {
    const query = selectedFile ? '?file=' + encodeURIComponent(selectedFile) : '';
    try {
      const res = await fetch('/api/results' + query);
      if (!res.ok) return;
      const payload = await res.json();
      renderAll(payload);

      if (!hasAutoTriggered && !payload.running && payload.runCount === 0) {
        hasAutoTriggered = true;
        triggerRun(selectedFile);
      }
    } catch {
      // ignore transient network error
    }
  }

  async function triggerRun(file) {
    if (isRunning) return;
    isRunning = true;
    activeStartedMs = Date.now();
    visualProgress = 2;
    targetProgress = 8;
    lastPhaseLabel = 'Discovering specs';
    if (rerunBtn) {
      rerunBtn.disabled = true;
      rerunBtn.textContent = 'Running…';
    }
    updatePlayhead(8, true);
    try {
      await fetch('/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(file ? { file } : {}),
      });
    } catch {
      // handled on next poll
    }
    if (!pollTimer) pollTimer = setInterval(refresh, 220);
    await refresh();
  }

  async function loadSpecs() {
    if (!specSelect) return;
    try {
      const res = await fetch('/api/specs');
      if (!res.ok) return;
      const data = await res.json();
      specs = Array.isArray(data.specs) ? data.specs : [];
      specSelect.textContent = '';
      const allOpt = document.createElement('option');
      allOpt.value = '';
      allOpt.textContent = 'All specs (' + specs.length + ')';
      specSelect.appendChild(allOpt);
      for (const spec of specs) {
        const opt = document.createElement('option');
        opt.value = spec;
        opt.textContent = spec.replace(/^src\\//, '');
        specSelect.appendChild(opt);
      }
    } catch {
      // ignore
    }
  }

  if (rerunBtn) rerunBtn.addEventListener('click', () => triggerRun(selectedFile));

  if (specSelect) {
    specSelect.addEventListener('change', () => {
      selectedFile = specSelect.value;
      expandedFiles = selectedFile ? new Set([selectedFile]) : new Set();
      triggerRun(selectedFile);
    });
  }

  for (const btn of filterBtns) {
    btn.addEventListener('click', () => {
      statusFilter = btn.getAttribute('data-filter') || 'all';
      updateFilterCounts(latestResults);
      renderLedger(latestResults);
    });
  }

  loadSpecs();
  refresh();
})();`;
}

function buildMandalaMarkup(id: string, className: string, state: string): string {
  const spectrum = ['#e63946', '#f77f00', '#fcbf49', '#2a9d8f', '#277da1', '#5e60ce', '#9b5de5', '#f15bb5'];
  const outer = [0, 45, 90, 135, 180, 225, 270, 315]
    .map((deg, idx) => `<path stroke="${spectrum[idx]}" d="M0 -18 C3.6 -12.5 3.6 -6.2 0 -3.2 C-3.6 -6.2 -3.6 -12.5 0 -18 Z" transform="rotate(${deg})"/>`)
    .join('');
  const inner = [22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5]
    .map((deg, idx) => `<path fill="${spectrum[(idx + 1) % spectrum.length]}" d="M0 -10.5 C2.2 -7 2.2 -3.8 0 -2 C-2.2 -3.8 -2.2 -7 0 -10.5 Z" transform="rotate(${deg})"/>`)
    .join('');
  return `<svg${id ? ` id="${id}"` : ''} class="${className} mg-mandala--rainbow" data-state="${state}" viewBox="-22 -22 44 44" aria-hidden="true">
    <g class="mg-mandala__outer" fill="none" stroke-width="1.2">
      <circle r="19.5" stroke="#5e60ce" opacity="0.24" stroke-dasharray="18 8"/>
      ${outer}
    </g>
    <g class="mg-mandala__inner" opacity="0.88">
      ${inner}
    </g>
    <circle r="3.4" fill="#faf9f6"/>
    <circle r="1.9" class="mg-mandala__core"/>
  </svg>`;
}

function buildStandaloneRunnerPage(): string {
  const manifest = readManifest();
  const bodyHtml = `<header class="mg-topbar">
  <a href="/runner" class="mg-brand">Testify</a>
  <span class="mg-topbar__meta">Jasmine · Node.js · v${manifest.version ?? ''}</span>
</header>

<main class="mg-main">
  ${buildRainbowCornerOrnament('mg-ornament-corner')}
  ${buildRainbowSprigOrnament('mg-ornament-sprig')}
  <div class="mg-header">
    <div>
      <p class="mg-eyebrow">Standalone Suite</p>
      <h1 class="mg-title">Test Runner</h1>
    </div>
    <div class="mg-cadence" aria-label="Run summary">
      <div class="mg-figure">
        <p id="fig-passed" class="mg-figure__num">—</p>
        <p id="fig-passed-label" class="mg-figure__label">specs</p>
      </div>
      <div class="mg-figure">
        <p id="fig-assertions" class="mg-figure__num">—</p>
        <p class="mg-figure__label">assertions</p>
      </div>
      <div class="mg-figure">
        <p id="fig-duration" class="mg-figure__num">—</p>
        <p class="mg-figure__label">duration</p>
      </div>
    </div>
  </div>

  <div class="mg-score-section">
    <div class="mg-score-head">
      <div class="mg-score-title-wrap">
        ${buildMandalaMarkup('score-mandala', 'mg-mandala', 'running')}
        <h2 class="mg-score-title">Suite score</h2>
      </div>
      <p id="score-sub" class="mg-score-sub">Starting automatic run…</p>
    </div>
    <div class="mg-score-canvas">
      <svg id="score-svg" class="mg-score-svg" role="img" aria-label="Visual map of test suite assertions and outcomes"></svg>
    </div>
    <div class="mg-progress-rail" aria-hidden="true">
      <div id="progress-fill" class="mg-progress-fill"></div>
    </div>
    <p class="mg-score-caption" aria-live="polite">
      <span id="caption-name" class="mg-score-caption__name"></span>
      <span id="caption-meta" class="mg-score-caption__meta"></span>
    </p>
  </div>

  <div id="error-box" class="mg-error-note" hidden></div>

  <div class="mg-controls">
    <div class="mg-filters" role="group" aria-label="Filter by outcome">
      <button type="button" class="mg-filter-btn" data-filter="all" aria-pressed="true">All 0</button>
      <button type="button" class="mg-filter-btn" data-filter="passed" aria-pressed="false">Passed 0</button>
      <button type="button" class="mg-filter-btn" data-filter="failed" aria-pressed="false">Failed 0</button>
      <button type="button" class="mg-filter-btn" data-filter="pending" aria-pressed="false">Pending 0</button>
    </div>
    <div class="mg-controls__right">
      <select id="spec-select" class="mg-select" aria-label="Scope to spec file">
        <option value="">All specs</option>
      </select>
      <button id="rerun-btn" class="mg-ghost-btn" type="button">Re-run</button>
    </div>
  </div>

  <div class="mg-ledger-head" aria-hidden="true">
    <span>File</span>
    <span class="mg-ledger-head__assertions">Assertions</span>
    <span class="mg-ledger-head__right">Passed</span>
    <span class="mg-ledger-head__right">Time</span>
  </div>
  <ul id="ledger" class="mg-ledger" aria-label="Spec files"></ul>

  ${buildRainbowDivider()}

  <div class="mg-foot-row" style="margin-top: 8px; padding-top: 8px;">
    <span>Runs automatically · Structured from Jasmine results</span>
  </div>
</main>`;

  return createBrowserPage({
    title: `Testify · Test Runner v${manifest.version ?? ''}`.trim(),
    faviconTag: getFaviconDataUri(),
    headStyles: [GOOGLE_FONTS_LINK, getMinimalPageStyles()],
    bodyHtml,
    inlineScripts: [getClientScript()],
  });
}

function buildStandaloneWatchPage(): string {
  const manifest = readManifest();
  const watchHtml = getWatchPageHtml();

  return createBrowserPage({
    title: `Testify · Test Watch v${manifest.version ?? ''}`.trim(),
    faviconTag: getFaviconDataUri(),
    headStyles: [GOOGLE_FONTS_LINK, getWatchPageStyles()],
    bodyHtml: watchHtml,
    inlineScripts: [getWatchPageStatusScript()],
  });
}

function buildStandaloneTestRunPage(): string {
  const manifest = readManifest();
  const data = getFilteredResults(null);
  const sampleSpecs = data?.files.slice(0, 4) ?? [];
  const overallClass = data && data.failedSpecs > 0 ? 'jasmine-failed' : 'jasmine-passed';

  const summaryHtml = data
    ? `<div class="jasmine_html-reporter">
  <div class="jasmine-banner">
    <div>
      <a class="jasmine-title" href="/test-run">Testify</a>
      <span class="jasmine-version">v${manifest.version ?? ''}</span>
    </div>
    <span class="jasmine-duration">${data.totalDurationMs}ms</span>
  </div>
  <div class="jasmine-overall-result ${overallClass}">${data.passedSpecs} passed, ${data.failedSpecs} failed, ${data.totalAssertions} assertions</div>
  <div class="jasmine-summary">
    ${sampleSpecs
      .map(
        (f) => `<ul class="jasmine-suite">
      <li class="jasmine-suite-detail">${f.file.replace(/^src\//, '')}</li>
      <ul class="jasmine-specs">
        ${f.specs
          .slice(0, 6)
          .map((s) => `<li class="jasmine-${s.status}"><a href="#${s.id}">${s.description.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</a></li>`)
          .join('\n        ')}
      </ul>
    </ul>`,
      )
      .join('\n    ')}
  </div>
</div>
<footer class="testify-run-footer">
  <span>Snapshot generated from latest Jasmine run</span>
</footer>`
    : `<div class="jasmine_html-reporter"><div class="jasmine-overall-result">Awaiting first test run…</div></div>
<footer class="testify-run-footer">
  <span>Snapshot generated from latest Jasmine run</span>
</footer>`;

  const reportStyles = `<style>
.testify-run-mandala {
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  display: block;
}
.testify-run-mandala .mg-mandala__petal-outer {
  stroke: ${data && data.failedSpecs > 0 ? '#9b3a32' : '#2e5e4e'};
}
.testify-run-mandala .mg-mandala__petal-inner,
.testify-run-mandala .mg-mandala__core {
  fill: ${data && data.failedSpecs > 0 ? '#9b3a32' : '#2e5e4e'};
}
</style>`;

  const html = getTestRunPageHtml('Testify')
    .replace(
      '<div class="testify-run-header__brand">',
      `<div class="testify-run-header__brand">\n      ${buildMandalaMarkup('', 'testify-run-mandala', 'passed')}`,
    )
    .replace('<div class="jasmine_html-reporter"></div>', summaryHtml);

  return createBrowserPage({
    title: 'Testify · Static Report',
    faviconTag: getFaviconDataUri(),
    headStyles: [GOOGLE_FONTS_LINK, getTestRunPageStyles(), reportStyles],
    bodyHtml: html,
  });
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache, no-store, must-revalidate',
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > 8192) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function startTestRun(file?: string): { ok: true } | { ok: false; status: number; error: string } {
  if (runState.running) {
    return { ok: false, status: 409, error: 'A test run is already in progress.' };
  }

  const specs = discoverSpecs();
  const args = ['--import', 'tsx', './src/cli-entry.ts', '--browser', 'node', '--ansi'];
  if (file) {
    if (!specs.includes(file)) {
      return { ok: false, status: 400, error: 'Selected spec file was not found.' };
    }
    args.push('--file', file);
  }

  runState.running = true;
  runState.lastExitCode = null;
  runState.lastTarget = file ?? 'all specs';
  runState.errorMessage = null;
  runState.startedAt = new Date().toISOString();
  runState.finishedAt = null;
  runState.runCount += 1;
  runState.progress = 8;
  runState.phase = 'Discovering specs';
  stderrTail = '';
  stdoutLineBuf = '';

  const child = spawn(process.execPath, args, {
    cwd: ROOT_DIR,
    env: { ...process.env, NO_COLOR: '1' },
    shell: false,
  });
  activeProcess = child;

  // Parse milestone keywords server-side for truthful progress (never send raw CLI output to UI)
  const updateMilestone = (line: string) => {
    const milestones: Array<[RegExp, number, string]> = [
      [/\bDISCOVER\b/, 22, 'Discovering specs'],
      [/\bCONFIG\b/, 32, 'Checking config'],
      [/\bOUTPUT\b/, 42, 'Preparing output'],
      [/\bBUILD\b/, 62, 'Building modules'],
      [/\bINSTRUMENT\b/, 70, 'Preparing coverage'],
      [/\bRUNNER\b/, 78, 'Starting runner'],
      [/\bEXECUTE\b/, 88, 'Running Jasmine specs'],
      [/TEST SUMMARY/, 96, 'Finalizing results'],
    ];
    for (const [pattern, pct, label] of milestones) {
      if (pattern.test(line) && pct > runState.progress) {
        runState.progress = pct;
        runState.phase = label;
      }
    }
  };

  child.stdout?.on('data', (chunk: Buffer) => {
    stdoutLineBuf += chunk.toString('utf8');
    const lines = stdoutLineBuf.split(/\r?\n/);
    stdoutLineBuf = lines.pop() ?? '';
    for (const line of lines) updateMilestone(line);
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    stderrTail = (stderrTail + chunk.toString('utf8')).slice(-2000);
  });

  child.on('error', (err) => {
    runState.running = false;
    runState.lastExitCode = 1;
    runState.progress = 100;
    runState.phase = 'Error';
    runState.errorMessage = `Unable to launch test runner: ${err.message}`;
    runState.finishedAt = new Date().toISOString();
    activeProcess = null;
  });

  child.on('close', (code) => {
    if (stdoutLineBuf) updateMilestone(stdoutLineBuf);
    stdoutLineBuf = '';
    cachedResults = loadStructuredResults();
    runState.running = false;
    runState.lastExitCode = code ?? 1;
    runState.progress = 100;
    runState.phase = code === 0 ? 'Complete' : 'Finished with errors';
    if (code && code !== 0 && !cachedResults && stderrTail.trim()) {
      runState.errorMessage = 'Test run exited with an error before producing results.';
    }
    runState.finishedAt = new Date().toISOString();
    activeProcess = null;
  });

  return { ok: true };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? `${HOST}:${PORT}`}`);
  const pathname = url.pathname;

  if (pathname === '/favicon.ico' && (req.method === 'GET' || req.method === 'HEAD')) {
    const faviconPath = path.join(ROOT_DIR, 'assets/favicon.ico');
    if (fs.existsSync(faviconPath)) {
      res.writeHead(200, { 'Content-Type': 'image/x-icon' });
      res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(faviconPath));
      return;
    }
    res.writeHead(404).end('Not found');
    return;
  }

  if (pathname === '/api/health' && req.method === 'GET') {
    const manifest = readManifest();
    sendJson(res, 200, { ok: true, name: manifest.name, version: manifest.version });
    return;
  }

  if (pathname === '/api/specs' && req.method === 'GET') {
    sendJson(res, 200, { specs: discoverSpecs() });
    return;
  }

  if (pathname === '/api/results' && req.method === 'GET') {
    const fileParam = url.searchParams.get('file');
    const results = getFilteredResults(fileParam);
    sendJson(res, 200, {
      ...runState,
      results,
    });
    return;
  }

  if (pathname === '/api/status' && req.method === 'GET') {
    sendJson(res, 200, {
      ...runState,
      specCount: discoverSpecs().length,
    });
    return;
  }

  if (pathname === '/api/run' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const file = typeof body.file === 'string' && body.file.length > 0 ? body.file : undefined;
      const result = startTestRun(file);
      if (!result.ok) {
        sendJson(res, result.status, { error: result.error });
        return;
      }
      sendJson(res, 202, { started: true, target: runState.lastTarget });
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : 'Bad request' });
    }
    return;
  }

  if ((pathname === '/' || pathname === '/index.html' || pathname === '/watch') && (req.method === 'GET' || req.method === 'HEAD')) {
    const html = buildStandaloneWatchPage();
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    });
    res.end(req.method === 'HEAD' ? undefined : html);
    return;
  }

  if (pathname === '/test-run' && (req.method === 'GET' || req.method === 'HEAD')) {
    const html = buildStandaloneTestRunPage();
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    });
    res.end(req.method === 'HEAD' ? undefined : html);
    return;
  }

  if (pathname === '/runner' && (req.method === 'GET' || req.method === 'HEAD')) {
    const html = buildStandaloneRunnerPage();
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    });
    res.end(req.method === 'HEAD' ? undefined : html);
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

function shutdown(): void {
  activeProcess?.kill('SIGTERM');
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(PORT, HOST, () => {
  const manifest = readManifest();
  console.log(`${manifest.name ?? 'Testify'} host listening on http://${HOST}:${PORT}`);
  // Load any warm cache immediately, then kick off a fresh automatic suite run.
  cachedResults = loadStructuredResults();
  startTestRun();
});
