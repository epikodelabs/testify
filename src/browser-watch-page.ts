// Landing surface for watch mode. The HMR page is a headless test host with no
// visible Jasmine reporter, so without this the browser window stays blank.
export function getWatchPageStyles(): string {
  return `<style>
html, body {
  min-height: 100%;
}
body {
  margin: 0;
  padding: 32px 16px;
  box-sizing: border-box;
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow-y: auto;
  background:
    radial-gradient(circle at 18% 12%, rgba(56, 189, 248, 0.16), transparent 46%),
    radial-gradient(circle at 82% 88%, rgba(167, 139, 250, 0.14), transparent 46%),
    #0b1020;
  color: #e6ebf5;
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
}
.jasmine_html-reporter:empty {
  display: none;
}
.testify-watch {
  --watch-accent: #38bdf8;
  width: min(640px, 100%);
  box-sizing: border-box;
  padding: 32px;
  border: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: 20px;
  background: rgba(15, 23, 42, 0.78);
  box-shadow: 0 24px 60px rgba(2, 6, 23, 0.55);
  backdrop-filter: blur(12px);
}
.testify-watch[data-state="loading"],
.testify-watch[data-state="updating"] {
  --watch-accent: #fbbf24;
}
.testify-watch[data-state="updated"] {
  --watch-accent: #4ade80;
}
.testify-watch[data-state="error"] {
  --watch-accent: #f87171;
}
.testify-watch__header {
  display: flex;
  align-items: center;
  gap: 20px;
}
.testify-watch__pulse {
  position: relative;
  flex: 0 0 54px;
  width: 54px;
  height: 54px;
  display: grid;
  place-items: center;
}
.testify-watch__pulse::before,
.testify-watch__pulse::after {
  content: "";
  position: absolute;
  inset: 8px;
  border-radius: 50%;
  border: 1px solid var(--watch-accent);
  animation: testify-watch-pulse 2.4s cubic-bezier(0.2, 0.6, 0.35, 1) infinite;
}
.testify-watch__pulse::after {
  animation-delay: 1.2s;
}
.testify-watch__pulse-core {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--watch-accent);
  box-shadow: 0 0 18px var(--watch-accent);
  animation: testify-watch-breathe 2.4s ease-in-out infinite;
}
.testify-watch[data-state="updating"] .testify-watch__pulse-core,
.testify-watch[data-state="loading"] .testify-watch__pulse-core {
  animation-duration: 0.9s;
}
.testify-watch[data-state="updating"] .testify-watch__pulse::before,
.testify-watch[data-state="updating"] .testify-watch__pulse::after,
.testify-watch[data-state="loading"] .testify-watch__pulse::before,
.testify-watch[data-state="loading"] .testify-watch__pulse::after {
  animation-duration: 1.1s;
}
.testify-watch__eyebrow {
  margin: 0 0 4px;
  color: var(--watch-accent);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}
.testify-watch__title {
  margin: 0;
  font-size: 24px;
  line-height: 1.2;
  font-weight: 700;
  letter-spacing: -0.02em;
}
.testify-watch__status {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  width: fit-content;
  margin-top: 24px;
  padding: 7px 12px;
  border: 1px solid color-mix(in srgb, var(--watch-accent) 35%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--watch-accent) 12%, transparent);
  color: #dbe7f7;
  font-size: 13px;
  font-weight: 600;
}
.testify-watch[data-state="updated"] .testify-watch__status {
  animation: testify-watch-flash 0.7s ease-out;
}
.testify-watch__status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--watch-accent);
  box-shadow: 0 0 8px var(--watch-accent);
  animation: testify-watch-breathe 2.4s ease-in-out infinite;
}
.testify-watch__description {
  margin: 18px 0 0;
  color: #b6c3d9;
  font-size: 14px;
  line-height: 1.6;
}
.testify-watch__playground {
  margin-top: 24px;
  padding: 18px 20px;
  border: 1px solid rgba(148, 163, 184, 0.16);
  border-radius: 14px;
  background: rgba(2, 6, 23, 0.35);
}
.testify-watch__playground h2 {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #cbd5e1;
}
.testify-watch__playground p {
  margin: 8px 0 0;
  color: #93a3bc;
  font-size: 13px;
  line-height: 1.5;
}
.testify-watch__commands {
  list-style: none;
  margin: 14px 0 0;
  padding: 0;
  display: grid;
  gap: 9px;
}
.testify-watch__commands li {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px 12px;
  font-size: 13px;
}
.testify-watch__commands code,
.testify-watch__playground p code {
  padding: 2px 6px;
  border: 1px solid rgba(148, 163, 184, 0.16);
  border-radius: 6px;
  background: rgba(15, 23, 42, 0.85);
  color: #e2f2ff;
  font-family: "Cascadia Code", "SFMono-Regular", Consolas, monospace;
  font-size: 12px;
}
.testify-watch__commands span {
  color: #8fa0b8;
}
.testify-watch__hint {
  margin: 20px 0 0;
  color: #7f8ea6;
  font-size: 12px;
}
.testify-watch__hint kbd {
  padding: 1px 5px;
  border: 1px solid rgba(148, 163, 184, 0.25);
  border-bottom-width: 2px;
  border-radius: 4px;
  background: rgba(15, 23, 42, 0.85);
  color: #cbd5e1;
  font-family: inherit;
  font-size: 11px;
}
@keyframes testify-watch-pulse {
  0% { transform: scale(0.65); opacity: 0.75; }
  80%, 100% { transform: scale(1.9); opacity: 0; }
}
@keyframes testify-watch-breathe {
  0%, 100% { transform: scale(0.9); opacity: 0.7; }
  50% { transform: scale(1.1); opacity: 1; }
}
@keyframes testify-watch-flash {
  0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--watch-accent) 55%, transparent); }
  100% { box-shadow: 0 0 0 10px transparent; }
}
@media (prefers-reduced-motion: reduce) {
  .testify-watch *,
  .testify-watch *::before,
  .testify-watch *::after {
    animation: none !important;
  }
}
</style>`;
}

export function getWatchPageHtml(): string {
  return `<main class="testify-watch" id="testify-watch" data-state="ready">
  <div class="testify-watch__header">
    <span class="testify-watch__pulse" aria-hidden="true">
      <span class="testify-watch__pulse-core"></span>
    </span>
    <div>
      <p class="testify-watch__eyebrow">Watch mode</p>
      <h1 class="testify-watch__title">Testify is ready</h1>
    </div>
  </div>
  <div class="testify-watch__status" id="testify-watch-status" data-state="ready" role="status" aria-live="polite">
    <span class="testify-watch__status-dot" aria-hidden="true"></span>
    <span data-testify-watch-label>Watching for changes</span>
  </div>
  <p class="testify-watch__description">
    Edit a spec or source file and Testify will rebuild and hot-update the affected specs in this browser.
  </p>
  <section class="testify-watch__playground" aria-label="Playground commands">
    <h2>Use the Playground from DevTools</h2>
    <p>Open the browser console and drive tests with the <code>session</code> object:</p>
    <ul class="testify-watch__commands">
      <li><code>session.tests()</code><span>List discovered specs</span></li>
      <li><code>await session.runSpec('name')</code><span>Run matching specs</span></li>
      <li><code>session.help()</code><span>Explore the Playground API</span></li>
    </ul>
  </section>
  <p class="testify-watch__hint">Press <kbd>Ctrl</kbd>+<kbd>C</kbd> in the terminal to stop watching.</p>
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
