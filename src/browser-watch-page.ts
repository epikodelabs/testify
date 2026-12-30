// Standalone minimalistic watch mode surface with asymmetrical rainbow botanical ornaments.
// Pure inline SVG ornament in normal document flow: open alabaster canvas, zero fixed backdrops, zero scroll redraw.
export function getWatchPageStyles(): string {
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
  --tf-accent: #2e5e4e;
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
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  background: var(--tf-canvas);
  color: var(--tf-ink);
  font-family: var(--tf-font-sans);
  -webkit-font-smoothing: antialiased;
}
.jasmine_html-reporter:empty {
  display: none;
}
.jasmine_html-reporter {
  width: min(680px, 100%);
  box-sizing: border-box;
  margin: 32px auto 0;
  padding: 24px 0 0;
  border-top: 1px solid var(--tf-rule);
  color: var(--tf-ink);
  font-family: var(--tf-font-sans);
}
.testify-watch {
  --watch-accent: var(--tf-green);
  position: relative;
  width: min(680px, 100%);
  box-sizing: border-box;
  margin-top: 64px;
  padding: 28px 0 20px;
  background: transparent;
  overflow: hidden;
}
.testify-watch > *:not(.testify-watch__corner):not(.testify-watch__sprig) {
  position: relative;
  z-index: 1;
}
.testify-watch__corner {
  position: absolute;
  top: -40px;
  right: -52px;
  width: 230px;
  height: 230px;
  opacity: 0.54;
  transform: rotate(-16deg);
  pointer-events: none;
  z-index: 0;
}
.testify-watch__sprig {
  position: absolute;
  bottom: 4px;
  left: -18px;
  width: 220px;
  height: 118px;
  opacity: 0.74;
  transform: rotate(4deg);
  pointer-events: none;
  z-index: 0;
}
.testify-watch[data-state="loading"],
.testify-watch[data-state="updating"] {
  --watch-accent: var(--tf-amber);
}
.testify-watch[data-state="updated"] {
  --watch-accent: var(--tf-green);
}
.testify-watch[data-state="error"] {
  --watch-accent: var(--tf-red);
}
.testify-watch__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding-bottom: 26px;
  border-bottom: 1px solid var(--tf-rule);
}
.testify-watch__heading {
  display: flex;
  align-items: center;
  gap: 18px;
  min-width: 0;
}
.testify-watch__pulse {
  position: relative;
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
}
.testify-watch__pulse::before,
.testify-watch__pulse::after {
  content: "";
  position: absolute;
  inset: 2px;
  border-radius: 50%;
  border: 1px solid var(--watch-accent);
  opacity: 0;
  animation: testify-watch-pulse 3.2s cubic-bezier(0.16, 1, 0.3, 1) infinite;
}
.testify-watch__pulse::after {
  animation-delay: 1.6s;
}
.testify-watch__mandala {
  width: 36px;
  height: 36px;
  display: block;
}
.testify-watch__mandala-outer,
.testify-watch__mandala-inner {
  transform-box: fill-box;
  transform-origin: center;
}
.testify-watch__mandala-outer {
  animation: testify-watch-spin 24s linear infinite;
}
.testify-watch__mandala-inner {
  animation: testify-watch-spin-rev 18s linear infinite;
}
.testify-watch[data-state="updating"] .testify-watch__mandala-outer,
.testify-watch[data-state="loading"] .testify-watch__mandala-outer {
  animation-duration: 5.5s;
}
.testify-watch[data-state="updating"] .testify-watch__mandala-inner,
.testify-watch[data-state="loading"] .testify-watch__mandala-inner {
  animation-duration: 4s;
}
.testify-watch[data-state="updating"] .testify-watch__pulse::before,
.testify-watch[data-state="updating"] .testify-watch__pulse::after,
.testify-watch[data-state="loading"] .testify-watch__pulse::before,
.testify-watch[data-state="loading"] .testify-watch__pulse::after {
  animation-duration: 1.2s;
}
.testify-watch[data-state="updated"] .testify-watch__pulse::before,
.testify-watch[data-state="updated"] .testify-watch__pulse::after,
.testify-watch[data-state="error"] .testify-watch__pulse::before,
.testify-watch[data-state="error"] .testify-watch__pulse::after {
  animation: none;
  opacity: 0.2;
}
.testify-watch[data-state="error"] .testify-watch__mandala-outer,
.testify-watch[data-state="error"] .testify-watch__mandala-inner {
  animation-play-state: paused;
}
.testify-watch__eyebrow {
  margin: 0 0 2px;
  color: var(--tf-ink-muted);
  font-size: 12.5px;
  font-weight: 400;
  letter-spacing: 0.02em;
}
.testify-watch__title {
  margin: 0;
  color: var(--tf-ink);
  font-family: var(--tf-font-serif);
  font-size: 38px;
  font-weight: 500;
  line-height: 1.1;
  letter-spacing: -0.01em;
  text-wrap: balance;
}
.testify-watch__status {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  color: var(--watch-accent);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.3;
  white-space: nowrap;
  transition: color 180ms cubic-bezier(0.16, 1, 0.3, 1);
}
.testify-watch[data-state="updated"] .testify-watch__status {
  animation: testify-watch-flash 0.6s ease-out;
}
.testify-watch__status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--watch-accent);
  flex-shrink: 0;
}
.testify-watch__description {
  margin: 24px 0 0;
  max-width: 58ch;
  color: var(--tf-ink-secondary);
  font-size: 15px;
  line-height: 1.7;
}
.testify-watch__playground {
  margin-top: 30px;
  padding-top: 24px;
  border-top: 1px solid var(--tf-rule);
}
.testify-watch__playground h2 {
  margin: 0;
  color: var(--tf-ink);
  font-family: var(--tf-font-serif);
  font-size: 22px;
  font-weight: 500;
  line-height: 1.25;
}
.testify-watch__playground p {
  margin: 6px 0 0;
  color: var(--tf-ink-muted);
  font-size: 13.5px;
  line-height: 1.5;
}
.testify-watch__commands {
  list-style: none;
  margin: 18px 0 0;
  padding: 0;
}
.testify-watch__commands li {
  display: grid;
  grid-template-columns: minmax(210px, 1fr) minmax(0, 1.15fr);
  align-items: baseline;
  gap: 16px;
  padding: 12px 0;
  border-top: 1px solid var(--tf-rule);
  font-size: 13.5px;
}
.testify-watch__commands li:last-child {
  border-bottom: 1px solid var(--tf-rule);
}
.testify-watch__commands code,
.testify-watch__playground p code {
  color: var(--tf-ink);
  font-family: var(--tf-font-mono);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}
.testify-watch__commands span {
  color: var(--tf-ink-secondary);
}
.testify-watch__divider {
  margin: 26px 0 8px;
}
.testify-watch__footer {
  margin-top: 12px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.testify-watch__hint {
  margin: 0;
  color: var(--tf-ink-muted);
  font-size: 12.5px;
}
.testify-watch__hint kbd {
  display: inline-block;
  padding: 1px 5px;
  border: 1px solid var(--tf-rule-strong);
  border-radius: 3px;
  color: var(--tf-ink-secondary);
  font-family: var(--tf-font-mono);
  font-size: 11px;
  line-height: 1.4;
}
@keyframes testify-watch-pulse {
  0% { transform: scale(0.75); opacity: 0.5; }
  85%, 100% { transform: scale(1.65); opacity: 0; }
}
@keyframes testify-watch-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
@keyframes testify-watch-spin-rev {
  from { transform: rotate(360deg); }
  to { transform: rotate(0deg); }
}
@keyframes testify-watch-flash {
  0% { opacity: 0.45; }
  100% { opacity: 1; }
}
@media (max-width: 640px) {
  body {
    padding: 0 18px 48px;
  }
  .testify-watch {
    margin-top: 20px;
  }
  .testify-watch__header {
    flex-direction: column;
    align-items: flex-start;
    gap: 14px;
  }
  .testify-watch__title {
    font-size: 32px;
  }
  .testify-watch__commands li {
    grid-template-columns: 1fr;
    gap: 4px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .testify-watch *,
  .testify-watch *::before,
  .testify-watch *::after {
    animation: none !important;
    transition: none !important;
  }
}
</style>`;
}

export function getWatchPageHtml(): string {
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
  return `<main class="testify-watch" id="testify-watch" data-state="ready">
  <svg class="testify-watch__corner" viewBox="-100 -100 200 200" aria-hidden="true">
    <circle r="92" fill="none" stroke="#fcbf49" stroke-width="0.9" stroke-dasharray="10 6" opacity="0.65"/>
    <circle r="70" fill="none" stroke="#2a9d8f" stroke-width="0.8" stroke-dasharray="6 5" opacity="0.5"/>
    ${cornerInner}
    ${cornerPetals}
  </svg>
  <svg class="testify-watch__sprig" viewBox="0 0 220 120" aria-hidden="true">
    <path d="M6 114 Q70 52 210 24" fill="none" stroke="#2a9d8f" stroke-width="1.8" opacity="0.55"/>
    <path d="M24 114 Q96 72 196 62" fill="none" stroke="#5e60ce" stroke-width="1.3" opacity="0.45"/>
    <path d="M58 76 C46 48 64 30 82 40 C86 58 74 72 58 76 Z" fill="#f77f00" opacity="0.34"/>
    <path d="M102 52 C96 24 118 10 134 24 C132 42 118 50 102 52 Z" fill="#e63946" opacity="0.32"/>
    <path d="M148 38 C148 16 170 8 182 22 C176 36 162 40 148 38 Z" fill="#277da1" opacity="0.34"/>
    <path d="M108 76 C126 60 148 68 144 86 C128 92 114 86 108 76 Z" fill="#fcbf49" opacity="0.42"/>
    <path d="M158 64 C178 52 198 64 190 80 C174 84 162 76 158 64 Z" fill="#f15bb5" opacity="0.32"/>
  </svg>
  <div class="testify-watch__header">
    <div class="testify-watch__heading">
      <span class="testify-watch__pulse" aria-hidden="true">
        <svg class="testify-watch__mandala" viewBox="-22 -22 44 44">
          <g class="testify-watch__mandala-outer" fill="none" stroke-width="1.2">
            <circle r="19" stroke="#5e60ce" opacity="0.24" stroke-dasharray="16 8"/>
            <path stroke="#e63946" d="M0 -18 C3.6 -12.5 3.6 -6.2 0 -3.2 C-3.6 -6.2 -3.6 -12.5 0 -18 Z"/>
            <path stroke="#f77f00" d="M0 -18 C3.6 -12.5 3.6 -6.2 0 -3.2 C-3.6 -6.2 -3.6 -12.5 0 -18 Z" transform="rotate(45)"/>
            <path stroke="#fcbf49" d="M0 -18 C3.6 -12.5 3.6 -6.2 0 -3.2 C-3.6 -6.2 -3.6 -12.5 0 -18 Z" transform="rotate(90)"/>
            <path stroke="#2a9d8f" d="M0 -18 C3.6 -12.5 3.6 -6.2 0 -3.2 C-3.6 -6.2 -3.6 -12.5 0 -18 Z" transform="rotate(135)"/>
            <path stroke="#277da1" d="M0 -18 C3.6 -12.5 3.6 -6.2 0 -3.2 C-3.6 -6.2 -3.6 -12.5 0 -18 Z" transform="rotate(180)"/>
            <path stroke="#5e60ce" d="M0 -18 C3.6 -12.5 3.6 -6.2 0 -3.2 C-3.6 -6.2 -3.6 -12.5 0 -18 Z" transform="rotate(225)"/>
            <path stroke="#9b5de5" d="M0 -18 C3.6 -12.5 3.6 -6.2 0 -3.2 C-3.6 -6.2 -3.6 -12.5 0 -18 Z" transform="rotate(270)"/>
            <path stroke="#f15bb5" d="M0 -18 C3.6 -12.5 3.6 -6.2 0 -3.2 C-3.6 -6.2 -3.6 -12.5 0 -18 Z" transform="rotate(315)"/>
          </g>
          <g class="testify-watch__mandala-inner" opacity="0.86">
            <path fill="#f77f00" d="M0 -10.5 C2.2 -7 2.2 -3.8 0 -2 C-2.2 -3.8 -2.2 -7 0 -10.5 Z" transform="rotate(22.5)"/>
            <path fill="#fcbf49" d="M0 -10.5 C2.2 -7 2.2 -3.8 0 -2 C-2.2 -3.8 -2.2 -7 0 -10.5 Z" transform="rotate(67.5)"/>
            <path fill="#2a9d8f" d="M0 -10.5 C2.2 -7 2.2 -3.8 0 -2 C-2.2 -3.8 -2.2 -7 0 -10.5 Z" transform="rotate(112.5)"/>
            <path fill="#277da1" d="M0 -10.5 C2.2 -7 2.2 -3.8 0 -2 C-2.2 -3.8 -2.2 -7 0 -10.5 Z" transform="rotate(157.5)"/>
            <path fill="#5e60ce" d="M0 -10.5 C2.2 -7 2.2 -3.8 0 -2 C-2.2 -3.8 -2.2 -7 0 -10.5 Z" transform="rotate(202.5)"/>
            <path fill="#9b5de5" d="M0 -10.5 C2.2 -7 2.2 -3.8 0 -2 C-2.2 -3.8 -2.2 -7 0 -10.5 Z" transform="rotate(247.5)"/>
            <path fill="#f15bb5" d="M0 -10.5 C2.2 -7 2.2 -3.8 0 -2 C-2.2 -3.8 -2.2 -7 0 -10.5 Z" transform="rotate(292.5)"/>
            <path fill="#e63946" d="M0 -10.5 C2.2 -7 2.2 -3.8 0 -2 C-2.2 -3.8 -2.2 -7 0 -10.5 Z" transform="rotate(337.5)"/>
          </g>
          <circle r="3.2" fill="var(--tf-canvas)"/>
          <circle r="1.8" fill="var(--watch-accent)"/>
        </svg>
      </span>
      <div>
        <p class="testify-watch__eyebrow">Test Watch</p>
        <h1 class="testify-watch__title">Testify is ready</h1>
      </div>
    </div>
    <div class="testify-watch__status" id="testify-watch-status" data-state="ready" role="status" aria-live="polite">
      <span class="testify-watch__status-dot" aria-hidden="true"></span>
      <span data-testify-watch-label>Watching for changes</span>
    </div>
  </div>
  <p class="testify-watch__description">
    Edit a spec or source file to rebuild and re-run affected tests silently in place.
  </p>
  <section class="testify-watch__playground" aria-label="Playground commands">
    <h2>Console session</h2>
    <p>Control the watch loop from DevTools with <code>session</code>.</p>
    <ul class="testify-watch__commands">
      <li><code>session.tests()</code><span>List discovered specs</span></li>
      <li><code>await session.runSpec('name')</code><span>Run matching specs</span></li>
      <li><code>await session.rerun()</code><span>Repeat previous run</span></li>
      <li><code>session.help()</code><span>View session reference</span></li>
    </ul>
  </section>
  <div class="testify-watch__divider" aria-hidden="true">
    <svg viewBox="0 0 680 16" width="100%" height="16" preserveAspectRatio="xMidYMid meet">
      <line x1="0" y1="8" x2="282" y2="8" stroke="#e5e2da" stroke-width="1"/>
      <circle cx="298" cy="8" r="2.4" fill="#e63946"/>
      <circle cx="312" cy="8" r="2.4" fill="#f77f00"/>
      <circle cx="326" cy="8" r="2.4" fill="#fcbf49"/>
      <circle cx="340" cy="8" r="2.4" fill="#2a9d8f"/>
      <circle cx="354" cy="8" r="2.4" fill="#277da1"/>
      <circle cx="368" cy="8" r="2.4" fill="#5e60ce"/>
      <circle cx="382" cy="8" r="2.4" fill="#f15bb5"/>
      <line x1="398" y1="8" x2="680" y2="8" stroke="#e5e2da" stroke-width="1"/>
    </svg>
  </div>
  <div class="testify-watch__footer">
    <p class="testify-watch__hint">Press <kbd>Ctrl</kbd> + <kbd>C</kbd> in the terminal to stop.</p>
  </div>
</main>
<div class="jasmine_html-reporter"></div>`;
}

export function getWatchPageStatusScript(): string {
  return `(() => {
  const container = document.getElementById('testify-watch');
  const status = document.getElementById('testify-watch-status');
  if (!status) return;
  window.__testifyWatchStatus = function (state, message) {
    if (state) {
      status.dataset.state = state;
      if (container) container.dataset.state = state;
    }
    if (typeof message === 'string' && message) {
      const label = status.querySelector('[data-testify-watch-label]');
      if (label) label.textContent = message;
    }
  };
})();`;
}
