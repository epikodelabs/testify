import {
  getTestRunPageHtml,
  getTestRunPageStyles,
  getTestRunReportScript,
} from './browser-test-run-page';

describe('Browser test run page report', () => {
  it('renders clickable summary metrics with a sortable metric list', () => {
    const script = getTestRunReportScript();
    const styles = getTestRunPageStyles();
    const html = getTestRunPageHtml('Testify');
    
    expect(html).toContain('id="testify-report"');
    expect(styles).toContain('.testify-metric {');
    expect(styles).toContain('.testify-metric-panel {');
    expect(styles).toContain('.testify-sort {');

    expect(
      () => new Function(script), // NOSONAR - test evaluates generated browser script
    ).not.toThrow();
    expect(script).toContain('function renderReport(doneResult, preferredTab)');
    expect(script).toContain("showMetricPanel(container, 'failed')");
    expect(script).not.toContain('liveActiveTab');
    expect(script).not.toContain('testify-tab--failures');
    expect(script).not.toContain('No failed specs yet.');
    expect(script).not.toContain('data-testify-tab="failures"');
    expect(script).not.toContain('data-testify-panel="failures"');
    expect(script).toContain("activateTab(container, 'specs')");
    expect(script).toContain('renderLiveSuites');
    expect(script).toContain('testify-spec--');
    expect(script).toContain('data-testify-tab="specs"');
    expect(script).toContain('data-testify-metric="');
    expect(script).toContain('data-testify-metric-panel');
    expect(script).toContain('data-testify-sort="');
    expect(script).toContain('aria-sort="');
    expect(script).toContain("metricButton('suites'");
    expect(script).toContain("metricButton('passed'");
    expect(script).toContain("metricButton('failed'");
    expect(script).toContain("metricButton('pending'");
    expect(script).toContain("metricButton('excluded'");
    expect(script).toContain('renderMetricPanel');
    expect(script).toContain('toggleMetricSort');
    expect(styles).toContain('.testify-verdict {');
    expect(styles).toContain('.testify-verdict__art {');
    expect(styles).toContain('.testify-verdict__caption {');
    expect(script).toContain('VERDICT_ART');
    expect(script).toContain('testify-verdict__art');
    expect(script).toContain('group[Math.floor(Math.random() * group.length)]');
    expect(script).toContain('illustration.caption');
    expect(script).toContain('Up top! All green');
    expect(script).toContain('Nailed it');
    expect(script).toContain("Chef's kiss");
    expect(script).toContain('Caught a bug');
    expect(script).toContain('Where are the specs?');
    expect(script).toContain('Nothing to run');
    expect(script).toContain('data:image/png;base64,');
  });

  it('keeps category controls in the completed summary and shows failures while running', () => {
    const script = getTestRunReportScript();
    const styles = getTestRunPageStyles();

    expect(styles).not.toContain('.testify-spec-filters');
    expect(script).not.toContain('data-testify-spec-filter');
    expect(script).not.toContain('specFilter');
    expect(script).toContain("normalizeStatus(child.result.status) !== 'failed'");
    expect(script).toContain("showMetricPanel(container, 'failed')");
    expect(script).toContain('function renderSummary(doneResult, analysis)');
  });

  it('renders report events received from the isolated runtime iframe', () => {
    const script = getTestRunReportScript();

    expect(script).not.toContain('window.jasmine.getEnv()');
    expect(script).toContain('function handleReportEvent(name, payload)');
    expect(script).toContain("data.type === 'testify:finished'");
    expect(script).toContain("data.type === 'testify:report'");
    expect(script).toContain('window.jasmineFinished = true;');
    expect(script).toContain("var runtimeFrameId = 'testify-runtime-frame';");
    expect(script).toContain('event.source !== frame.contentWindow');
  });
});
