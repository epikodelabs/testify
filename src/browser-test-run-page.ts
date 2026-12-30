// Standalone minimalistic light Jasmine test report with asymmetrical rainbow botanical ornaments.
// Pure inline SVG ornament in normal document flow: zero fixed backdrops, zero scroll redraw.
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getTestRunPageStyles(): string {
  return `<style>
:root {
  --tf-canvas: #faf9f6;
  --tf-surface: #ffffff;
  --tf-surface-soft: #f3f1ec;
  --tf-rule: #e5e2da;
  --tf-rule-strong: #cfcac0;
  --tf-ink: #1f1e1c;
  --tf-ink-secondary: #5c5952;
  --tf-ink-muted: #78746c;
  --tf-green: #2e5e4e;
  --tf-amber: #966820;
  --tf-red: #9b3a32;
  --tf-font-serif: "Cormorant Garamond", Georgia, "Times New Roman", serif;
  --tf-font-sans: "DM Sans", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  --tf-font-mono: "IBM Plex Mono", "SFMono-Regular", Consolas, ui-monospace, monospace;
}
html, body {
  min-height: 100%;
}
body {
  margin: 0;
  padding: 0 24px 64px;
  box-sizing: border-box;
  min-height: 100vh;
  background: var(--tf-canvas);
  color: var(--tf-ink);
  font-family: var(--tf-font-sans);
  -webkit-font-smoothing: antialiased;
}
.testify-run-stage {
  position: relative;
  max-width: 760px;
  margin: 0 auto;
  padding-top: 56px;
  overflow: hidden;
}
.testify-run-stage > *:not(.testify-run-corner):not(.testify-run-sprig) {
  position: relative;
  z-index: 1;
}
.testify-run-corner {
  position: absolute;
  top: -32px;
  right: -48px;
  width: 230px;
  height: 230px;
  opacity: 0.54;
  transform: rotate(-16deg);
  pointer-events: none;
  z-index: 0;
}
.testify-run-sprig {
  position: absolute;
  bottom: 0;
  left: -16px;
  width: 210px;
  height: 112px;
  opacity: 0.72;
  transform: rotate(4deg);
  pointer-events: none;
  z-index: 0;
}
.testify-run-header {
  max-width: 760px;
  margin: 0 auto 28px;
  padding-bottom: 20px;
  border-bottom: 1px solid var(--tf-rule);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
}
.testify-run-header__brand {
  display: flex;
  align-items: center;
  gap: 16px;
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
.testify-run-header__meta {
  margin: 0;
  color: var(--tf-ink-muted);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.jasmine_html-reporter {
  max-width: 760px;
  margin: 0 auto;
  padding: 0;
  background: transparent;
  color: var(--tf-ink);
  font-family: var(--tf-font-sans);
  font-size: 14px;
  line-height: 1.6;
}
.jasmine_html-reporter a {
  color: var(--tf-ink);
  text-decoration: none;
}
.jasmine_html-reporter a:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.jasmine_html-reporter .jasmine-banner {
  margin: 0 0 18px;
  padding: 0;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
}
.jasmine_html-reporter .jasmine-title {
  font-family: var(--tf-font-serif);
  font-size: 20px;
  font-weight: 500;
  color: var(--tf-ink);
}
.jasmine_html-reporter .jasmine-version {
  margin-left: 8px;
  font-family: var(--tf-font-mono);
  font-size: 12px;
  color: var(--tf-ink-muted);
  font-variant-numeric: tabular-nums;
}
.jasmine_html-reporter .jasmine-duration {
  margin: 0;
  font-family: var(--tf-font-mono);
  font-size: 12px;
  color: var(--tf-ink-muted);
  font-variant-numeric: tabular-nums;
}
.jasmine_html-reporter .jasmine-overall-result {
  margin: 0 0 16px;
  padding: 12px 0;
  border-top: 1px solid var(--tf-rule);
  border-bottom: 1px solid var(--tf-rule);
  font-size: 14px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  background: transparent;
  color: var(--tf-ink);
}
.jasmine_html-reporter .jasmine-overall-result.jasmine-passed {
  color: var(--tf-green);
}
.jasmine_html-reporter .jasmine-overall-result.jasmine-failed {
  color: var(--tf-red);
}
.jasmine_html-reporter .jasmine-overall-result.jasmine-incomplete {
  color: var(--tf-amber);
}
.jasmine_html-reporter .jasmine-bar {
  padding: 0;
  margin: 0 0 20px;
  background: transparent;
  font-size: 13px;
  line-height: 1.5;
  color: var(--tf-ink-secondary);
}
.jasmine_html-reporter .jasmine-bar.jasmine-passed {
  color: var(--tf-green);
}
.jasmine_html-reporter .jasmine-bar.jasmine-failed {
  color: var(--tf-red);
}
.jasmine_html-reporter .jasmine-bar.jasmine-skipped {
  color: var(--tf-amber);
}
.jasmine_html-reporter .jasmine-symbol-summary {
  margin: 0 0 20px;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  list-style: none;
}
.jasmine_html-reporter .jasmine-symbol-summary li {
  display: inline-block;
  width: 8px;
  height: 8px;
  margin: 0;
  padding: 0;
  border-radius: 50%;
  background: var(--tf-rule-strong);
  font-size: 0;
}
.jasmine_html-reporter .jasmine-symbol-summary li.jasmine-passed {
  background: var(--tf-green);
}
.jasmine_html-reporter .jasmine-symbol-summary li.jasmine-failed {
  background: var(--tf-red);
}
.jasmine_html-reporter .jasmine-symbol-summary li.jasmine-pending,
.jasmine_html-reporter .jasmine-symbol-summary li.jasmine-excluded {
  background: var(--tf-amber);
}
.jasmine_html-reporter .jasmine-summary {
  margin: 0;
  padding: 0;
}
.jasmine_html-reporter .jasmine-suite {
  list-style: none;
  margin: 0;
  padding: 18px 0;
  border-top: 1px solid var(--tf-rule);
}
.jasmine_html-reporter .jasmine-suite:last-child {
  border-bottom: 1px solid var(--tf-rule);
}
.jasmine_html-reporter .jasmine-suite-detail {
  font-family: var(--tf-font-serif);
  font-size: 20px;
  font-weight: 500;
  color: var(--tf-ink);
  margin-bottom: 10px;
}
.jasmine_html-reporter .jasmine-specs {
  list-style: none;
  margin: 0;
  padding: 0;
}
.jasmine_html-reporter .jasmine-specs li {
  padding: 6px 0;
  font-size: 13.5px;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
}
.jasmine_html-reporter .jasmine-specs li.jasmine-passed a {
  color: var(--tf-ink-secondary);
}
.jasmine_html-reporter .jasmine-specs li.jasmine-passed::after {
  content: "Passed";
  font-size: 12px;
  color: var(--tf-green);
  flex-shrink: 0;
}
.jasmine_html-reporter .jasmine-specs li.jasmine-failed a {
  color: var(--tf-red);
}
.jasmine_html-reporter .jasmine-specs li.jasmine-failed::after {
  content: "Failed";
  font-size: 12px;
  color: var(--tf-red);
  flex-shrink: 0;
}
.jasmine_html-reporter .jasmine-specs li.jasmine-pending a {
  color: var(--tf-amber);
}
.jasmine_html-reporter .jasmine-specs li.jasmine-pending::after {
  content: "Pending";
  font-size: 12px;
  color: var(--tf-amber);
  flex-shrink: 0;
}
.jasmine_html-reporter .jasmine-result-message,
.jasmine_html-reporter .jasmine-stack-trace {
  font-family: var(--tf-font-mono);
  font-size: 12px;
  line-height: 1.6;
  padding: 14px 0;
  margin: 8px 0 0;
  border-top: 1px solid var(--tf-rule);
  border-bottom: 1px solid var(--tf-rule);
  color: var(--tf-red);
  white-space: pre-wrap;
  overflow-x: auto;
}
.jasmine_html-reporter .jasmine-stack-trace {
  color: var(--tf-ink-secondary);
}
.testify-run-footer {
  max-width: 760px;
  margin: 28px auto 0;
  padding-top: 18px;
  border-top: 1px solid var(--tf-rule);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 12.5px;
  color: var(--tf-ink-muted);
}
@media (max-width: 640px) {
  body {
    padding: 0 18px 48px;
  }
  .testify-run-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }
  .testify-run-header__title {
    font-size: 30px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .jasmine_html-reporter *,
  .testify-run-header * {
    animation: none !important;
    transition: none !important;
  }
}
</style>`;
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
        <p class="testify-run-header__eyebrow">Test Runner</p>
        <h1 class="testify-run-header__title">${escapeHtml(title)}</h1>
      </div>
    </div>
    <p class="testify-run-header__meta">Jasmine</p>
  </header>
  <div class="jasmine_html-reporter"></div>
</div>`;
}
