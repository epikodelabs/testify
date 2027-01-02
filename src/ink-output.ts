import { createElement } from 'react';
import { Box, renderToString, Text } from 'ink';
import { getMaxWidth, supportsColor } from './ansi-constants';
import { ANSI_FULL_REGEX, visibleWidth, wrapLine } from './utils';

/** Marks a panel row that should replace, rather than sit inside, side borders. */
export const PANEL_RULE = '\uE000';

/** The presentation boundary for synchronous Node terminal output. */
export interface InkTextStyle {
  color?: string;
  backgroundColor?: string;
  bold?: boolean;
  dimColor?: boolean;
  underline?: boolean;
}

const FOREGROUND: Readonly<Record<string, number>> = {
  black: 30,
  red: 31,
  green: 32,
  yellow: 33,
  blue: 34,
  magenta: 35,
  cyan: 36,
  white: 37,
  gray: 90,
  grey: 90,
  blackBright: 90,
  redBright: 91,
  greenBright: 92,
  yellowBright: 93,
  blueBright: 94,
  magentaBright: 95,
  cyanBright: 96,
  whiteBright: 97,
};

const BACKGROUND: Readonly<Record<string, number>> = {
  black: 40,
  red: 41,
  green: 42,
  yellow: 43,
  blue: 44,
  magenta: 45,
  cyan: 46,
  white: 47,
  gray: 100,
  grey: 100,
  blackBright: 100,
  redBright: 101,
  greenBright: 102,
  yellowBright: 103,
  blueBright: 104,
  magentaBright: 105,
  cyanBright: 106,
  whiteBright: 107,
};

/**
 * Style a terminal fragment without spinning up an Ink/React render tree.
 * Panels and live surfaces still belong to Ink; tiny fragments use ANSI
 * directly because reporters may style hundreds of them per test run.
 */
function pushColorCode(
  codes: number[],
  color: string | undefined,
  palette: Readonly<Record<string, number>>,
  trueColorPrefix: 38 | 48,
): void {
  if (!color) return;
  if (palette[color] !== undefined) {
    codes.push(palette[color]);
    return;
  }
  const hex = /^#([0-9a-f]{6})$/i.exec(color);
  if (hex) {
    const value = Number.parseInt(hex[1], 16);
    codes.push(trueColorPrefix, 2, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff);
  }
}

export function renderTerminalText(
  text: string,
  style: InkTextStyle = {},
): string {
  if (!text || !supportsColor()) return text;

  const codes: number[] = [];
  if (style.bold) codes.push(1);
  if (style.dimColor) codes.push(2);
  if (style.underline) codes.push(4);
  pushColorCode(codes, style.color, FOREGROUND, 38);
  pushColorCode(codes, style.backgroundColor, BACKGROUND, 48);

  return codes.length > 0
    ? `\x1b[${codes.join(';')}m${text}\x1b[0m`
    : text;
}

/**
 * Usable text width inside a full-width panel. Ink's `width` includes the
 * border pair and one cell of horizontal padding on each side, so a row wider
 * than this budget wraps and its overflow lands on a second visual row that
 * row-by-row consumers (the live result table) never read.
 */
export function panelContentWidth(columns = getMaxWidth()): number {
  return Math.max(1, columns - 11);
}

export const PANEL_CONTINUATION_INDENT = 2;

/**
 * Column where a panel row's message starts, so wrapped continuations align
 * under it instead of hugging the border. Step rows look like
 * `×  ERROR        message`; already-indented rows keep their own indent;
 * anything else falls back to a small fixed gutter.
 */
function rowContinuationIndent(line: string): number {
  const clean = line.replace(ANSI_FULL_REGEX, '');
  const prefix = /^\S+\s{2,}\S{1,12}\s+/.exec(clean);
  if (prefix) return prefix[0].length;
  const errorPrefix = /^ *(?:✕|\[ERROR\]) /.exec(clean);
  if (errorPrefix) return errorPrefix[0].length;
  const leading = /^ +/.exec(clean);
  return leading ? leading[0].length : PANEL_CONTINUATION_INDENT;
}

/**
 * Pre-wrap panel rows to the renderer's content budget. Ink would otherwise
 * wrap overflowing rows at arbitrary token boundaries with no hanging indent,
 * which shreds multi-line build diagnostics (nested error frames included)
 * and desynchronizes row-based live redraws. The plain renderer wraps at its
 * own inner width, which is wider than Ink's (it has no padding cells).
 */
function wrapPanelRows(lines: readonly string[], budget: number): string[] {
  const contentWidth = Math.max(1, budget);
  return lines.flatMap((line) =>
    line === PANEL_RULE
      ? [line]
      : wrapLine(line, contentWidth, rowContinuationIndent(line), 'word'),
  );
}

function renderPlainPanel(
  title: string,
  lines: readonly string[],
  fullWidth: boolean,
  columns: number,
): string {
  const maxWidth = Math.max(24, columns);
  const contentWidth = Math.max(
    visibleWidth(title),
    ...lines.filter((line) => line !== PANEL_RULE).map((line) => visibleWidth(line)),
  );
  // Keep a small right margin for a live panel. Some Windows terminals wrap
  // a box border at (or very near) the final column, which shifts a
  // subsequent cursor-based redraw down and leaves duplicate borders behind.
  const innerWidth = fullWidth
    ? maxWidth - 7
    : Math.min(Math.max(contentWidth, visibleWidth(title)), maxWidth - 4);
  const border = `+${'-'.repeat(innerWidth + 2)}+`;
  const rule = `+${'-'.repeat(innerWidth + 2)}+`;
  const row = (value: string) =>
    `| ${value}${' '.repeat(Math.max(0, innerWidth - visibleWidth(value)))} |`;

  return [
    border,
    row(title),
    ...wrapPanelRows(lines, innerWidth)
      .map((line) => (line === PANEL_RULE ? rule : row(line.replace(ANSI_FULL_REGEX, '')))),
    border,
  ].join('\n');
}

export interface TerminalPanelOptions {
  borderStyle?: 'round' | 'single';
  borderColor?: string;
  titleColor?: string;
  ruleColor?: string;
}

/** A compact Ink panel used for reporter milestones and result summaries. */
export function renderTerminalPanel(
  title: string,
  lines: readonly string[],
  tone: string = 'cyan',
  rich = supportsColor(),
  fullWidth = true,
  columns = getMaxWidth(),
  options: TerminalPanelOptions = {},
): string {
  if (!rich || !supportsColor()) return renderPlainPanel(title, lines, fullWidth, columns);

  const borderStyle = options.borderStyle ?? 'round';
  const borderColor = options.borderColor ?? tone;
  const titleColor = options.titleColor ?? tone;
  const ruleColor = options.ruleColor ?? tone;
  const isHexBorder = /^#[0-9a-f]{6}$/i.test(borderColor);
  const rendered = renderToString(
    createElement(
      Box,
      {
        borderStyle,
        ...(isHexBorder ? {} : { borderColor }),
        flexDirection: 'column',
        paddingX: 1,
        // Ink's declared width includes the border differently from our plain
        // renderer. Reserve a full five-cell margin so the right border never
        // autowraps and invalidates cursor-up live footer updates.
        ...(fullWidth ? { width: columns - 7 } : {}),
      },
      createElement(Text, { bold: true, color: titleColor }, title),
      ...wrapPanelRows(lines, panelContentWidth(columns)).map((line, index) =>
        createElement(Text, { key: index }, line),
      ),
    ),
    { columns },
  );

  const renderedLines = rendered.split('\n');
  const panelWidth = Math.max(
    4,
    ...renderedLines.map((line) => visibleWidth(line)),
  );
  const connectedRule = renderTerminalText(
    `├${'─'.repeat(Math.max(1, panelWidth - 2))}┤`,
    { color: ruleColor },
  );
  const colorBorderGlyph = (line: string): string => {
    if (!isHexBorder) return line;
    if (/^[┌╭─┐╮└╰┘╯]+$/.test(line)) {
      return renderTerminalText(line, { color: borderColor });
    }
    const left = line[0];
    const right = line[line.length - 1];
    if ((left === '│' || left === '┃') && (right === '│' || right === '┃')) {
      return (
        renderTerminalText(left, { color: borderColor }) +
        line.slice(1, -1) +
        renderTerminalText(right, { color: borderColor })
      );
    }
    return line;
  };
  return renderedLines
    .map((line) => (line.includes(PANEL_RULE) ? connectedRule : colorBorderGlyph(line)))
    .join('\n');
}

/** A small persistent terminal surface for reporter-owned live output. */
export interface LiveTerminalView {
  /**
   * Apply the next frame. Returns false once the view has given up
   * cursor-based editing — the frame reached the viewport height, or the
   * viewport shrank beneath the current frame — because cursor-up sequences
   * can no longer reach its top rows. Callers must switch to their
   * append-only path; every later call is a no-op returning false.
   */
  update(text: string): boolean;
  replace(text: string): boolean;
  stop(preserve?: boolean): void;
}

const CURSOR_SAVE = '\x1b[s';
const CURSOR_RESTORE = '\x1b[u';
const CLEAR_LINE = '\x1b[2K';
const DISABLE_AUTO_WRAP = '\x1b[?7l';
const ENABLE_AUTO_WRAP = '\x1b[?7h';

export function writeTerminalFrame(text: string, write = (frame: string) => process.stdout.write(frame)): void {
  write(DISABLE_AUTO_WRAP + text.replace(/\n/g, '\r\n') + ENABLE_AUTO_WRAP);
}

function cursorUp(lines: number): string {
  return lines > 0 ? `\x1b[${lines}A` : '';
}

function moveRight(columns: number): string {
  return columns > 0 ? `\x1b[${columns}C` : '';
}

/**
 * Keeps a rendered panel on screen without asking Ink/React to reconcile the
 * entire tree for every spec result. Same-height updates are diffed by row.
 * When a row only grows (the common suite-glyph case), only the appended
 * suffix is written. Other changed rows are replaced in place. A structural
 * height change falls back to replacing the live surface once.
 */
export function startLiveTerminalView(initialText: string): LiveTerminalView {
  let previousText = initialText;
  let previousLines = initialText.split('\n');
  let abandoned = false;

  // Cursor-up arithmetic can only reach rows that are still on the visible
  // screen. Once a frame fills the viewport, its top rows live in scrollback:
  // every cursor-up sequence clamps at the viewport's top row, so successive
  // edits overwrite that one row and replacement frames stack beneath stale
  // fragments instead of replacing them. The view refuses to enter that
  // state — on any growth that would reach the viewport height, and on any
  // edit after the window shrank beneath the current frame — and hands
  // output back to the caller's append-only path, which prints one complete
  // panel instead of interleaved rows. `rows` is Infinity when unknown,
  // preserving the old behavior for environments that never report it.
  const viewportRows = (): number => {
    const rows = process.stdout.rows;
    return typeof rows === 'number' && rows > 0 ? rows : Infinity;
  };

  const abandon = (): void => {
    abandoned = true;
    if (previousLines.length < viewportRows()) {
      // The current frame is still fully on screen: erase it so the caller's
      // next append-only panel starts on a clean line instead of stacking
      // beneath a duplicate of this frame.
      const up = Math.max(0, previousLines.length - 1);
      process.stdout.write(`\r${cursorUp(up)}\x1b[J`);
    } else {
      // Its top rows are already in scrollback and unreachable. Leave the
      // frame alone and move to a fresh line for the append-only output.
      process.stdout.write('\n');
    }
  };

  // Every view write happens with auto-wrap (DECAWM) disabled and is restored
  // before the write returns. When the reported terminal width overstates the
  // real one — a Windows console whose buffer stays wider than its window
  // after a resize — a row's trailing character lands on the physical last
  // column. With wrapping enabled the cursor then advances an extra physical
  // line per row, so the `\r` + cursor-up arithmetic below counts from rows
  // that only exist on screen: successive frames interleave instead of
  // replacing, stranding step rows and duplicate borders mid-panel. Disabled,
  // the trailing character simply overwrites the last column, each logical
  // row occupies exactly one physical line, and the redraw arithmetic stays
  // honest. Explicit `\r\n` separators keep every row starting at column 0,
  // which LF alone does not guarantee while wrapping is off. Restoring wrap
  // between writes means output from other writers keeps its normal wrapping.
  writeTerminalFrame('\r' + initialText);

  const replaceSurface = (nextText: string, nextLines: string[]) => {
    const up = Math.max(0, previousLines.length - 1);
    process.stdout.write(
      `\r${cursorUp(up)}\x1b[J`,
    );
    writeTerminalFrame('\r' + nextText);
    previousText = nextText;
    previousLines = nextLines;
  };

  return {
    update: (nextText) => {
      if (abandoned) return false;
      if (nextText === previousText) return true;

      const nextLines = nextText.split('\n');
      // Either this growth would fill the viewport, or the viewport shrank
      // beneath the current frame. In both states the top rows are no longer
      // addressable, so give up before an edit clamps to the viewport's top
      // row and clobbers it.
      if (nextLines.length >= viewportRows()) {
        abandon();
        return false;
      }
      if (nextLines.length !== previousLines.length) {
        // A panel which only gains body rows can grow from its bottom border.
        // This is both cheaper and more reliable on Windows terminals than
        // repainting upward from a cursor whose wrapped-row position varies.
        const sharedHeaderLength = previousLines.length - 1;
        const growsFromBottom =
          nextLines.length > previousLines.length &&
          previousLines.slice(0, sharedHeaderLength).every(
            (line, index) => line === nextLines[index],
          ) &&
          previousLines[previousLines.length - 1] === nextLines[nextLines.length - 1];

        if (growsFromBottom) {
          const addedLines = nextLines.slice(sharedHeaderLength, -1);
          process.stdout.write(
            DISABLE_AUTO_WRAP +
              `\r${CLEAR_LINE}\r${addedLines.join('\r\n')}\r\n${nextLines[nextLines.length - 1]}` +
              ENABLE_AUTO_WRAP,
          );
          previousText = nextText;
          previousLines = nextLines;
          return true;
        }
        replaceSurface(nextText, nextLines);
        return true;
      }

      const lastLineIndex = previousLines.length - 1;
      let output = CURSOR_SAVE;
      let changed = false;

      for (let index = 0; index < nextLines.length; index++) {
        const previous = previousLines[index];
        const next = nextLines[index];
        if (previous === next) continue;

        changed = true;
        output += CURSOR_RESTORE;
        output += `\r${cursorUp(lastLineIndex - index)}`;

        if (next.startsWith(previous)) {
          output += moveRight(visibleWidth(previous));
          output += next.slice(previous.length);
        } else {
          output += `${CLEAR_LINE}\r${next}`;
        }
      }

      if (changed) {
        output += CURSOR_RESTORE;
        process.stdout.write(DISABLE_AUTO_WRAP + output + ENABLE_AUTO_WRAP);
      }

      previousText = nextText;
      previousLines = nextLines;
      return true;
    },
    replace: (nextText) => {
      if (abandoned) return false;
      const nextLines = nextText.split('\n');
      if (nextLines.length >= viewportRows()) {
        abandon();
        return false;
      }
      replaceSurface(nextText, nextLines);
      return true;
    },
    stop: (preserve = false) => {
      // Once abandoned, the cursor's relationship to the frame is no longer
      // trusted; erasing would clamp and clear the wrong region.
      if (abandoned) return;
      if (!preserve) {
        if (previousLines.length < viewportRows()) {
          const up = Math.max(0, previousLines.length - 1);
          process.stdout.write(`\r${cursorUp(up)}\x1b[J`);
        } else {
          // The frame's top rows are in scrollback (the window shrank after
          // the last edit). Erasing would clamp mid-frame; hand the caller a
          // fresh line instead.
          process.stdout.write('\n');
        }
      }
    },
  };
}
