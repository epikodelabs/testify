import { getReportIllustrations } from './browser-report-illustrations';

describe('browser report illustrations', () => {
  it('loads optimized success, failure, and empty-state sticker groups', () => {
    const illustrations = getReportIllustrations();

    expect(illustrations.passed.length).toBeGreaterThan(1);
    expect(illustrations.failed.length).toBeGreaterThan(1);
    expect(illustrations.empty.length).toBeGreaterThan(0);

    for (const group of [illustrations.passed, illustrations.failed, illustrations.empty]) {
      for (const illustration of group) {
        expect(illustration.src).toMatch(/^data:image\/png;base64,/);
        expect(illustration.caption.length).toBeGreaterThan(0);
      }
    }

    expect(illustrations.passed.map(({ caption }) => caption))
      .toEqual(jasmine.arrayContaining(['Up top! All green', 'Nailed it', "Chef's kiss"]));
    expect(illustrations.failed.map(({ caption }) => caption))
      .toEqual(jasmine.arrayContaining(['Gotcha, bug', 'Let me overthink this']));
    expect(illustrations.empty[0].caption).toBe('Where are the specs?');

    const passedSources = new Set(illustrations.passed.map(({ src }) => src));
    expect(passedSources.size).toBe(illustrations.passed.length);
    const failedSources = new Set(illustrations.failed.map(({ src }) => src));
    expect(failedSources.size).toBe(illustrations.failed.length);
  });
});
