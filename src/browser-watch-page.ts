// Standalone minimalistic watch mode surface with asymmetrical rainbow botanical ornaments.
// Paper canvas, common font stacks, hairline dividers, zero fixed backdrops.
export function getWatchPageStyles(): string {
  return `<style>
:root {
  --tf-canvas: #faf9f6;
  --tf-surface: #ffffff;
  --tf-surface-soft: #f3f1ec;
  --tf-rule: #e5e2da;
  --tf-rule-soft: #efece5;
  --tf-rule-strong: #cfcac0;
  --tf-ink: #1f1e1c;
  --tf-ink-secondary: #5c5952;
  --tf-ink-muted: #78746c;
  --tf-accent: #2e5e4e;
  --tf-green: #2e5e4e;
  --tf-amber: #966820;
  --tf-red: #9b3a32;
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
  width: min(760px, 100%);
  margin: 24px auto 0;
  padding: 0;
  color: var(--tf-ink);
  font-family: var(--tf-font-sans);
}
.testify-watch {
  --watch-accent: var(--tf-green);
  position: relative;
  width: min(760px, 100%);
  margin: 0 auto;
  padding: 52px 0 20px;
  background: transparent;
  overflow: visible;
}
.testify-watch > *:not(.testify-watch__corner):not(.testify-watch__sprig) {
  position: relative;
  z-index: 1;
}
.testify-watch__corner {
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
.testify-watch__sprig {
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
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  margin: 0 0 38px;
  padding-right: 200px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--tf-rule);
}
.testify-watch__heading {
  min-width: 0;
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
  font-size: 36px;
  font-weight: 500;
  line-height: 1.1;
  letter-spacing: -0.01em;
  white-space: nowrap;
}
.testify-watch__summary {
  padding: 16px 0 14px;
  border-bottom: 1px solid var(--tf-rule);
}
.testify-watch__status {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: 0;
  color: var(--tf-ink);
  font-size: 14px;
  font-weight: 500;
  line-height: 1.4;
}
.testify-watch[data-state="updated"] .testify-watch__status {
  animation: testify-watch-flash 0.6s ease-out;
}
.testify-watch__status-dot {
  position: relative;
  flex: 0 0 7px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--watch-accent);
}
.testify-watch__status-dot::before,
.testify-watch__status-dot::after {
  content: "";
  position: absolute;
  inset: -1px;
  border-radius: 50%;
  border: 1px solid var(--watch-accent);
  opacity: 0;
  animation: testify-watch-pulse 3.2s cubic-bezier(0.16, 1, 0.3, 1) infinite;
}
.testify-watch__status-dot::after {
  animation-delay: 1.6s;
}
.testify-watch[data-state="updating"] .testify-watch__status-dot::before,
.testify-watch[data-state="updating"] .testify-watch__status-dot::after,
.testify-watch[data-state="loading"] .testify-watch__status-dot::before,
.testify-watch[data-state="loading"] .testify-watch__status-dot::after {
  animation-duration: 1.2s;
}
.testify-watch[data-state="updated"] .testify-watch__status-dot::before,
.testify-watch[data-state="updated"] .testify-watch__status-dot::after,
.testify-watch[data-state="error"] .testify-watch__status-dot::before,
.testify-watch[data-state="error"] .testify-watch__status-dot::after {
  animation: none;
  opacity: 0.2;
}
.testify-watch__hints {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 6px 18px;
  margin: -24px auto 14px;
}
.testify-watch__hint {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 4px;
  margin: 0;
  color: var(--tf-ink-muted);
  font-size: 12.5px;
  letter-spacing: 0.01em;
  text-align: center;
}
.testify-watch__hint kbd {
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
.testify-watch__description {
  margin: 5px 0 0 16px;
  max-width: 60ch;
  color: var(--tf-ink-secondary);
  font-size: 13px;
  line-height: 1.6;
}
.testify-watch__playground {
  margin-top: 0;
  padding: 18px 0 56px;
  border-top: 0;
}
.testify-watch__playground h2 {
  margin: 0;
  color: var(--tf-green);
  font-family: var(--tf-font-serif);
  font-size: 20px;
  font-weight: 500;
  line-height: 1.25;
}
.testify-watch__playground p {
  margin: 5px 0 0;
  color: var(--tf-ink-muted);
  font-size: 12.5px;
  line-height: 1.5;
}
.testify-watch__commands {
  list-style: none;
  margin: 14px 0 0;
  padding: 0;
  border-top: 1px solid var(--tf-rule);
}
.testify-watch__commands li {
  display: grid;
  grid-template-columns: minmax(220px, 1fr) minmax(0, 1.05fr);
  align-items: baseline;
  gap: 16px;
  padding: 9px 0;
  border-bottom: 1px solid var(--tf-rule-soft);
  font-size: 13px;
  line-height: 1.5;
}
.testify-watch__commands li:last-child {
  border-bottom: 0;
}
.testify-watch__commands code,
.testify-watch__playground p code {
  color: var(--tf-ink);
  font-family: var(--tf-font-mono);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.testify-watch__commands span {
  color: var(--tf-ink-secondary);
}
.testify-watch__divider {
  margin: 28px 0 0;
  line-height: 0;
}
.testify-watch__divider svg {
  display: block;
  width: 100%;
  height: 16px;
}
@keyframes testify-watch-pulse {
  0% { transform: scale(0.75); opacity: 0.5; }
  85%, 100% { transform: scale(1.65); opacity: 0; }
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
    padding-top: 120px;
  }
  .testify-watch__header {
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    margin-bottom: 30px;
    padding-right: 0;
  }
  .testify-watch__title {
    font-size: 28px;
  }
  .testify-watch__corner {
    top: 8px;
    right: 16px;
    width: 92px;
    height: 92px;
    opacity: 0.46;
  }
  .testify-watch__hints {
    flex-direction: column;
    gap: 6px;
    margin-top: -18px;
    margin-bottom: 12px;
  }
  .testify-watch__playground {
    padding-bottom: 40px;
  }
  .testify-watch__commands li {
    grid-template-columns: 1fr;
    gap: 3px;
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
  const dividerDots = palette
    .slice(0, 7)
    .map((c, i) => `<circle cx="${338 + i * 14}" cy="8" r="2.4" fill="${c}"/>`)
    .join('\n      ');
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
      <div>
        <p class="testify-watch__eyebrow">Test Watch</p>
        <h1 class="testify-watch__title">Testify is ready</h1>
      </div>
    </div>
  </div>
  <div class="testify-watch__hints">
    <p class="testify-watch__hint">Press <kbd>F12</kbd> to open the DevTools console.</p>
    <p class="testify-watch__hint">Press <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Enter</kbd> to close watch mode.</p>
  </div>
  <div class="testify-watch__summary">
    <p class="testify-watch__status" id="testify-watch-status" data-state="ready" role="status" aria-live="polite">
      <span class="testify-watch__status-dot" aria-hidden="true"></span>
      <span data-testify-watch-label>Watching for changes</span>
    </p>
    <p class="testify-watch__description">
      Edit a spec or source file to rebuild and re-run affected tests silently in place.
    </p>
  </div>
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
    <svg viewBox="0 0 760 16" width="100%" height="16" preserveAspectRatio="xMidYMid meet">
      <line x1="0" y1="8" x2="322" y2="8" stroke="#e5e2da" stroke-width="1"/>
      ${dividerDots}
      <line x1="438" y1="8" x2="760" y2="8" stroke="#e5e2da" stroke-width="1"/>
    </svg>
  </div>
</main>
<div class="jasmine_html-reporter"></div>`;
}

export function getWatchPageStatusScript(): string {
  return `(() => {
  const container = document.getElementById('testify-watch');
  const status = document.getElementById('testify-watch-status');
  if (!status) return;
  const runtimeFrameId = 'testify-runtime-frame';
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
  function getRuntimeWindow() {
    const frame = document.getElementById(runtimeFrameId);
    return frame ? frame.contentWindow : null;
  }
  window.addEventListener('message', function (event) {
    const frame = document.getElementById(runtimeFrameId);
    if (!frame || event.source !== frame.contentWindow) return;
    const data = event.data;
    if (!data || data.source !== 'testify-runtime') return;
    if (data.type === 'testify:watch-status') {
      window.__testifyWatchStatus(data.state, data.message);
    }
  });
  try {
    Object.defineProperty(window, 'session', {
      configurable: true,
      enumerable: false,
      get: function () {
        const runtimeWindow = getRuntimeWindow();
        return runtimeWindow ? runtimeWindow.session : undefined;
      }
    });
  } catch (error) {}
  let exiting = false;
  document.addEventListener('keydown', function (event) {
    if (exiting || event.repeat) return;
    if (!event.ctrlKey || !event.shiftKey || event.altKey || event.metaKey) return;
    if (event.key !== 'Enter') return;
    event.preventDefault();
    exiting = true;
    const runtimeWindow = getRuntimeWindow();
    const host = runtimeWindow && (runtimeWindow.__testifyHost || runtimeWindow.__testifyForwarder);
    const sent = host && typeof host.send === 'function'
      ? host.send({ type: 'session:exit', timestamp: Date.now() })
      : false;
    if (!sent) window.close();
  });
})();`;
}
