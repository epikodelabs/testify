import { supportsColor } from './ansi-constants';

describe('Color support detection', () => {
  const originalIsTTY = Object.getOwnPropertyDescriptor(process.stdout, 'isTTY');
  let originalNoColor: string | undefined;
  let originalForceColor: string | undefined;

  const setTTY = (value: boolean): void => {
    Object.defineProperty(process.stdout, 'isTTY', {
      value,
      configurable: true,
    });
  };

  beforeEach(() => {
    originalNoColor = process.env.NO_COLOR;
    originalForceColor = process.env.FORCE_COLOR;
    delete process.env.NO_COLOR;
    delete process.env.FORCE_COLOR;
  });

  afterEach(() => {
    if (originalIsTTY) {
      Object.defineProperty(process.stdout, 'isTTY', originalIsTTY);
    } else {
      delete (process.stdout as { isTTY?: boolean }).isTTY;
    }
    if (originalNoColor === undefined) delete process.env.NO_COLOR;
    else process.env.NO_COLOR = originalNoColor;
    if (originalForceColor === undefined) delete process.env.FORCE_COLOR;
    else process.env.FORCE_COLOR = originalForceColor;
  });

  it('falls back to TTY detection when FORCE_COLOR is unset', () => {
    setTTY(true);
    expect(supportsColor()).toBe(true);

    setTTY(false);
    expect(supportsColor()).toBe(false);
  });

  it('treats FORCE_COLOR=0 and FORCE_COLOR=false as opt-outs even on a TTY', () => {
    setTTY(true);

    process.env.FORCE_COLOR = '0';
    expect(supportsColor()).toBe(false);

    process.env.FORCE_COLOR = 'false';
    expect(supportsColor()).toBe(false);

    process.env.FORCE_COLOR = 'FALSE';
    expect(supportsColor()).toBe(false);
  });

  it('still forces color for FORCE_COLOR=1/true on a non-TTY', () => {
    setTTY(false);

    for (const value of ['1', 'true', '2']) {
      process.env.FORCE_COLOR = value;
      expect(supportsColor()).toBe(true);
    }
  });

  it('lets NO_COLOR win over FORCE_COLOR', () => {
    setTTY(true);
    process.env.FORCE_COLOR = '1';
    process.env.NO_COLOR = '1';

    expect(supportsColor()).toBe(false);
  });
});
