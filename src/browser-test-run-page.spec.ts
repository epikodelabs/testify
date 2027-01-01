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
    expect(script).toContain('collectLiveFailures');
    expect(script).toContain('renderLiveFailures');
    expect(script).toContain('liveActiveTab');
    expect(script).toContain('Failed specs');
    expect(script).toContain('No failed specs yet.');
    expect(script).toContain('function renderReport(doneResult, preferredTab)');
    expect(script).toContain("showMetricPanel(container, 'failed')");
    expect(script).toContain("var activeTab = liveActiveTab === 'specs' ? 'specs' : 'failures';");
    expect(script).toContain('data-testify-tab="failures"');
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
