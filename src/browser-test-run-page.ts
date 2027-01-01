// Standalone minimalistic browser test report with asymmetrical rainbow botanical ornaments.
// Paper canvas, hairline dividers, common font stacks, zero fixed backdrops.
function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function getTestRunPageStyles(): string {
  return `<style>
:root {
  --tf-canvas: #faf9f6;
  --tf-surface: #ffffff;
  --tf-surface-soft: #f3f1ec;
  --tf-surface-tint: #f7f6f1;
  --tf-rule: #e5e2da;
  --tf-rule-soft: #efece5;
  --tf-rule-strong: #cfcac0;
  --tf-ink: #1f1e1c;
  --tf-ink-secondary: #5c5952;
  --tf-ink-muted: #78746c;
  --tf-green: #2e5e4e;
  --tf-green-soft: #edf3ef;
  --tf-amber: #966820;
  --tf-amber-soft: #f8f2e6;
  --tf-red: #9b3a32;
  --tf-red-soft: #f8ece9;
  --tf-font-serif: Georgia, "Times New Roman", serif;
  --tf-font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  --tf-font-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
}
*, *::before, *::after {
  box-sizing: border-box;
}
html, body {
  min-height: 100%;
}
body {
  margin: 0;
  padding: 0 24px 64px;
  min-height: 100vh;
  background: var(--tf-canvas);
  color: var(--tf-ink);
  font-family: var(--tf-font-sans);
  -webkit-font-smoothing: antialiased;
}
.testify-run-stage [hidden],
.testify-run-hint[hidden] {
  display: none !important;
}
body > .jasmine_html-reporter {
  display: none !important;
}
.testify-run-stage {
  position: relative;
  max-width: 760px;
  margin: 0 auto;
  padding-top: 52px;
  overflow: visible;
}
.testify-run-stage > *:not(.testify-run-corner):not(.testify-run-sprig) {
  position: relative;
  z-index: 1;
}
.testify-run-corner {
  position: absolute;
  top: 18px;
  right: 22px;
  width: 148px;
  height: 148px;
  opacity: 0.52;
  transform: rotate(-16deg);
  pointer-events: none;
  z-index: 0;
}
.testify-run-sprig {
  position: absolute;
  bottom: 8px;
  left: -12px;
  width: 200px;
  height: 106px;
  opacity: 0.55;
  transform: rotate(4deg);
  pointer-events: none;
  z-index: 0;
}
.testify-run-header {
  margin: 0 0 38px;
  padding-right: 200px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--tf-rule);
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
}
.testify-run-header__brand {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
}
.testify-run-header__eyebrow {
  margin: 0 0 2px;
  color: var(--tf-ink-muted);
  font-size: 12.5px;
  letter-spacing: 0.02em;
}
.testify-run-header__title {
  margin: 0;
  font-family: var(--tf-font-serif);
  font-size: 36px;
  font-weight: 500;
  line-height: 1.1;
  letter-spacing: -0.01em;
  color: var(--tf-ink);
  text-wrap: balance;
}
.testify-run-header__sep {
  color: var(--tf-rule-strong);
}
.testify-run-header__meta {
  margin: 0;
  color: var(--tf-ink-muted);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.testify-report {
  position: relative;
  z-index: 1;
}
.testify-running {
  display: flex;
  flex-direction: column;
  gap: 11px;
  padding: 16px 0 14px;
  border-bottom: 1px solid var(--tf-rule);
}
.testify-running__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
}
.testify-running__title {
  margin: 0;
  color: var(--tf-ink);
  font-size: 14px;
  font-weight: 500;
  line-height: 1.4;
}
.testify-running__meta {
  margin: 0;
  color: var(--tf-ink-muted);
  font-family: var(--tf-font-mono);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.testify-running__track {
  height: 3px;
  border-radius: 2px;
  background: var(--tf-surface-soft);
  overflow: hidden;
}
.testify-running__fill {
  display: block;
  width: 0%;
  height: 100%;
  background: var(--tf-green);
  transition: width 180ms ease;
}
.testify-summary {
  --status: var(--tf-green);
  padding: 16px 0 14px;
  border-bottom: 1px solid var(--tf-rule);
}
.testify-summary[data-status="failed"] {
  --status: var(--tf-red);
}
.testify-summary[data-status="empty"] {
  --status: var(--tf-ink-muted);
}
.testify-summary__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
}
.testify-summary__headline {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: 0;
  color: var(--tf-ink);
  font-size: 14px;
  font-weight: 500;
  line-height: 1.4;
}
.testify-summary__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--status);
  flex-shrink: 0;
}
.testify-summary__time {
  margin: 0;
  color: var(--tf-ink-muted);
  font-family: var(--tf-font-mono);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.testify-summary__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 3px 6px;
  margin: 5px 0 0 16px;
  color: var(--tf-ink-muted);
  font-size: 12.5px;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
}
.testify-metric {
  appearance: none;
  margin: 0;
  padding: 0;
  border: 0;
  border-bottom: 1px dotted var(--tf-rule-strong);
  border-radius: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  line-height: inherit;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}
.testify-metric:hover {
  border-bottom-color: currentColor;
  border-bottom-style: solid;
}
.testify-metric[aria-pressed="true"] {
  border-bottom-color: currentColor;
  border-bottom-style: solid;
}
.testify-metric:focus-visible {
  outline: 2px solid var(--tf-green);
  outline-offset: 2px;
  border-radius: 2px;
}
.testify-meta-sep {
  color: var(--tf-rule-strong);
}
.testify-count--passed { color: var(--tf-green); }
.testify-count--failed { color: var(--tf-red); }
.testify-count--pending { color: var(--tf-amber); }
.testify-seed {
  color: var(--tf-ink-muted);
  font-family: var(--tf-font-mono);
  font-size: 11.5px;
  text-decoration: none;
  border-bottom: 1px dotted var(--tf-rule-strong);
}
.testify-seed:hover {
  color: var(--tf-green);
  border-bottom-color: var(--tf-green);
}
.testify-summary__meter {
  display: flex;
  gap: 2px;
  height: 3px;
  margin: 12px 0 0;
  border-radius: 2px;
  background: var(--tf-surface-soft);
  overflow: hidden;
}
.testify-summary__meter span {
  display: block;
  height: 100%;
}
.testify-meter__passed { background: var(--tf-green); }
.testify-meter__failed { background: var(--tf-red); }
.testify-meter__pending { background: #c0923f; }
.testify-meter__excluded { background: var(--tf-rule-strong); }
.testify-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  border-bottom: 1px solid var(--tf-rule);
}
.testify-tabs {
  display: flex;
  align-items: baseline;
  gap: 18px;
}
.testify-tab {
  appearance: none;
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  margin-bottom: -1px;
  padding: 12px 0 9px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--tf-ink-secondary);
  font-family: var(--tf-font-sans);
  font-size: 13.5px;
  line-height: 1.2;
  cursor: pointer;
}
.testify-tab:hover {
  color: var(--tf-ink);
}
.testify-tab[aria-selected="true"] {
  border-bottom-color: var(--tf-green);
  color: var(--tf-ink);
  font-weight: 500;
}
.testify-tab__count {
  color: var(--tf-ink-muted);
  font-family: var(--tf-font-mono);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}
.testify-tab--failures[aria-selected="true"] {
  border-bottom-color: var(--tf-red);
}
.testify-tab--failures .testify-tab__count {
  color: var(--tf-red);
}
.testify-chevron {
  width: 9px;
  height: 9px;
  color: currentColor;
  transition: transform 140ms ease;
  flex-shrink: 0;
}
.testify-panel[hidden] {
  display: none !important;
}
.testify-metric-panel {
  padding: 16px 0 10px;
}
.testify-metric-panel[hidden] {
  display: none !important;
}
.testify-metric-panel__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 2px;
}
.testify-metric-panel__title {
  margin: 0;
  color: var(--tf-ink);
  font-family: var(--tf-font-serif);
  font-size: 19px;
  font-weight: 500;
  line-height: 1.25;
}
.testify-metric-panel__count {
  margin: 0;
  color: var(--tf-ink-muted);
  font-family: var(--tf-font-mono);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.testify-metric-table {
  width: 100%;
  border-collapse: collapse;
}
.testify-metric-table th {
  padding: 11px 0 8px;
  border-bottom: 1px solid var(--tf-rule);
  color: var(--tf-ink-muted);
  font-size: 11.5px;
  font-weight: 400;
  text-align: left;
  white-space: nowrap;
}
.testify-metric-table td {
  padding: 9px 0;
  border-top: 1px solid var(--tf-rule-soft);
  color: var(--tf-ink-secondary);
  font-size: 13px;
  line-height: 1.45;
  vertical-align: baseline;
}
.testify-metric-table tbody tr:first-child td {
  border-top: 0;
}
.testify-metric-table th.testify-metric__num,
.testify-metric-table td.testify-metric__num,
.testify-metric-table th.testify-metric__duration-col,
.testify-metric-table td.testify-metric__duration-col {
  text-align: right;
}
.testify-metric__num {
  width: 76px;
  white-space: nowrap;
}
.testify-metric__duration-col {
  width: 142px;
  white-space: nowrap;
}
.testify-metric__name {
  color: var(--tf-ink-secondary);
  text-decoration: none;
}
.testify-metric__name:hover {
  color: var(--tf-ink);
  text-decoration: underline;
  text-underline-offset: 3px;
}
.testify-metric__note {
  margin: 1px 0 0;
  color: var(--tf-ink-muted);
  font-size: 12px;
  line-height: 1.45;
}
.testify-metric__duration {
  color: var(--tf-ink-muted);
  font-family: var(--tf-font-mono);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.testify-sort {
  appearance: none;
  display: inline-flex;
  align-items: baseline;
  justify-content: flex-start;
  gap: 4px;
  width: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.testify-metric-table th.testify-metric__duration-col .testify-sort,
.testify-metric-table th.testify-metric__num .testify-sort {
  justify-content: flex-end;
}
.testify-sort:hover {
  color: var(--tf-ink);
}
.testify-sort:focus-visible {
  outline: 2px solid var(--tf-green);
  outline-offset: 2px;
  border-radius: 2px;
}
.testify-sort__indicator {
  color: var(--tf-rule-strong);
  font-family: var(--tf-font-mono);
  font-size: 10px;
  line-height: 1;
}
.testify-metric-table th[aria-sort="ascending"] .testify-sort,
.testify-metric-table th[aria-sort="descending"] .testify-sort {
  color: var(--tf-ink);
}
.testify-metric-table th[aria-sort="ascending"] .testify-sort__indicator,
.testify-metric-table th[aria-sort="descending"] .testify-sort__indicator {
  color: var(--tf-ink-secondary);
}
.testify-suite {
  margin: 0;
  padding: 17px 0 11px;
  border-bottom: 1px solid var(--tf-rule);
}
.testify-suite:last-child {
  padding-bottom: 4px;
  border-bottom: 0;
}
.testify-suite__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 7px;
}
.testify-suite__title {
  margin: 0;
  color: var(--tf-green);
  font-family: var(--tf-font-serif);
  font-size: 20px;
  font-weight: 500;
  line-height: 1.25;
}
.testify-suite--failed > .testify-suite__head > .testify-suite__title {
  color: var(--tf-red);
}
.testify-suite__title a {
  color: inherit;
  text-decoration: none;
}
.testify-suite__title a:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.testify-suite__meta {
  display: flex;
  align-items: baseline;
  gap: 6px;
  flex-shrink: 0;
  color: var(--tf-ink-muted);
  font-size: 11.5px;
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.testify-suite__count--passed { color: var(--tf-green); }
.testify-suite__count--failed { color: var(--tf-red); }
.testify-suite__count--pending { color: var(--tf-amber); }
.testify-suite__count--excluded { color: var(--tf-ink-muted); }
.testify-suite__time {
  color: var(--tf-ink-muted);
  font-family: var(--tf-font-mono);
  font-size: 11px;
}
.testify-suite__sep {
  color: var(--tf-rule-strong);
}
.testify-specs {
  list-style: none;
  margin: 0;
  padding: 0;
}
.testify-spec {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 5px 0;
}
.testify-spec__mark {
  flex: 0 0 8px;
  color: var(--tf-green);
  font-size: 14px;
  line-height: 1;
  text-align: center;
}
.testify-spec--failed .testify-spec__mark { color: var(--tf-red); }
.testify-spec--pending .testify-spec__mark { color: var(--tf-amber); }
.testify-spec--excluded .testify-spec__mark { color: var(--tf-rule-strong); }
.testify-spec--running .testify-spec__mark { color: var(--tf-amber); }
.testify-spec__body {
  flex: 1 1 auto;
  min-width: 0;
}
.testify-spec__name {
  color: var(--tf-ink-secondary);
  font-size: 13.5px;
  line-height: 1.5;
  text-decoration: none;
}
.testify-spec__name:hover {
  color: var(--tf-ink);
  text-decoration: underline;
  text-underline-offset: 3px;
}
.testify-spec--failed .testify-spec__name { color: var(--tf-red); }
.testify-spec--excluded .testify-spec__name { color: var(--tf-ink-muted); }
.testify-spec__note {
  margin: 1px 0 0;
  color: var(--tf-ink-muted);
  font-size: 12px;
  line-height: 1.45;
}
.testify-spec__duration {
  flex: 0 0 auto;
  color: var(--tf-ink-muted);
  font-family: var(--tf-font-mono);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.testify-spec__status {
  flex: 0 0 58px;
  text-align: right;
  color: var(--tf-green);
  font-size: 11.5px;
  line-height: 1.4;
  white-space: nowrap;
}
.testify-spec--failed .testify-spec__status { color: var(--tf-red); }
.testify-spec--pending .testify-spec__status { color: var(--tf-amber); }
.testify-spec--excluded .testify-spec__status { color: var(--tf-ink-muted); }
.testify-spec--running .testify-spec__status { color: var(--tf-amber); }
.testify-suite--nested {
  margin: 8px 0 0 18px;
  padding: 8px 0 4px 16px;
  border-bottom: 0;
  border-left: 1px solid var(--tf-rule);
}
.testify-suite--nested > .testify-suite__head {
  margin-bottom: 4px;
}
.testify-suite--nested .testify-suite__title {
  font-size: 17px;
}
.testify-failures {
  padding-bottom: 6px;
}
.testify-failure {
  padding: 18px 0;
  border-bottom: 1px solid var(--tf-rule);
}
.testify-failure:last-child {
  border-bottom: 0;
}
.testify-failure__head {
  display: flex;
  align-items: baseline;
  gap: 10px;
}
.testify-failure__icon {
  flex: 0 0 8px;
  color: var(--tf-red);
  font-size: 14px;
  line-height: 1;
  text-align: center;
}
.testify-failure__identity {
  flex: 1 1 auto;
  min-width: 0;
}
.testify-failure__path {
  margin: 0 0 2px;
  color: var(--tf-ink-muted);
  font-size: 12px;
  line-height: 1.4;
}
.testify-failure__title {
  margin: 0;
  color: var(--tf-red);
  font-family: var(--tf-font-serif);
  font-size: 19px;
  font-weight: 500;
  line-height: 1.3;
}
.testify-failure__title a {
  color: inherit;
  text-decoration: none;
}
.testify-failure__title a:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.testify-failure__time {
  flex-shrink: 0;
  color: var(--tf-ink-muted);
  font-family: var(--tf-font-mono);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.testify-failure__messages {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 9px 0 0 18px;
}
.testify-failure__message {
  color: var(--tf-red);
  font-family: var(--tf-font-mono);
  font-size: 12px;
  line-height: 1.65;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.testify-failure__stack > summary {
  list-style: none;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--tf-ink-muted);
  font-size: 11.5px;
  user-select: none;
}
.testify-failure__stack > summary::-webkit-details-marker {
  display: none;
}
.testify-failure__stack > summary:hover {
  color: var(--tf-ink);
}
.testify-failure__stack[open] > summary .testify-chevron {
  transform: rotate(90deg);
}
.testify-failure__stack pre {
  margin: 6px 0 0;
  padding: 10px 12px;
  border-top: 1px solid var(--tf-rule);
  border-bottom: 1px solid var(--tf-rule);
  background: var(--tf-surface-tint);
  color: var(--tf-ink-secondary);
  font-family: var(--tf-font-mono);
  font-size: 11px;
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.testify-perf__stats {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 28px;
  padding: 16px 0 14px;
  border-bottom: 1px solid var(--tf-rule);
}
.testify-perf-card {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.testify-perf-card__label {
  margin: 0;
  color: var(--tf-ink-muted);
  font-size: 12px;
}
.testify-perf-card__value {
  margin: 0;
  color: var(--tf-ink);
  font-family: var(--tf-font-mono);
  font-size: 13px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.testify-perf__table {
  width: 100%;
  border-collapse: collapse;
}
.testify-perf__table th {
  padding: 11px 0 8px;
  border-bottom: 1px solid var(--tf-rule);
  color: var(--tf-ink-muted);
  font-size: 11.5px;
  font-weight: 400;
  text-align: left;
}
.testify-perf__table th.testify-perf__duration-col,
.testify-perf__table td.testify-perf__duration-col {
  text-align: right;
}
.testify-perf__table td {
  padding: 9px 0;
  border-top: 1px solid var(--tf-rule-soft);
  color: var(--tf-ink-secondary);
  font-size: 13px;
  line-height: 1.45;
  vertical-align: middle;
}
.testify-perf__table tbody tr:first-child td {
  border-top: 0;
}
.testify-perf__name {
  color: inherit;
  text-decoration: none;
}
.testify-perf__name:hover {
  color: var(--tf-ink);
  text-decoration: underline;
  text-underline-offset: 3px;
}
.testify-perf__duration-col {
  width: 156px;
  white-space: nowrap;
}
.testify-perf__duration-value {
  color: var(--tf-ink-muted);
  font-family: var(--tf-font-mono);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.testify-perf__bar {
  display: inline-block;
  width: 52px;
  height: 3px;
  margin-left: 9px;
  border-radius: 2px;
  background: var(--tf-surface-soft);
  overflow: hidden;
  vertical-align: middle;
}
.testify-perf__bar span {
  display: block;
  height: 100%;
  background: var(--tf-green);
  opacity: 0.56;
}
.testify-empty {
  padding: 28px 0;
  color: var(--tf-ink-muted);
  font-size: 13px;
  text-align: center;
}
.testify-run-divider {
  margin: 28px 0 0;
  line-height: 0;
}
.testify-run-divider svg {
  display: block;
  width: 100%;
  height: 16px;
}
.testify-run-hint {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 4px;
  margin: -24px auto 14px;
  padding-top: 0;
  color: var(--tf-ink-muted);
  font-family: var(--tf-font-sans);
  font-size: 12.5px;
  letter-spacing: 0.01em;
  text-align: center;
}
.testify-run-hint kbd {
  display: inline-block;
  padding: 1px 6px;
  border: 1px solid var(--tf-rule-strong);
  border-bottom-width: 2px;
  border-radius: 5px;
  background: var(--tf-surface-soft);
  color: var(--tf-ink-secondary);
  font-family: var(--tf-font-mono);
  font-size: 11px;
  line-height: 1.5;
}
/* Compact snapshot styling used by the preview server's static report. */
.testify-run-stage > .jasmine_html-reporter {
  margin: 24px 0 0;
  padding: 0;
  background: transparent;
  color: var(--tf-ink);
  font-family: var(--tf-font-sans);
  font-size: 14px;
  line-height: 1.6;
}
.testify-run-stage > .jasmine_html-reporter:empty {
  display: none;
}
.testify-run-stage > .jasmine_html-reporter a {
  color: var(--tf-ink);
  text-decoration: none;
}
.testify-run-stage > .jasmine_html-reporter a:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.testify-run-stage > .jasmine_html-reporter .jasmine-banner {
  margin: 0 0 18px;
  padding: 0;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
}
.testify-run-stage > .jasmine_html-reporter .jasmine-title {
  font-family: var(--tf-font-serif);
  font-size: 20px;
  font-weight: 500;
  color: var(--tf-ink);
}
.testify-run-stage > .jasmine_html-reporter .jasmine-version {
  margin-left: 8px;
  font-family: var(--tf-font-mono);
  font-size: 12px;
  color: var(--tf-ink-muted);
  font-variant-numeric: tabular-nums;
}
.testify-run-stage > .jasmine_html-reporter .jasmine-duration {
  margin: 0;
  font-family: var(--tf-font-mono);
  font-size: 12px;
  color: var(--tf-ink-muted);
  font-variant-numeric: tabular-nums;
}
.testify-run-stage > .jasmine_html-reporter .jasmine-overall-result {
  margin: 0 0 16px;
  padding: 12px 0;
  border-top: 1px solid var(--tf-rule);
  border-bottom: 1px solid var(--tf-rule);
  background: transparent;
  color: var(--tf-ink);
  font-size: 14px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.testify-run-stage > .jasmine_html-reporter .jasmine-overall-result.jasmine-passed { color: var(--tf-green); }
.testify-run-stage > .jasmine_html-reporter .jasmine-overall-result.jasmine-failed { color: var(--tf-red); }
.testify-run-stage > .jasmine_html-reporter .jasmine-suite {
  list-style: none;
  margin: 0;
  padding: 16px 0;
  border-top: 1px solid var(--tf-rule);
}
.testify-run-stage > .jasmine_html-reporter .jasmine-suite-detail {
  margin-bottom: 8px;
  font-family: var(--tf-font-serif);
  font-size: 19px;
  font-weight: 500;
  color: var(--tf-ink);
}
.testify-run-stage > .jasmine_html-reporter .jasmine-specs {
  list-style: none;
  margin: 0;
  padding: 0;
}
.testify-run-stage > .jasmine_html-reporter .jasmine-specs li {
  padding: 4px 0;
  font-size: 13px;
}
.testify-run-stage > .jasmine_html-reporter .jasmine-specs li.jasmine-passed a { color: var(--tf-ink-secondary); }
.testify-run-stage > .jasmine_html-reporter .jasmine-specs li.jasmine-failed a { color: var(--tf-red); }
.testify-run-stage > .jasmine_html-reporter .jasmine-specs li.jasmine-pending a { color: var(--tf-amber); }
.testify-run-footer {
  margin-top: 26px;
  padding-top: 18px;
  border-top: 1px solid var(--tf-rule);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  color: var(--tf-ink-muted);
  font-size: 12.5px;
}
@media (max-width: 640px) {
  body {
    padding: 0 18px 48px;
  }
  .testify-run-stage {
    padding-top: 34px;
  }
  .testify-run-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    margin-bottom: 30px;
    padding-right: 124px;
  }
  .testify-run-header__title {
    font-size: 30px;
  }
  .testify-run-corner {
    top: 12px;
    right: 12px;
    width: 104px;
    height: 104px;
    opacity: 0.46;
  }
  .testify-summary__row {
    flex-direction: column;
    gap: 3px;
  }
  .testify-summary__meta {
    margin-left: 16px;
  }
  .testify-metric-panel__head {
    flex-direction: column;
    gap: 2px;
  }
  .testify-metric__num {
    width: 56px;
  }
  .testify-metric__duration-col {
    width: 96px;
  }
  .testify-toolbar {
    align-items: center;
  }
  .testify-suite__head {
    flex-direction: column;
    align-items: flex-start;
    gap: 3px;
  }
  .testify-suite__meta {
    white-space: normal;
  }
  .testify-spec__status {
    flex-basis: 50px;
  }
  .testify-failure__messages {
    margin-left: 18px;
  }
  .testify-perf__stats {
    gap: 6px 20px;
  }
  .testify-perf__duration-col {
    width: 104px;
  }
  .testify-perf__bar {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .testify-run-stage *,
  .testify-run-stage *::before,
  .testify-run-stage *::after {
    animation: none !important;
    transition: none !important;
  }
}
</style>`;
}

export function getTestRunPageExitScript(): string {
  return `(function () {
  let armed = false;
  let exiting = false;
  let armTimer = null;
  function arm() {
    if (armed || !window.jasmineFinished) return;
    armed = true;
    if (armTimer) clearInterval(armTimer);
    armTimer = null;
    const hint = document.getElementById('testify-run-exit-hint');
    if (hint) hint.hidden = false;
  }
  armTimer = setInterval(arm, 100);
  arm();
  document.addEventListener('keydown', function (event) {
    arm();
    if (!armed || exiting) return;
    if (event.repeat) return;
    if (!event.ctrlKey || !event.shiftKey || event.altKey || event.metaKey) {
      return;
    }
    if (event.key !== 'Enter') return;
    event.preventDefault();
    exiting = true;
    const runtimeFrame = document.getElementById('testify-runtime-frame');
    const runtimeWindow = runtimeFrame && runtimeFrame.contentWindow;
    const forwarder = runtimeWindow && (runtimeWindow.__testifyHost || runtimeWindow.__testifyForwarder);
    const sent = forwarder && typeof forwarder.send === 'function'
      ? forwarder.send({ type: 'session:exit', timestamp: Date.now() })
      : false;
    if (!sent) window.close();
  });
})();`;
}

export function getTestRunReportScript(): string {
  return `(function () {
  var root = { type: 'root', children: [] };
  var stack = [root];
  var totalDefined = 0;
  var executed = 0;
  var finished = false;
  var liveSpec = null;
  var liveFrame = null;
  var liveActiveTab = null;
  var activeMetric = null;
  var activeTabName = null;
  var metricSort = { key: 'name', direction: 'asc' };
  var currentAnalysis = null;
  var jasmineVersion = '';
  var runtimeFrameId = 'testify-runtime-frame';
  var runtimeSource = 'testify-runtime';

  function resetRun() {
    root = { type: 'root', children: [] };
    stack = [root];
    totalDefined = 0;
    executed = 0;
    finished = false;
    liveSpec = null;
    liveFrame = null;
    activeMetric = null;
    activeTabName = null;
    metricSort = { key: 'name', direction: 'asc' };
    currentAnalysis = null;
    jasmineVersion = '';
  }

  var CHEVRON = '<svg class="testify-chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2.5 7.5 6 4 9.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var STATUS_LABEL = {
    passed: 'Passed',
    failed: 'Failed',
    pending: 'Skipped',
    excluded: 'Excluded'
  };
  var STATUS_MARK = {
    passed: '•',
    failed: '×',
    pending: '•',
    excluded: '•'
  };
  var METRIC_LABELS = {
    suites: 'Suites',
    passed: 'Passed specs',
    failed: 'Failed specs',
    pending: 'Skipped specs',
    excluded: 'Excluded specs'
  };
  var METRIC_EMPTY = {
    suites: 'No suites to show.',
    passed: 'No passed specs.',
    failed: 'No failed specs.',
    pending: 'No skipped specs.',
    excluded: 'No excluded specs.'
  };

  function htmlEscape(value) {
    return String(value == null ? '' : value)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function normalizeStatus(status) {
    if (status === 'failed' || status === 'pending' || status === 'excluded') return status;
    return 'passed';
  }

  function formatDuration(ms) {
    var value = Number(ms);
    if (!isFinite(value) || value < 0) value = 0;
    if (value >= 1000) {
      var secs = value / 1000;
      return (secs >= 100 ? secs.toFixed(0) : secs >= 10 ? secs.toFixed(1) : secs.toFixed(2)) + 's';
    }
    return Math.round(value) + 'ms';
  }

  function pluralize(word, count) {
    return count + ' ' + word + (count === 1 ? '' : 's');
  }

  function compareSortValues(left, right) {
    if (typeof left === 'number' && typeof right === 'number') {
      return left - right;
    }
    var a = String(left == null ? '' : left).toLowerCase();
    var b = String(right == null ? '' : right).toLowerCase();
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
  }

  function sortMetricRows(rows) {
    var direction = metricSort.direction === 'desc' ? -1 : 1;
    return rows
      .map(function (row, index) {
        return { row: row, index: index };
      })
      .sort(function (left, right) {
        var order = compareSortValues(
          left.row.sortValues[metricSort.key],
          right.row.sortValues[metricSort.key]
        );
        if (order === 0 && metricSort.key !== 'name') {
          order = compareSortValues(left.row.sortValues.name, right.row.sortValues.name);
        }
        if (order === 0) return left.index - right.index;
        return order * direction;
      })
      .map(function (entry) {
        return entry.row;
      });
  }

  function hrefWithPath(path) {
    var url = new URL(window.location.href);
    url.searchParams.set('path', JSON.stringify(path));
    return url.pathname + url.search;
  }

  function seedHref(seed) {
    var url = new URL(window.location.href);
    url.searchParams.set('seed', String(seed));
    return url.pathname + url.search;
  }

  function summarizeSuite(node) {
    var counts = { passed: 0, failed: 0, pending: 0, excluded: 0, total: 0, duration: 0 };
    for (var i = 0; i < node.children.length; i++) {
      var child = node.children[i];
      if (child.type === 'spec') {
        var status = normalizeStatus(child.result.status);
        counts[status] += 1;
        if (status !== 'excluded') counts.total += 1;
        counts.duration += Number(child.result.duration) || 0;
      } else {
        var nested = summarizeSuite(child);
        counts.passed += nested.passed;
        counts.failed += nested.failed;
        counts.pending += nested.pending;
        counts.excluded += nested.excluded;
        counts.total += nested.total;
        counts.duration += nested.duration;
      }
    }
    return counts;
  }

  function analyze(doneResult) {
    var statsBySuite = new Map();
    var specs = [];
    var suites = [];
    var failures = [];

    function visit(node, suitePath) {
      for (var i = 0; i < node.children.length; i++) {
        var child = node.children[i];
        if (child.type === 'suite') {
          var suiteStats = summarizeSuite(child);
          statsBySuite.set(child, suiteStats);
          var childPath = suitePath.concat([child.result.description]);
          suites.push({ node: child, path: childPath, stats: suiteStats });
          var suiteFailures = Array.isArray(child.result.failedExpectations)
            ? child.result.failedExpectations
            : [];
          if (child.result.status === 'failed') {
            failures.push({
              path: 'Suite teardown',
              title: childPath.join(' › '),
              expectations: suiteFailures.length > 0 ? suiteFailures : [{ message: 'Suite failed without a failure message.' }],
              href: null,
              duration: null
            });
          }
          visit(child, childPath);
        } else if (child.type === 'spec') {
          var specPath = suitePath.concat([child.result.description]);
          specs.push({
            result: child.result,
            suitePath: suitePath,
            path: specPath,
            href: hrefWithPath(specPath)
          });
        }
      }
    }

    visit(root, []);

    for (var s = 0; s < specs.length; s++) {
      var result = specs[s].result;
      if (normalizeStatus(result.status) === 'failed') {
        var expectations = Array.isArray(result.failedExpectations) ? result.failedExpectations : [];
        failures.push({
          path: specs[s].suitePath.join(' › ') || 'Spec failure',
          title: result.description,
          expectations: expectations.length > 0 ? expectations : [{ message: 'Spec failed without a failure message.' }],
          href: specs[s].href,
          duration: result.duration
        });
      }
    }

    var globalFailures = Array.isArray(doneResult.failedExpectations) ? doneResult.failedExpectations : [];
    for (var g = 0; g < globalFailures.length; g++) {
      failures.push({
        path: 'Run',
        title: 'Global failure',
        expectations: [globalFailures[g]],
        href: null,
        duration: null
      });
    }

    var counts = { passed: 0, failed: 0, pending: 0, excluded: 0, total: 0 };
    for (var c = 0; c < specs.length; c++) {
      var status = normalizeStatus(specs[c].result.status);
      counts[status] += 1;
      if (status !== 'excluded') counts.total += 1;
    }

    return {
      statsBySuite: statsBySuite,
      specs: specs,
      suites: suites,
      failures: failures,
      counts: counts
    };
  }

  function renderSummary(doneResult, analysis) {
    var counts = analysis.counts;
    var failures = analysis.failures;
    var order = doneResult.order || {};
    var totalTime = Number(doneResult.totalTime) || 0;
    var verdict;

    if (failures.length > 0) {
      verdict = {
        key: 'failed',
        headline: counts.failed > 0
          ? counts.failed + ' of ' + counts.total + (counts.total === 1 ? ' spec failed' : ' specs failed')
          : failures.length + (failures.length === 1 ? ' run error' : ' run errors')
      };
    } else if (counts.total === 0) {
      verdict = { key: 'empty', headline: 'No specs ran' };
    } else if (counts.pending > 0) {
      verdict = { key: 'passed', headline: counts.passed + (counts.passed === 1 ? ' spec passed' : ' specs passed') + ' · ' + counts.pending + ' skipped' };
    } else {
      verdict = { key: 'passed', headline: counts.passed === 1 ? '1 spec passed' : 'All ' + counts.passed + ' specs passed' };
    }

    function metricButton(key, label, colorClass, title) {
      return '<button type="button" class="testify-metric' + (colorClass ? ' ' + colorClass : '') + '" data-testify-metric="' + key + '" aria-controls="testify-metric-panel" aria-pressed="false" title="' + htmlEscape(title) + '">' + htmlEscape(label) + '</button>';
    }
    var metaParts = [
      metricButton('suites', pluralize('suite', analysis.suites.length), '', 'Show suites'),
      '<span class="testify-meta-sep">·</span>',
      metricButton('passed', counts.passed + ' passed', counts.passed > 0 ? 'testify-count--passed' : '', 'Show passed specs'),
      '<span class="testify-meta-sep">·</span>',
      metricButton('failed', counts.failed + ' failed', counts.failed > 0 ? 'testify-count--failed' : '', 'Show failed specs'),
      '<span class="testify-meta-sep">·</span>',
      metricButton('pending', counts.pending + ' skipped', counts.pending > 0 ? 'testify-count--pending' : '', 'Show skipped specs')
    ];
    if (counts.excluded > 0) {
      metaParts.push(
        '<span class="testify-meta-sep">·</span>',
        metricButton('excluded', counts.excluded + ' excluded', '', 'Show excluded specs')
      );
    }
    if (order.random && order.seed != null) {
      metaParts.push(
        '<span class="testify-meta-sep">·</span>',
        '<span>randomized with seed <a class="testify-seed" href="' + htmlEscape(seedHref(order.seed)) + '">' + htmlEscape(order.seed) + '</a></span>'
      );
    } else if (order && order.random === false) {
      metaParts.push('<span class="testify-meta-sep">·</span>', '<span>declaration order</span>');
    }

    var meterTotal = counts.total + counts.excluded;
    var meterSegments = '';
    function addSegment(count, cls) {
      if (count <= 0 || meterTotal <= 0) return;
      meterSegments += '<span class="testify-meter__' + cls + '" style="flex:' + count + ' 1 0"></span>';
    }
    addSegment(counts.passed, 'passed');
    addSegment(counts.failed, 'failed');
    addSegment(counts.pending, 'pending');
    addSegment(counts.excluded, 'excluded');

    return {
      key: verdict.key,
      html: '<section class="testify-summary" data-status="' + verdict.key + '" aria-label="Run summary">' +
        '<div class="testify-summary__row">' +
          '<p class="testify-summary__headline"><span class="testify-summary__dot" aria-hidden="true"></span>' + htmlEscape(verdict.headline) + '</p>' +
          '<p class="testify-summary__time">finished in ' + htmlEscape(formatDuration(totalTime)) + '</p>' +
        '</div>' +
        '<p class="testify-summary__meta">' + metaParts.join('') + '</p>' +
        '<div class="testify-summary__meter" aria-hidden="true">' + meterSegments + '</div>' +
      '</section>'
    };
  }

  function renderSortHeader(key, label, className) {
    var active = metricSort.key === key;
    var ariaSort = active
      ? (metricSort.direction === 'desc' ? 'descending' : 'ascending')
      : 'none';
    var indicator = active
      ? (metricSort.direction === 'desc' ? '↓' : '↑')
      : '↕';
    return '<th scope="col"' + (className ? ' class="' + className + '"' : '') + ' aria-sort="' + ariaSort + '">' +
      '<button type="button" class="testify-sort" data-testify-sort="' + key + '">' +
        htmlEscape(label) +
        '<span class="testify-sort__indicator" aria-hidden="true">' + indicator + '</span>' +
      '</button>' +
    '</th>';
  }

  function renderMetricPanel(analysis) {
    if (!analysis || !activeMetric) return '';
    var title = METRIC_LABELS[activeMetric] || activeMetric;
    var isSuites = activeMetric === 'suites';
    var count = isSuites ? analysis.suites.length : (analysis.counts[activeMetric] || 0);
    var rows = [];
    var headCells = '';

    if (isSuites) {
      rows = analysis.suites.map(function (entry) {
        var stats = entry.stats;
        var name = entry.path.join(' › ');
        var parts = [];
        if (stats.failed > 0) parts.push(stats.failed + ' failed');
        if (stats.pending > 0) parts.push(stats.pending + ' skipped');
        if (stats.passed > 0) parts.push(stats.passed + ' passed');
        if (stats.excluded > 0) parts.push(stats.excluded + ' excluded');
        if (parts.length === 0) parts.push('0 passed');
        return {
          sortValues: {
            name: name,
            total: stats.total,
            duration: stats.duration
          },
          html: '<tr>' +
            '<td>' +
              '<a class="testify-metric__name" href="' + htmlEscape(hrefWithPath(entry.path)) + '" title="Run this suite only">' + htmlEscape(name) + '</a>' +
              '<p class="testify-metric__note">' + htmlEscape(parts.join(' · ')) + '</p>' +
            '</td>' +
            '<td class="testify-metric__num">' + stats.total + '</td>' +
            '<td class="testify-metric__duration-col"><span class="testify-metric__duration">' + htmlEscape(formatDuration(stats.duration)) + '</span></td>' +
          '</tr>'
        };
      });
      headCells = renderSortHeader('name', 'Suite') +
        renderSortHeader('total', 'Specs', 'testify-metric__num') +
        renderSortHeader('duration', 'Duration', 'testify-metric__duration-col');
    } else {
      rows = analysis.specs.filter(function (entry) {
        return normalizeStatus(entry.result.status) === activeMetric;
      }).map(function (entry) {
        var result = entry.result;
        var notes = [];
        var suiteName = entry.suitePath.join(' › ');
        if (suiteName) {
          notes.push('<p class="testify-metric__note">' + htmlEscape(suiteName) + '</p>');
        }
        if (activeMetric === 'pending' && result.pendingReason) {
          notes.push('<p class="testify-metric__note">' + htmlEscape(result.pendingReason) + '</p>');
        }
        if (activeMetric === 'failed') {
          var failedExpectations = Array.isArray(result.failedExpectations) ? result.failedExpectations : [];
          for (var e = 0; e < failedExpectations.length; e++) {
            var expectation = failedExpectations[e] || {};
            var failureMessage = expectation.message ? expectation.message : 'Spec failed without a message.';
            notes.push('<div class="testify-failure__message">' + htmlEscape(failureMessage) + '</div>');
            if (expectation.stack) {
              notes.push('<details class="testify-failure__stack"><summary>' + CHEVRON + 'Stack trace</summary><pre>' + htmlEscape(expectation.stack) + '</pre></details>');
            }
          }
        }
        return {
          sortValues: {
            name: result.fullName || entry.path.join(' › ') || result.description || '',
            duration: Number(result.duration) || 0
          },
          html: '<tr>' +
            '<td>' +
              '<a class="testify-metric__name" href="' + htmlEscape(entry.href) + '" title="Run this spec only">' + htmlEscape(result.description || result.fullName || '') + '</a>' +
              notes.join('') +
            '</td>' +
            '<td class="testify-metric__duration-col"><span class="testify-metric__duration">' + htmlEscape(formatDuration(result.duration || 0)) + '</span></td>' +
          '</tr>'
        };
      });
      headCells = renderSortHeader('name', 'Spec') +
        renderSortHeader('duration', 'Duration', 'testify-metric__duration-col');
    }

    var sortedRows = sortMetricRows(rows);
    var body = sortedRows.length === 0
      ? '<div class="testify-empty">' + htmlEscape(METRIC_EMPTY[activeMetric] || 'Nothing to show.') + '</div>'
      : '<table class="testify-metric-table">' +
          '<thead><tr>' + headCells + '</tr></thead>' +
          '<tbody>' + sortedRows.map(function (row) { return row.html; }).join('') + '</tbody>' +
        '</table>';
    if (activeMetric === 'failed') {
      var extraFailures = analysis.failures.filter(function (failure) {
        return failure.path === 'Suite teardown' || failure.path === 'Run';
      });
      if (extraFailures.length > 0) {
        body += renderFailures({ failures: extraFailures });
      }
    }

    return '<div class="testify-metric-panel__head">' +
        '<h2 class="testify-metric-panel__title">' + htmlEscape(title) + '</h2>' +
        '<p class="testify-metric-panel__count">' + htmlEscape(pluralize(isSuites ? 'suite' : 'spec', count)) + '</p>' +
      '</div>' +
      body;
  }

  function renderSpecRow(entry) {
    var result = entry.result;
    var status = normalizeStatus(result.status);
    var note = '';
    if (status === 'pending' && result.pendingReason) {
      note = '<p class="testify-spec__note">' + htmlEscape(result.pendingReason) + '</p>';
    }
    return '<li class="testify-spec testify-spec--' + status + '">' +
      '<span class="testify-spec__mark" aria-hidden="true">' + STATUS_MARK[status] + '</span>' +
      '<div class="testify-spec__body">' +
        '<a class="testify-spec__name" href="' + htmlEscape(entry.href) + '" title="Run this spec only">' + htmlEscape(result.description) + '</a>' +
        note +
      '</div>' +
      '<span class="testify-spec__duration">' + htmlEscape(formatDuration(result.duration || 0)) + '</span>' +
      '<span class="testify-spec__status">' + STATUS_LABEL[status] + '</span>' +
    '</li>';
  }

  function renderSuite(node, parentPath, depth, analysis, isLive, liveSpec) {
    var live = Boolean(isLive);
    var stats = live ? summarizeSuite(node) : analysis.statsBySuite.get(node);
    if (!stats || (!live && stats.total === 0)) return '';
    var path = parentPath.concat([node.result.description]);
    var countParts = [];
    if (stats.failed > 0) countParts.push('<span class="testify-suite__count--failed">' + stats.failed + ' failed</span>');
    if (stats.pending > 0) countParts.push('<span class="testify-suite__count--pending">' + stats.pending + ' skipped</span>');
    if (stats.passed > 0) countParts.push('<span class="testify-suite__count--passed">' + stats.passed + ' passed</span>');
    if (stats.excluded > 0) countParts.push('<span class="testify-suite__count--excluded">' + stats.excluded + ' excluded</span>');
    if (live && countParts.length === 0) {
      countParts.push('<span class="testify-suite__count--passed">0 passed</span>');
    }
    var countsHtml = countParts.join('<span class="testify-suite__sep">·</span>');

    var bodyParts = [];
    var pendingSpecs = [];
    function flushSpecs() {
      if (pendingSpecs.length === 0) return;
      bodyParts.push('<ul class="testify-specs">' + pendingSpecs.join('') + '</ul>');
      pendingSpecs = [];
    }

    for (var i = 0; i < node.children.length; i++) {
      var child = node.children[i];
      if (child.type === 'spec') {
        var specPath = path.concat([child.result.description]);
        pendingSpecs.push(renderSpecRow({
          result: child.result,
          suitePath: path,
          path: specPath,
          href: hrefWithPath(specPath)
        }));
      } else {
        flushSpecs();
        bodyParts.push(renderSuite(child, path, depth + 1, analysis, live, liveSpec));
      }
    }
    if (live && liveSpec && liveSpec.suiteNode === node) {
      pendingSpecs.push(renderLiveSpecRow(liveSpec));
    }
    flushSpecs();

    var classes = 'testify-suite' + (depth > 0 ? ' testify-suite--nested' : '') + (stats.failed > 0 ? ' testify-suite--failed' : '');
    var headingTag = depth > 0 ? 'h3' : 'h2';
    return '<section class="' + classes + '">' +
      '<header class="testify-suite__head">' +
        '<' + headingTag + ' class="testify-suite__title"><a href="' + htmlEscape(hrefWithPath(path)) + '" title="Run this suite only">' + htmlEscape(node.result.description) + '</a></' + headingTag + '>' +
        '<div class="testify-suite__meta">' +
          countsHtml +
          (countsHtml ? '<span class="testify-suite__sep">·</span>' : '') +
          '<span class="testify-suite__time">' + htmlEscape(formatDuration(stats.duration)) + '</span>' +
        '</div>' +
      '</header>' +
      bodyParts.join('') +
    '</section>';
  }

  function renderLiveSpecRow(liveSpec) {
    return '<li class="testify-spec testify-spec--running">' +
      '<span class="testify-spec__mark" aria-hidden="true">•</span>' +
      '<div class="testify-spec__body">' +
        '<span class="testify-spec__name">' + htmlEscape(liveSpec.result.description) + '</span>' +
      '</div>' +
      '<span class="testify-spec__duration">…</span>' +
      '<span class="testify-spec__status">Running</span>' +
    '</li>';
  }

  function renderLiveSuites(liveSpec) {
    var htmlParts = [];
    var directSpecs = [];
    function flushDirect() {
      if (directSpecs.length === 0) return;
      htmlParts.push('<section class="testify-suite"><ul class="testify-specs">' + directSpecs.join('') + '</ul></section>');
      directSpecs = [];
    }
    for (var i = 0; i < root.children.length; i++) {
      var child = root.children[i];
      if (child.type === 'suite') {
        flushDirect();
        htmlParts.push(renderSuite(child, [], 0, null, true, liveSpec));
      } else if (child.type === 'spec') {
        var specPath = [child.result.description];
        directSpecs.push(renderSpecRow({
          result: child.result,
          suitePath: [],
          path: specPath,
          href: hrefWithPath(specPath)
        }));
      }
    }
    if (liveSpec && liveSpec.suiteNode === root) {
      directSpecs.push(renderLiveSpecRow(liveSpec));
    }
    flushDirect();
    return htmlParts.join('');
  }

  function collectLiveFailures() {
    var failures = [];
    function visit(node, suitePath) {
      for (var i = 0; i < node.children.length; i++) {
        var child = node.children[i];
        if (child.type === 'suite') {
          var childPath = suitePath.concat([child.result.description]);
          var suiteFailures = Array.isArray(child.result.failedExpectations)
            ? child.result.failedExpectations
            : [];
          if (child.result.status === 'failed') {
            failures.push({
              path: 'Suite teardown',
              title: childPath.join(' › '),
              expectations: suiteFailures.length > 0 ? suiteFailures : [{ message: 'Suite failed without a failure message.' }],
              href: null,
              duration: null
            });
          }
          visit(child, childPath);
        } else if (child.type === 'spec') {
          var result = child.result;
          if (normalizeStatus(result.status) === 'failed') {
            var expectations = Array.isArray(result.failedExpectations) ? result.failedExpectations : [];
            failures.push({
              path: suitePath.join(' › ') || 'Spec failure',
              title: result.description,
              expectations: expectations.length > 0 ? expectations : [{ message: 'Spec failed without a failure message.' }],
              href: null,
              duration: result.duration
            });
          }
        }
      }
    }
    visit(root, []);
    return failures;
  }

  function renderLiveFailures(failures) {
    if (!failures || failures.length === 0) return '';
    return renderFailures({ failures: failures });
  }

  function renderSpecList(analysis) {
    var htmlParts = [];
    for (var i = 0; i < root.children.length; i++) {
      var child = root.children[i];
      if (child.type === 'suite') {
        var rendered = renderSuite(child, [], 0, analysis);
        if (rendered) htmlParts.push(rendered);
      } else if (child.type === 'spec') {
        var specPath = [child.result.description];
        htmlParts.push('<section class="testify-suite"><ul class="testify-specs">' +
          renderSpecRow({
            result: child.result,
            suitePath: [],
            path: specPath,
            href: hrefWithPath(specPath)
          }) +
        '</ul></section>');
      }
    }
    if (htmlParts.length === 0) {
      return '<div class="testify-empty">No specs ran.</div>';
    }
    return htmlParts.join('');
  }

  function renderFailures(analysis) {
    return '<div class="testify-failures">' + analysis.failures.map(function (failure) {
      var messages = failure.expectations.map(function (expectation) {
        var message = expectation && expectation.message ? expectation.message : 'Spec failed without a message.';
        var stack = expectation && expectation.stack ? expectation.stack : '';
        var stackHtml = stack
          ? '<details class="testify-failure__stack"><summary>' + CHEVRON + 'Stack trace</summary><pre>' + htmlEscape(stack) + '</pre></details>'
          : '';
        return '<div class="testify-failure__message">' + htmlEscape(message) + '</div>' + stackHtml;
      }).join('');
      var title = failure.href
        ? '<a href="' + htmlEscape(failure.href) + '" title="Run this spec only">' + htmlEscape(failure.title) + '</a>'
        : htmlEscape(failure.title);
      var duration = failure.duration != null
        ? '<span class="testify-failure__time">' + htmlEscape(formatDuration(failure.duration)) + '</span>'
        : '';
      return '<article class="testify-failure">' +
        '<div class="testify-failure__head">' +
          '<span class="testify-failure__icon" aria-hidden="true">×</span>' +
          '<div class="testify-failure__identity">' +
            '<p class="testify-failure__path">' + htmlEscape(failure.path) + '</p>' +
            '<h3 class="testify-failure__title">' + title + '</h3>' +
          '</div>' +
          duration +
        '</div>' +
        '<div class="testify-failure__messages">' + messages + '</div>' +
      '</article>';
    }).join('') + '</div>';
  }

  function renderPerformance(analysis) {
    var rows = analysis.specs.filter(function (entry) {
      return normalizeStatus(entry.result.status) !== 'excluded';
    });
    if (rows.length === 0) {
      return '<div class="testify-empty">No spec timings were recorded for this run.</div>';
    }
    var durations = rows.map(function (entry) {
      return Number(entry.result.duration) || 0;
    });
    var total = durations.reduce(function (sum, value) { return sum + value; }, 0);
    var sortedAsc = durations.slice().sort(function (a, b) { return a - b; });
    var mid = Math.floor(sortedAsc.length / 2);
    var median = sortedAsc.length % 2 === 1
      ? sortedAsc[mid]
      : (sortedAsc[mid - 1] + sortedAsc[mid]) / 2;
    var mean = total / sortedAsc.length;
    var slowest = rows.slice().sort(function (a, b) {
      return (Number(b.result.duration) || 0) - (Number(a.result.duration) || 0);
    }).slice(0, 20);
    var maxDuration = Math.max.apply(null, durations.concat([0]));

    var tableRows = slowest.map(function (entry) {
      var duration = Number(entry.result.duration) || 0;
      var width = maxDuration > 0 ? Math.max(4, Math.round((duration / maxDuration) * 100)) : 0;
      var bar = duration > 0 && maxDuration > 0
        ? '<span class="testify-perf__bar" aria-hidden="true"><span style="width:' + width + '%"></span></span>'
        : '';
      return '<tr>' +
        '<td><a class="testify-perf__name" href="' + htmlEscape(entry.href) + '" title="Run this spec only">' + htmlEscape(entry.result.fullName || entry.result.description) + '</a></td>' +
        '<td class="testify-perf__duration-col"><span class="testify-perf__duration-value">' + htmlEscape(formatDuration(duration)) + '</span>' + bar + '</td>' +
      '</tr>';
    }).join('');

    return '<div class="testify-perf">' +
      '<div class="testify-perf__stats">' +
        '<div class="testify-perf-card"><p class="testify-perf-card__label">Mean spec time</p><p class="testify-perf-card__value">' + htmlEscape(formatDuration(mean)) + '</p></div>' +
        '<div class="testify-perf-card"><p class="testify-perf-card__label">Median spec time</p><p class="testify-perf-card__value">' + htmlEscape(formatDuration(median)) + '</p></div>' +
        '<div class="testify-perf-card"><p class="testify-perf-card__label">Slowest spec</p><p class="testify-perf-card__value">' + htmlEscape(formatDuration(maxDuration)) + '</p></div>' +
      '</div>' +
      '<table class="testify-perf__table">' +
        '<thead><tr><th>Slowest specs</th><th class="testify-perf__duration-col">Duration</th></tr></thead>' +
        '<tbody>' + tableRows + '</tbody>' +
      '</table>' +
    '</div>';
  }

  function updateMetricButtons(container) {
    var buttons = container.querySelectorAll('[data-testify-metric]');
    for (var i = 0; i < buttons.length; i++) {
      var key = buttons[i].getAttribute('data-testify-metric');
      buttons[i].setAttribute('aria-pressed', key === activeMetric ? 'true' : 'false');
    }
  }

  function activateTab(container, name) {
    activeTabName = name;
    activeMetric = null;
    var tabs = container.querySelectorAll('[data-testify-tab]');
    var panels = container.querySelectorAll('[data-testify-panel]');
    for (var i = 0; i < tabs.length; i++) {
      var isActive = tabs[i].getAttribute('data-testify-tab') === name;
      tabs[i].setAttribute('aria-selected', isActive ? 'true' : 'false');
      tabs[i].setAttribute('tabindex', isActive ? '0' : '-1');
    }
    for (var p = 0; p < panels.length; p++) {
      panels[p].hidden = panels[p].getAttribute('data-testify-panel') !== name;
    }
    var metricPanel = container.querySelector('[data-testify-metric-panel]');
    if (metricPanel) metricPanel.hidden = true;
    updateMetricButtons(container);
  }

  function showMetricPanel(container, metric) {
    if (!currentAnalysis) return;
    activeMetric = metric;
    var tabs = container.querySelectorAll('[data-testify-tab]');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].setAttribute('aria-selected', 'false');
      tabs[i].setAttribute('tabindex', '0');
    }
    var panels = container.querySelectorAll('[data-testify-panel]');
    for (var p = 0; p < panels.length; p++) {
      panels[p].hidden = true;
    }
    var metricPanel = container.querySelector('[data-testify-metric-panel]');
    if (!metricPanel) return;
    metricPanel.innerHTML = renderMetricPanel(currentAnalysis);
    metricPanel.hidden = false;
    updateMetricButtons(container);
  }

  function activateMetric(container, metric) {
    if (activeMetric === metric) {
      activateTab(container, activeTabName || 'specs');
      return;
    }
    metricSort = { key: 'name', direction: 'asc' };
    showMetricPanel(container, metric);
  }

  function toggleMetricSort(container, key) {
    if (!activeMetric) return;
    if (metricSort.key === key) {
      metricSort = {
        key: key,
        direction: metricSort.direction === 'asc' ? 'desc' : 'asc'
      };
    } else {
      metricSort = { key: key, direction: 'asc' };
    }
    var metricPanel = container.querySelector('[data-testify-metric-panel]');
    if (!metricPanel) return;
    metricPanel.innerHTML = renderMetricPanel(currentAnalysis);
    var button = metricPanel.querySelector('[data-testify-sort="' + key + '"]');
    if (button) button.focus();
  }

  function closestDataElement(target, attribute, boundary) {
    var node = target;
    while (node && node !== boundary) {
      if (node.getAttribute && node.getAttribute(attribute) !== null) return node;
      node = node.parentNode;
    }
    return null;
  }

  function bindReportInteractions(container) {
    if (container.getAttribute('data-testify-bound') === 'true') return;
    container.setAttribute('data-testify-bound', 'true');
    container.addEventListener('click', function (event) {
      var tab = closestDataElement(event.target, 'data-testify-tab', container);
      if (tab) {
        var tabName = tab.getAttribute('data-testify-tab');
        if (!finished) liveActiveTab = tabName;
        activateTab(container, tabName);
        return;
      }
      var metric = closestDataElement(event.target, 'data-testify-metric', container);
      if (metric) {
        activateMetric(container, metric.getAttribute('data-testify-metric'));
        return;
      }
      var sort = closestDataElement(event.target, 'data-testify-sort', container);
      if (sort) {
        toggleMetricSort(container, sort.getAttribute('data-testify-sort'));
      }
    });
  }

  function renderReport(doneResult, preferredTab) {
    var container = document.getElementById('testify-report');
    if (!container) return;
    var analysis = analyze(doneResult);
    currentAnalysis = analysis;
    activeMetric = null;
    activeTabName = 'specs';
    metricSort = { key: 'name', direction: 'asc' };
    var summary = renderSummary(doneResult, analysis);

    var tabsHtml = '<nav class="testify-tabs" role="tablist" aria-label="Report views">' +
      '<button type="button" class="testify-tab" role="tab" data-testify-tab="specs" aria-selected="false" tabindex="-1">Spec list <span class="testify-tab__count">' + analysis.counts.total + '</span></button>' +
      '<button type="button" class="testify-tab" role="tab" data-testify-tab="performance" aria-selected="false" tabindex="-1">Performance <span class="testify-tab__count">' + analysis.specs.length + '</span></button>' +
    '</nav>';

    var panelsHtml = '<div class="testify-panel" data-testify-panel="specs" role="tabpanel">' + renderSpecList(analysis) + '</div>' +
      '<div class="testify-panel" data-testify-panel="performance" role="tabpanel" hidden>' + renderPerformance(analysis) + '</div>' +
      '<div class="testify-metric-panel" id="testify-metric-panel" data-testify-metric-panel hidden></div>';

    container.innerHTML = summary.html +
      '<div class="testify-toolbar">' + tabsHtml + '</div>' +
      panelsHtml;
    container.hidden = false;

    bindReportInteractions(container);
    if (preferredTab === 'specs') {
      activateTab(container, 'specs');
    } else {
      showMetricPanel(container, 'failed');
    }
  }

  function renderLive() {
    if (finished) return;
    var container = document.getElementById('testify-report');
    if (!container) return;
    var percent = totalDefined > 0 ? Math.min(100, (executed / totalDefined) * 100) : 0;
    var suitesHtml = renderLiveSuites(liveSpec);
    var liveSuitesHtml = suitesHtml ? '<div class="testify-live-suites">' + suitesHtml + '</div>' : '';
    var failures = collectLiveFailures();
    var activeTab = liveActiveTab === 'specs' ? 'specs' : 'failures';
    var toolbarHtml = '<div class="testify-toolbar"><nav class="testify-tabs" role="tablist" aria-label="Report views">' +
      '<button type="button" class="testify-tab" role="tab" data-testify-tab="specs" aria-selected="false" tabindex="-1">Spec list <span class="testify-tab__count">' + totalDefined + '</span></button>' +
      '<button type="button" class="testify-tab testify-tab--failures" role="tab" data-testify-tab="failures" aria-selected="false" tabindex="-1">Failed specs <span class="testify-tab__count">' + failures.length + '</span></button>' +
    '</nav></div>';
    var panelsHtml = '<div class="testify-panel" data-testify-panel="specs" role="tabpanel" hidden>' + liveSuitesHtml + '</div>' +
      '<div class="testify-panel" data-testify-panel="failures" role="tabpanel" hidden>' +
        (failures.length > 0 ? renderLiveFailures(failures) : '<div class="testify-empty">No failed specs yet.</div>') +
      '</div>';
    container.innerHTML = '<div class="testify-running" role="status" aria-live="polite">' +
      '<div class="testify-running__row">' +
        '<p class="testify-running__title">Running specs…</p>' +
        '<p class="testify-running__meta">' + executed + ' of ' + totalDefined + ' specs complete</p>' +
      '</div>' +
      '<div class="testify-running__track" aria-hidden="true"><span class="testify-running__fill" style="width:' + percent.toFixed(1) + '%"></span></div>' +
    '</div>' +
    toolbarHtml +
    panelsHtml;
    container.hidden = false;
    bindReportInteractions(container);
    activateTab(container, activeTab);
  }

  function scheduleLiveRender() {
    if (finished || liveFrame !== null) return;
    if (typeof window.requestAnimationFrame === 'function') {
      liveFrame = window.requestAnimationFrame(function () {
        liveFrame = null;
        if (!finished) renderLive();
      });
    } else {
      liveFrame = setTimeout(function () {
        liveFrame = null;
        if (!finished) renderLive();
      }, 16);
    }
  }

  function markRunning() {
    var version = document.getElementById('testify-run-version');
    if (version && jasmineVersion) {
      version.textContent = 'Jasmine ' + jasmineVersion;
    }
    renderLive();
  }

  function handleReportEvent(name, payload) {
    if (name === 'jasmineStarted') {
      resetRun();
      totalDefined = payload && typeof payload.totalSpecsDefined === 'number' ? payload.totalSpecsDefined : 0;
      jasmineVersion = payload && payload.jasmineVersion ? payload.jasmineVersion : '';
      liveActiveTab = 'failures';
      markRunning();
      return;
    }
    if (name === 'suiteStarted') {
      var suiteNode = { type: 'suite', result: Object.assign({}, payload), children: [] };
      stack[stack.length - 1].children.push(suiteNode);
      stack.push(suiteNode);
      scheduleLiveRender();
      return;
    }
    if (name === 'suiteDone') {
      var index = stack.length - 1;
      while (index > 0 && stack[index].result.id !== payload.id) {
        index -= 1;
      }
      if (index > 0) {
        stack[index].result = Object.assign({}, stack[index].result, payload);
        stack.length = index;
      }
      scheduleLiveRender();
      return;
    }
    if (name === 'specStarted') {
      liveSpec = {
        result: Object.assign({}, payload, { status: 'running' }),
        suiteNode: stack[stack.length - 1]
      };
      scheduleLiveRender();
      return;
    }
    if (name === 'specDone') {
      stack[stack.length - 1].children.push({ type: 'spec', result: Object.assign({}, payload) });
      if (liveSpec && liveSpec.result.id === payload.id) {
        liveSpec = null;
      }
      executed += 1;
      scheduleLiveRender();
      return;
    }
    if (name === 'jasmineDone') {
      var selectedTab = liveActiveTab;
      finished = true;
      liveFrame = null;
      liveSpec = null;
      renderReport(payload || {}, selectedTab);
      liveActiveTab = null;
      return;
    }
  }

  window.addEventListener('message', function (event) {
    var frame = document.getElementById(runtimeFrameId);
    if (!frame || event.source !== frame.contentWindow) return;
    var data = event.data;
    if (!data || data.source !== runtimeSource) return;
    if (data.type === 'testify:finished') {
      window.jasmineFinished = true;
      return;
    }
    if (data.type === 'testify:report') {
      handleReportEvent(data.event, data.payload || {});
    }
  });
})();`;
}

export function getTestRunPageHtml(title: string): string {
  const palette = ['#e63946', '#f77f00', '#fcbf49', '#2a9d8f', '#277da1', '#5e60ce', '#9b5de5', '#f15bb5'];
  const cornerPetals = palette
    .map(
      (c, i) =>
        `<path d="M0 -84 C16 -56 16 -26 0 -10 C-16 -26 -16 -56 0 -84 Z" fill="none" stroke="${c}" stroke-width="1.6" transform="rotate(${i * 45})"/>`,
    )
    .join('');
  const cornerInner = palette
    .map(
      (c, i) =>
        `<path d="M0 -52 C9 -34 9 -18 0 -8 C-9 -18 -9 -34 0 -52 Z" fill="${c}" opacity="0.28" transform="rotate(${i * 45 + 22.5})"/>`,
    )
    .join('');
  const dividerDots = palette
    .slice(0, 7)
    .map((c, i) => `<circle cx="${338 + i * 14}" cy="8" r="2.4" fill="${c}"/>`)
    .join('\n    ');
  return `<div class="testify-run-stage">
  <svg class="testify-run-corner" viewBox="-100 -100 200 200" aria-hidden="true">
    <circle r="92" fill="none" stroke="#fcbf49" stroke-width="0.9" stroke-dasharray="10 6" opacity="0.65"/>
    <circle r="70" fill="none" stroke="#2a9d8f" stroke-width="0.8" stroke-dasharray="6 5" opacity="0.5"/>
    ${cornerInner}
    ${cornerPetals}
  </svg>
  <svg class="testify-run-sprig" viewBox="0 0 220 120" aria-hidden="true">
    <path d="M6 114 Q70 52 210 24" fill="none" stroke="#2a9d8f" stroke-width="1.8" opacity="0.55"/>
    <path d="M24 114 Q96 72 196 62" fill="none" stroke="#5e60ce" stroke-width="1.3" opacity="0.45"/>
    <path d="M58 76 C46 48 64 30 82 40 C86 58 74 72 58 76 Z" fill="#f77f00" opacity="0.34"/>
    <path d="M102 52 C96 24 118 10 134 24 C132 42 118 50 102 52 Z" fill="#e63946" opacity="0.32"/>
    <path d="M148 38 C148 16 170 8 182 22 C176 36 162 40 148 38 Z" fill="#277da1" opacity="0.34"/>
    <path d="M108 76 C126 60 148 68 144 86 C128 92 114 86 108 76 Z" fill="#fcbf49" opacity="0.42"/>
    <path d="M158 64 C178 52 198 64 190 80 C174 84 162 76 158 64 Z" fill="#f15bb5" opacity="0.32"/>
  </svg>
  <header class="testify-run-header">
    <div class="testify-run-header__brand">
      <div>
        <p class="testify-run-header__eyebrow">Test Runner <span class="testify-run-header__sep" aria-hidden="true">·</span> <span class="testify-run-header__meta" id="testify-run-version">Jasmine</span></p>
        <h1 class="testify-run-header__title">${escapeHtml(title)}</h1>
      </div>
    </div>
  </header>
  <p class="testify-run-hint" id="testify-run-exit-hint" hidden>Press <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Enter</kbd> to close</p>
  <div class="jasmine_html-reporter"></div>
  <div class="testify-report" id="testify-report" hidden></div>
  <div class="testify-run-divider" aria-hidden="true">
    <svg viewBox="0 0 760 16" width="100%" height="16" preserveAspectRatio="xMidYMid meet">
      <line x1="0" y1="8" x2="322" y2="8" stroke="#e5e2da" stroke-width="1"/>
      ${dividerDots}
      <line x1="438" y1="8" x2="760" y2="8" stroke="#e5e2da" stroke-width="1"/>
    </svg>
  </div>
</div>`;
}
