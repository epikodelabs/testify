import { getMaxWidth, supportsColor } from './ansi-constants';
import { replacePlaceholders } from './symbols';
import { sanitizeTerminalText } from './utils';
import { errorHint } from './preparation-error-insights';
import {
  InkTextStyle,
  PANEL_RULE,
  renderTerminalPanel,
  renderTerminalText,
  startLiveTerminalView,
  type LiveTerminalView,
} from './ink-output';

const LEGACY_LOG_TAG_PREFIX =
  /^\[(?:ERROR|WARN|INFO|BROWSER|FILE|TREE|STOP|TIP|START|WAIT|READY|ADD|REM|DIR|BUILD|RETRY|CLEAN|LOCK|HMR|WS|CONN|OK|WATCH)\]\s*/;

const LEADING_BADGE_PREFIX =
  /^[^\p{L}\p{N}\s"'([{<]+\s+/u;

/**
 * Minimum viewport height for the live preparation surface. Below this, even
 * the shortest declared plan (Node mode, ten rows) cannot stay addressable by
 * cursor-up redraws once the first diagnostic grows the card, so the
 * narrow-terminal policy applies: no live surface, one complete card printed
 * at the execution boundary. Taller viewports still degrade the same way the
 * moment a diagnostic pushes the card past their height (see the live view's
 * viewport guard in ink-output.ts).
 */
const MIN_PREPARATION_VIEWPORT_ROWS = 12;
const PREPARATION_LIGHT_BROWN = '#d49f5a';

function areTestLogsSuppressed(): boolean {
  return (globalThis as any).__testifySuppressLogs === true;
}

interface LoggedLine {
  text: string;
  isRaw?: boolean;
  hasPrompt?: boolean;
}

type PreparationStatus = 'pending' | 'running' | 'complete' | 'warning' | 'failed' | 'skipped';
type PreparationDiagnosticSeverity = 'warning' | 'error' | 'hint';

interface PreparationItem {
  label: string;
  message: string;
  status: PreparationStatus;
}

interface PreparationDiagnostic {
  severity: PreparationDiagnosticSeverity;
  message: string;
  stepLabel?: string;
  hint?: string;
}

export interface PreparationPlanStep {
  label: string;
  message: string;
}

export interface LoggerOptions {
  /** Disable terminal side effects while retaining the full logger state machine. */
  output?: boolean;
}

export class Logger {
  private previousLines: LoggedLine[] = [];
  private showPrompt = true;
  private plainPrompt = '> ';
  private preparationLines: string[] | null = null;
  private preparationItems: PreparationItem[] | null = null;
  private preparationDiagnostics: PreparationDiagnostic[] | null = null;
  private preparationActiveLabel: string | null = null;
  private preparationFlushed = false;
  private preparationView: LiveTerminalView | null = null;
  private preparationContext = '';
  private outputEnabled: boolean;

  constructor(options: LoggerOptions = {}) {
    this.outputEnabled = options.output !== false;
  }

  stopOutput(): void {
    this.outputEnabled = false;
  }

  // ─── Printing API ────────────────────────────────────────

  print(msg: string): void {
    if (areTestLogsSuppressed() || !this.outputEnabled) return;

    const prompt =
      supportsColor()
        ? renderTerminalText('> ', { bold: true, color: 'green' })
        : this.plainPrompt;
    const lines = msg.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const formatted =
        this.formatLine(lines[i]);
      const renderedLine =
        i === 0 &&
        this.showPrompt &&
        !formatted.hasOwnPrompt
          ? prompt + formatted.text
          : formatted.text;

      this.writeLine(
        renderedLine,
        formatted.color,
      );
      if (i < lines.length - 1) process.stdout.write('\n');
      this.addLine(renderedLine);
    }
    this.showPrompt = false;
  }

  println(msg = ''): void {
    if (areTestLogsSuppressed() && this.outputEnabled) return;

    // Preparation is assembled as one card. Legacy callers still use
    // `println`, so absorb their ordinary setup notices instead of leaking
    // prompt-style rows above or below that card.
    if (msg && this.preparationLines) {
      if (/^%bulb%\s*/i.test(msg)) this.preparationDiagnostic('hint', msg);
      else this.preparationStep('STATUS', msg);
      return;
    }
    if (msg && this.preparationFlushed) {
      if (/^%bulb%\s*/i.test(msg)) this.printRuntimePanel('TIP', msg, 'yellow');
      else this.printRuntimePanel('STATUS', msg, 'cyan');
      return;
    }
    if (!this.outputEnabled) return;

    if (msg) this.print(msg);
    process.stdout.write('\n');
    this.addLine('');
    this.showPrompt = true;
  }

  printRaw(line: string): void {
    if (areTestLogsSuppressed() || !this.outputEnabled) return;

    process.stdout.write(line);
    this.addLine(line, { isRaw: true });
  }

  printlnRaw(line = ''): void {
    if (areTestLogsSuppressed() || !this.outputEnabled) return;

    this.printRaw(line);
    process.stdout.write('\n');
    this.addLine('', { isRaw: true });
  }

  /** Start one live preparation surface. The banner remains completely separate. */
  preparationStart(_message: string): void {
    if (areTestLogsSuppressed() && this.outputEnabled) return;
    // Preparation has single ownership of the terminal before execution. Once
    // flushed, later runner/mode activity must never reopen the live surface.
    if (this.preparationFlushed) return;
    this.preparationLines ??= [];
    this.preparationItems ??= [];
    this.preparationDiagnostics ??= [];
    // Cursor-based replacement cannot reliably account for terminal-wrapped
    // rows, and cursor-up sequences cannot reach rows scrolled out of a
    // short viewport. Keep narrow or short terminals append-only and print
    // their complete card once at the execution boundary instead of leaving
    // duplicate frames.
    if (
      this.outputEnabled &&
      !this.preparationView &&
      supportsColor() &&
      process.stdout.isTTY &&
      getMaxWidth() >= 80 &&
      (process.stdout.rows ?? Infinity) >= MIN_PREPARATION_VIEWPORT_ROWS
    ) {
      this.preparationView = startLiveTerminalView(this.renderPreparationPanel());
    }
  }

  /**
   * Declare the complete preparation pipeline before any work starts.
   * Every execution branch uses this same list; steps that do not apply to the
   * selected branch remain visible and are marked skipped when preparation ends.
   */
  preparationContextLabel(context: string): void {
    if ((areTestLogsSuppressed() && this.outputEnabled) || this.preparationFlushed) return;
    this.preparationContext = context.trim().toUpperCase();
    this.updatePreparationView();
  }

  preparationPlan(steps: readonly PreparationPlanStep[]): void {
    if ((areTestLogsSuppressed() && this.outputEnabled) || this.preparationFlushed) return;
    const previous = new Map(
      (this.preparationItems ?? []).map((item) => [item.label, item] as const),
    );
    this.preparationItems = steps.map((step) => {
      const label = step.label.trim();
      const existing = previous.get(label);
      return {
        label,
        message: existing?.status === 'complete' || existing?.status === 'warning' || existing?.status === 'failed'
          ? existing.message
          : step.message,
        status: existing?.status ?? 'pending' as const,
      };
    });
    if (
      this.preparationActiveLabel &&
      !this.preparationItems.some((item) => item.label === this.preparationActiveLabel)
    ) {
      this.preparationActiveLabel = null;
    }
    this.syncPreparationLines();
  }

  preparationStep(label: string, message: string, complete = false): void {
    if (areTestLogsSuppressed() && this.outputEnabled) return;
    if (!this.preparationItems && this.preparationFlushed) {
      this.printRuntimePanel(label, message, 'cyan');
      return;
    }

    this.preparationItems ??= [];
    const labelText = label.trim();
    const severity = /^%(error|warn)%\s*/i.exec(message)?.[1]?.toLowerCase();

    // A newly active step closes the previous active row. This keeps callers
    // lightweight while still making the list behave as a real stage tracker.
    for (const item of this.preparationItems) {
      if (item.status === 'running' && item.label !== labelText) item.status = 'complete';
    }

    let item = this.preparationItems.find((candidate) => candidate.label === labelText);
    if (!item) {
      item = { label: labelText, message: '', status: 'pending' };
      this.preparationItems.push(item);
    }
    const cleanedMessage = this.cleanPreparationMessage(message);
    item.message = cleanedMessage;
    const nextStatus: PreparationStatus = severity === 'error'
      ? 'failed'
      : severity === 'warn'
        ? 'warning'
        : complete
          ? 'complete'
          : 'running';

    // Once a stage has emitted a warning/error, later progress/completion
    // updates must not repaint it as a clean success. The stage can continue,
    // but its final state still reflects the most severe diagnostic observed.
    if (item.status === 'failed' && nextStatus !== 'failed') {
      item.status = 'failed';
    } else if (item.status === 'warning' && nextStatus !== 'failed' && nextStatus !== 'warning') {
      item.status = 'warning';
    } else {
      item.status = nextStatus;
    }

    this.preparationActiveLabel = complete ? null : labelText;
    this.syncPreparationLines();
  }

  preparationComplete(label: string, message?: string): void {
    if ((areTestLogsSuppressed() && this.outputEnabled) || this.preparationFlushed) return;
    const item = this.preparationItems?.find((candidate) => candidate.label === label.trim());
    if (!item) return;
    if (message) item.message = this.cleanPreparationMessage(message);
    if (item.status !== 'warning' && item.status !== 'failed') {
      item.status = 'complete';
    }
    if (this.preparationActiveLabel === item.label) {
      this.preparationActiveLabel = null;
    }
    this.syncPreparationLines();
  }

  preparationSkip(label: string, message?: string): void {
    if ((areTestLogsSuppressed() && this.outputEnabled) || this.preparationFlushed) return;
    const item = this.preparationItems?.find((candidate) => candidate.label === label.trim());
    if (!item) return;
    if (message) item.message = this.cleanPreparationMessage(message);
    if (item.status === 'pending' || item.status === 'running') {
      item.status = 'skipped';
    }
    if (this.preparationActiveLabel === item.label) {
      this.preparationActiveLabel = null;
    }
    this.syncPreparationLines();
  }

  /** Print the preparation card once, immediately before execution begins. */
  flushPreparation(): void {
    if ((areTestLogsSuppressed() && this.outputEnabled) || !this.preparationLines) return;

    const failed = this.preparationHasErrors();
    if (this.preparationItems) {
      for (const item of this.preparationItems) {
        if (item.status === 'running') item.status = failed ? 'skipped' : 'complete';
        else if (item.status === 'pending') item.status = 'skipped';
      }
      this.syncPreparationLines();
    }

    if (!this.outputEnabled) {
      // State-only loggers are used by contract tests and embedders. They run
      // the exact preparation lifecycle without ever taking terminal ownership.
    } else if (this.preparationView) {
      // The interactive view is already in the terminal; retain its final
      // frame and let the following section start on the next line.
      this.preparationView.stop(!failed);
      if (failed) process.stderr.write(this.renderPreparationPanel() + '\n');
      else process.stdout.write('\n');
      this.preparationView = null;
    } else {
      const panel = this.renderPreparationPanel() + '\n';
      if (failed) {
        process.stderr.write(panel);
        this.addLine(panel, { isRaw: true });
      } else {
        this.printRaw(panel);
      }
    }
    this.preparationLines = null;
    this.preparationItems = null;
    this.preparationDiagnostics = null;
    this.preparationActiveLabel = null;
    this.preparationFlushed = true;
  }

  error(msg: string, hint?: string): void {
    // State-only loggers must keep recording diagnostics under suppression;
    // only loggers that own stdout stand down (same contract as the
    // preparation lifecycle methods).
    if (areTestLogsSuppressed() && this.outputEnabled) return;
    if (this.preparationLines) {
      this.preparationDiagnostic('error', msg, hint);
      return;
    }
    if (this.preparationFlushed) {
      this.printRuntimePanel('ERROR', msg, 'red', hint);
      return;
    }
    if (!this.outputEnabled) return;

    msg = this.stripLegacyPrefix(
      msg,
      'error',
    );
    const lines = msg.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const formatted =
        this.formatLine(
          lines[i],
          {
            forceErrorPrefix:
              i === 0,
            forceColor:
              supportsColor()
                ? 'red'
                : '',
          },
        );

      this.writeLine(
        formatted.text,
        formatted.color,
        process.stderr,
      );
      if (i < lines.length - 1) process.stderr.write('\n');
      this.addLine(
        formatted.text,
      );
    }
    const resolvedHint = hint ?? errorHint(msg);
    if (resolvedHint) this.printStandaloneHint(resolvedHint, process.stderr);
    process.stderr.write('\n');
    this.showPrompt = true;
  }

  warn(msg: string, hint?: string): void {
    if (areTestLogsSuppressed() && this.outputEnabled) return;
    if (this.preparationLines) {
      this.preparationDiagnostic('warning', msg, hint);
      return;
    }
    if (this.preparationFlushed) {
      this.printRuntimePanel('WARNING', msg, 'yellow', hint);
      return;
    }
    if (!this.outputEnabled) return;

    msg = this.stripLegacyPrefix(
      msg,
      'warn',
    );
    const lines = msg.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const formatted =
        this.formatLine(
          lines[i],
          {
            forceWarnPrefix:
              i === 0,
          },
        );

      this.writeLine(
        formatted.text,
        formatted.color,
      );
      if (i < lines.length - 1) process.stdout.write('\n');
      this.addLine(
        formatted.text,
      );
    }
    process.stdout.write('\n');
    this.showPrompt = true;
  }

  clearLine() {
    if (!supportsColor()) return;
    process.stdout.write('\r\x1b[K');
  }

  // ─── Internal helpers ────────────────────────────────────

  private writeLine(line: string, color = '', stream: NodeJS.WriteStream = process.stdout) {
    if (!this.outputEnabled) return;
    if (supportsColor()) {
      if (stream === process.stdout) this.clearLine();
      stream.write(renderTerminalText(line, color ? { color } : {}));
    } else {
      stream.write(line);
    }
  }

  private addLine(text: string, opts: Partial<LoggedLine> = {}) {
    this.previousLines.push({
      text,
      isRaw: opts.isRaw,
      hasPrompt: opts.hasPrompt ?? this.showPrompt,
    });
    if (this.previousLines.length > 200) {
      this.previousLines.splice(0, 100);
    }
  }

  private formatLine(
    line: string,
    options: {
      forceErrorPrefix?: boolean;
      forceWarnPrefix?: boolean;
      forceColor?: string;
    } = {},
  ): {
    text: string;
    color: string;
    hasOwnPrompt: boolean;
  } {
    const errorToken =
      '%error% ';
    const warnToken =
      '%warn% ';
    const shouldPrefixError =
      options.forceErrorPrefix &&
      !line.startsWith(errorToken);
    const shouldPrefixWarn =
      options.forceWarnPrefix &&
      !line.startsWith(warnToken);
    const sourceLine =
      shouldPrefixError
        ? errorToken + line
        : shouldPrefixWarn
          ? warnToken + line
          : line;

    if (
      sourceLine.startsWith(
        errorToken,
      )
    ) {
      return {
        text:
          this.errorPrefix() +
          replacePlaceholders(
            sourceLine.slice(
              errorToken.length,
            ),
          ),
        color:
          options.forceColor ??
          (supportsColor()
            ? 'red'
            : ''),
        hasOwnPrompt: true,
      };
    }

    if (
      sourceLine.startsWith(
        warnToken,
      )
    ) {
      return {
        text:
          this.warnPrefix() +
          replacePlaceholders(
            sourceLine.slice(
              warnToken.length,
            ),
          ),
        color: '',
        hasOwnPrompt: true,
      };
    }

    return {
      text: replacePlaceholders(
        sourceLine,
      ),
      color:
        options.forceColor ?? '',
      hasOwnPrompt: false,
    };
  }

  private stripLegacyPrefix(
    message: string,
    type: 'error' | 'warn',
  ): string {
    const marker =
      type === 'error'
        ? '%error%'
        : '%warn%';

    return message
      .split('\n')
      .map((line) => {
        if (
          line.startsWith(
            marker + ' ',
          )
        ) {
          return line.slice(
            marker.length + 1,
          );
        }

        if (
          LEGACY_LOG_TAG_PREFIX.test(
            line,
          )
        ) {
          return line.replace(
            LEGACY_LOG_TAG_PREFIX,
            '',
          );
        }

        return line.replace(
          LEADING_BADGE_PREFIX,
          '',
        );
      })
      .join('\n');
  }

  private syncPreparationLines(): void {
    if (!this.preparationItems) return;
    const diagnostics = this.preparationDiagnostics ?? [];
    this.preparationLines = [
      PANEL_RULE,
      ...this.preparationItems.map((item) => this.renderPreparationItem(item)),
      ...(diagnostics.length > 0 ? [PANEL_RULE] : []),
      ...diagnostics.flatMap((diagnostic) =>
        this.renderPreparationDiagnostic(diagnostic),
      ),
    ];
    this.updatePreparationView();
  }

  /**
   * Push the latest card to the live surface. When the view reports that it
   * gave up cursor-based editing — the card reached the viewport height or
   * the window shrank beneath it — drop the reference so preparation renders
   * like a narrow terminal from here on: the complete card prints once when
   * preparation flushes, instead of stranding interleaved frames.
   */
  private updatePreparationView(): void {
    if (this.preparationView?.update(this.renderPreparationPanel()) === false) {
      this.preparationView = null;
    }
  }

  /** True once any step failed or an error diagnostic was buffered. */
  hasPreparationErrors(): boolean {
    return this.preparationHasErrors();
  }

  private preparationHasErrors(): boolean {
    return (
      this.preparationDiagnostics?.some((diagnostic) => diagnostic.severity === 'error') === true ||
      this.preparationItems?.some((item) => item.status === 'failed') === true
    );
  }

  /**
   * Two diagnostics describe the same underlying failure when the newer
   * message re-wraps one already recorded: either verbatim (same headline) or
   * through another catch-site template (same first stack frame). Log-then-
   * throw call sites make this easy to regress, so the renderer deduplicates
   * defensively instead of stacking three dumps of one error.
   */
  private isDuplicateErrorDiagnostic(existing: PreparationDiagnostic, message: string): boolean {
    if (existing.severity !== 'error') return false;
    const headline = existing.message.split('\n')[0]?.trim();
    if (headline && message.includes(headline)) return true;
    const frame = /^at .+$/m.exec(existing.message)?.[0];
    return !!frame && message.includes(frame);
  }

  private preparationDiagnostic(
    severity: PreparationDiagnosticSeverity,
    message: string,
    hint?: string,
  ): void {
    this.preparationDiagnostics ??= [];
    const sanitized = this.cleanPreparationMessage(message);

    if (
      severity === 'error' &&
      this.preparationDiagnostics.some((existing) =>
        this.isDuplicateErrorDiagnostic(existing, sanitized),
      )
    ) {
      return;
    }

    const activeItem = severity !== 'hint' && this.preparationActiveLabel
      ? this.preparationItems?.find((item) => item.label === this.preparationActiveLabel)
      : undefined;

    if (activeItem) {
      if (severity === 'error') {
        activeItem.status = 'failed';
      } else if (activeItem.status !== 'failed') {
        activeItem.status = 'warning';
      }
    }

    this.preparationDiagnostics.push({
      severity,
      message: sanitized,
      stepLabel: activeItem?.label,
      hint: hint ?? (severity === 'error' || severity === 'warning'
        ? errorHint(sanitized)
        : undefined),
    });

    this.syncPreparationLines();
  }

  private renderPreparationDiagnostic(diagnostic: PreparationDiagnostic): string[] {
    const rich = this.outputEnabled && process.stdout.isTTY && supportsColor();

    if (diagnostic.severity === 'hint') {
      const symbol = rich
        ? renderTerminalText('↳', { color: PREPARATION_LIGHT_BROWN })
        : '[TIP]';
      const lines = diagnostic.message.split('\n').filter(Boolean);
      const body = lines.length > 0 ? lines : [''];
      return body.map((line, index) => {
        const text = rich ? renderTerminalText(line, { color: PREPARATION_LIGHT_BROWN }) : line;
        return index === 0
          ? `${symbol}  ${text}`
          : `${' '.repeat(rich ? 3 : symbol.length + 2)}${text}`;
      });
    }

    const isError = diagnostic.severity === 'error';
    const symbol = rich
      ? renderTerminalText(isError ? '×' : '!', {
          bold: true,
          color: isError ? 'redBright' : PREPARATION_LIGHT_BROWN,
        })
      : isError
        ? '[ERROR]'
        : '[WARN]';
    // Rich rows use relaxed lowercase badges; plain rows keep [ERROR]/[WARN].
    const labelText = (
      rich
        ? isError ? 'error' : 'heads up'
        : isError ? 'ERROR' : 'WARNING'
    ).padEnd(11);
    const label = rich
      ? renderTerminalText(labelText, {
          bold: true,
          color: isError ? 'redBright' : PREPARATION_LIGHT_BROWN,
        })
      : '';
    const displayStepLabel = diagnostic.stepLabel
      ? rich
        ? this.formatRichStepLabel(diagnostic.stepLabel)
        : diagnostic.stepLabel
      : '';
    const context = diagnostic.stepLabel ? `[${diagnostic.stepLabel}] ` : '';
    const lines = diagnostic.message.split('\n').filter(Boolean);
    const body = lines.length > 0 ? lines : [''];
    const detailIndent = rich
      ? `${' '.repeat(3)}${' '.repeat(labelText.length)} `
      : ' '.repeat(symbol.length + 2);
    const rendered = this.formatRichCompatibilityWarning(
      diagnostic,
      symbol,
      label,
      detailIndent,
      rich,
    ) ?? body.map((line, index) => {
      if (index === 0) {
        const headlineText = rich && displayStepLabel
          ? `${displayStepLabel} · ${line}`
          : `${context}${line}`;
        const headline = rich
          ? renderTerminalText(headlineText, { bold: true, color: isError ? 'redBright' : PREPARATION_LIGHT_BROWN })
          : headlineText;
        return label
          ? `${symbol}  ${label} ${headline}`
          : `${symbol}  ${headline}`;
      }
      // Stack frames and continuation lines read as supporting detail: dim
      // gray, hanging-indented under the headline like the FAILURES panel.
      const detail = rich
        ? renderTerminalText(line, { color: 'gray', dimColor: true })
        : line;
      return `${detailIndent}${detail}`;
    });

    if (diagnostic.hint) {
      const hintSymbol = rich
        ? renderTerminalText('↳', { color: PREPARATION_LIGHT_BROWN })
        : '->';
      const hintText = rich
        ? renderTerminalText(`tip: ${diagnostic.hint}`, { color: PREPARATION_LIGHT_BROWN })
        : `Hint: ${diagnostic.hint}`;
      rendered.push(`${detailIndent}${hintSymbol}  ${hintText}`);
    }

    return rendered;
  }

  /**
   * Formats single-line browser compatibility exclusion summaries into a
   * scannable block while leaving custom multi-line messages untouched.
   */
  private formatRichCompatibilityWarning(
    diagnostic: PreparationDiagnostic,
    symbol: string,
    label: string,
    detailIndent: string,
    rich: boolean,
  ): string[] | null {
    if (diagnostic.severity !== 'warning') return null;
    if (diagnostic.message.includes('\n')) return null;

    const match =
      /^Browser compatibility excluded (\d+) spec file\(s\) and (\d+) source file\(s\) from this browser run(?: \(([^)]+)\))?\.?$/
        .exec(diagnostic.message);
    if (!match) return null;

    const specCount = Number.parseInt(match[1], 10);
    const srcCount = Number.parseInt(match[2], 10);
    const rawBreakdown = match[3] ?? '';
    const specLabel = specCount === 1 ? 'spec' : 'specs';
    const srcLabel = srcCount === 1 ? 'source' : 'sources';
    const stepLabel = diagnostic.stepLabel
      ? this.formatRichStepLabel(diagnostic.stepLabel)
      : '';
    const parts = rawBreakdown
      ? rawBreakdown
          .split(',')
          .map((part) =>
            part
              .trim()
              .replace(/\bvia\s+/i, '')
              .replace(/\bNode-only\b/i, 'node'),
          )
          .filter(Boolean)
      : [];
    const skippedText = `skipped ${specCount} ${specLabel} & ${srcCount} ${srcLabel}`;

    if (!rich) {
      const plainSymbol = '[WARN]'.padEnd(6);
      const plainLabel = 'heads up'.padEnd(11);
      const prefix = `${plainSymbol} ${plainLabel} `;
      const indent = ' '.repeat(prefix.length);
      const headlineText = stepLabel ? `${stepLabel} - browser check` : 'browser check';
      const rows = [
        `${prefix}${headlineText}`,
        `${indent}${skippedText}`,
      ];
      if (parts.length > 0) rows.push(`${indent}${parts.join(' - ')}`);
      return rows;
    }

    const headlineText = stepLabel
      ? `${stepLabel} · browser check`
      : 'browser check';

    const rows = [
      `${symbol}  ${label} ${renderTerminalText(headlineText, { bold: true, color: 'white' })}`,
      `${detailIndent}${renderTerminalText(skippedText, { color: PREPARATION_LIGHT_BROWN })}`,
    ];

    if (parts.length > 0) {
      rows.push(
        `${detailIndent}${renderTerminalText(parts.join(' · '), { color: 'gray' })}`,
      );
    }

    return rows;
  }

  private formatRichPreparationMessage(message: string): string {
    return message
      .replace(/https?:\/\/[^\s)]+/g, (url) =>
        renderTerminalText(url, { color: 'cyan', underline: true }),
      )
      .replace(/(\([^)]+\))/g, (note) =>
        renderTerminalText(note, { color: 'gray' }),
      );
  }

  private formatRichStepLabel(label: string): string {
    const normalized = label.trim().toLowerCase();
    return normalized === 'execute' ? 'run' : normalized;
  }

  private renderPreparationItem(item: PreparationItem): string {
    // Redirected/file output must be ASCII-safe. Do not generate rich Unicode
    // and try to sanitize it afterwards: on Windows the bytes may already have
    // been decoded with the active code page by then (for example ✓ -> тЬУ).
    const rich = this.outputEnabled && process.stdout.isTTY && supportsColor();
    const symbols: Record<PreparationStatus, string> = rich
      ? {
          pending: '·',
          running: '●',
          complete: '✓',
          warning: '!',
          failed: '×',
          skipped: '–',
        }
      : {
          pending: '[ ]',
          running: '[..]',
          complete: '[OK]',
          warning: '[WARN]',
          failed: '[FAIL]',
          skipped: '[SKIP]',
        };
    const colors: Partial<Record<PreparationStatus, InkTextStyle['color']>> = {
      running: 'cyan',
      complete: 'green',
      warning: PREPARATION_LIGHT_BROWN,
      failed: 'red',
      skipped: 'gray',
      pending: 'gray',
    };
    const symbol = rich ? renderTerminalText(symbols[item.status], {
      bold: item.status === 'running' || item.status === 'failed',
      color: colors[item.status],
    }) : symbols[item.status];
    const displayLabel = this.formatRichStepLabel(item.label);
    const labelText = displayLabel.padEnd(11);
    if (!rich) {
      return `${symbol.padEnd(6)} ${labelText} ${item.message}`;
    }
    const label = renderTerminalText(labelText, {
      bold: item.status === 'running' || item.status === 'failed',
      color: item.status === 'running'
        ? 'cyan'
        : item.status === 'warning'
          ? PREPARATION_LIGHT_BROWN
          : item.status === 'failed'
            ? 'red'
            : 'gray',
      dimColor: item.status === 'pending',
    });
    const message = item.status === 'complete'
      ? this.formatRichPreparationMessage(item.message)
      : renderTerminalText(item.message, {
          color: item.status === 'pending' || item.status === 'skipped'
            ? 'gray'
            : item.status === 'warning'
              ? PREPARATION_LIGHT_BROWN
              : item.status === 'failed'
                ? 'red'
                : undefined,
          dimColor: item.status === 'pending',
        });
    return `${symbol}  ${label} ${message}`;
  }

  private cleanPreparationMessage(message: string): string {
    return sanitizeTerminalText(
      replacePlaceholders(
        message.replace(/^%[a-z_]+%\s*/i, ''),
      )
        .replace(LEGACY_LOG_TAG_PREFIX, '')
        .replace(LEADING_BADGE_PREFIX, ''),
    );
  }

  private printStandaloneHint(hint: string, stream: NodeJS.WriteStream = process.stdout): void {
    const rich = supportsColor();
    const line = rich
      ? renderTerminalText(`↳  Hint: ${hint}`, { color: 'yellow' })
      : `-> Hint: ${hint}`;
    this.writeLine(line, '', stream);
    this.addLine(line);
  }

  private printRuntimePanel(title: string, message: string, tone: string, hint?: string): void {
    const lines = message
      .split('\n')
      .map((line) => this.cleanPreparationMessage(line))
      .filter(Boolean);
    const rich = supportsColor();
    // Errors and warnings use the standardized block: bold colored headline,
    // dim gray detail, yellow hint row. Status and tips stay plain rows.
    const structured = (tone === 'red' || tone === 'yellow') && lines.length > 0;
    const rows = structured
      ? [
          renderTerminalText(lines[0], {
            bold: true,
            color: tone === 'red' ? 'redBright' : 'yellowBright',
          }),
          ...lines.slice(1).map((line) =>
            renderTerminalText(line, { color: 'gray', dimColor: true }),
          ),
          ...(hint
            ? [rich
                ? renderTerminalText(`↳  Hint: ${hint}`, { color: 'yellow' })
                : `-> Hint: ${hint}`]
            : []),
        ]
      : lines;
    const panel = renderTerminalPanel(title, rows, tone, rich) + '\n';
    if (tone === 'red') {
      if (this.outputEnabled) process.stderr.write(panel);
      this.addLine(panel, { isRaw: true });
    } else {
      this.printRaw(panel);
    }
  }

  private renderPreparationPanel(): string {
    const rich = this.outputEnabled && process.stdout.isTTY && supportsColor();
    const failed = this.preparationHasErrors();
    const context = rich
      ? this.preparationContext.toLowerCase()
      : this.preparationContext
          .split('·')
          .map(part => part.trim())
          .join(' - ');
    const heading = rich
      ? failed ? 'HIT A SNAG SETTING UP' : 'GETTING THINGS READY'
      : failed ? 'PREPARATION FAILED' : 'GETTING THINGS READY';
    const tone = failed ? 'red' : PREPARATION_LIGHT_BROWN;
    const title = context
      ? rich
        ? this.formatRichPreparationTitle(heading, context, tone)
        : `${heading} - ${context}`
      : heading;

    // Files, pipes and CI captures keep the section boundary, but render it
    // with the plain ASCII panel. This preserves structure without leaking
    // Unicode box drawing, ANSI styling, or interactive cursor controls.
    if (!rich) {
      return renderTerminalPanel(
        title,
        this.preparationLines ?? [],
        tone,
        false,
        true,
      );
    }

    const frameColor = tone;
    return renderTerminalPanel(
      title,
      this.preparationLines ?? [],
      tone,
      true,
      true,
      getMaxWidth(),
      {
        borderStyle: 'round',
        borderColor: frameColor,
        titleColor: frameColor,
        ruleColor: frameColor,
      },
    );
  }

  private formatRichPreparationTitle(
    heading: string,
    context: string,
    tone: string,
  ): string {
    const budget = Math.max(1, getMaxWidth() - 11);
    const minGap = 2;
    const gap = budget - heading.length - context.length;
    const headingColor = tone;
    const coloredContext = renderTerminalText(context, {
      color: 'gray',
    });
    if (gap >= minGap) {
      return `${renderTerminalText(heading, { bold: true, color: headingColor })}${' '.repeat(gap)}${coloredContext}`;
    }
    return `${renderTerminalText(heading, { bold: true, color: headingColor })}  ${renderTerminalText('·', { color: 'gray' })}  ${coloredContext}`;
  }

  private errorPrefix(): string {
    return supportsColor()
      ? renderTerminalText(' ERROR ', { bold: true, color: 'black', backgroundColor: 'red' }) + ' '
      : '[ERROR] ';
  }

  private warnPrefix(): string {
    return supportsColor()
      ? renderTerminalText(' WARN ', { bold: true, color: 'black', backgroundColor: 'yellow' })
      : 'WARN ';
  }

}

// Export a singleton instance for project-wide use
export const logger = new Logger();
