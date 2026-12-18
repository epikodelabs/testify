import { Logger } from './logger';

describe('Logger output paths', () => {
  it('routes post-preparation status, step, warning, and println calls', () => {
    const previousSuppression = (globalThis as any).__testifySuppressLogs;
    (globalThis as any).__testifySuppressLogs = false;
    const stdout = spyOn(process.stdout, 'write').and.returnValue(true);
    const stderr = spyOn(process.stderr, 'write').and.returnValue(true);

    try {
      const logger = new Logger({ output: false });
      logger.preparationStart('');
      logger.flushPreparation();

      logger.println('status after flush');
      logger.preparationStep('STATUS', 'runtime step');
      logger.warn('runtime warning');
      logger.println('');

      expect(stdout).not.toHaveBeenCalled();
      expect(stderr).not.toHaveBeenCalled();
    } finally {
      (globalThis as any).__testifySuppressLogs = previousSuppression;
    }
  });

  it('prints raw lines when output is enabled', () => {
    const previousSuppression = (globalThis as any).__testifySuppressLogs;
    (globalThis as any).__testifySuppressLogs = false;
    const stdout = spyOn(process.stdout, 'write').and.returnValue(true);

    try {
      const logger = new Logger();
      logger.printlnRaw('raw line');

      expect(stdout).toHaveBeenCalledWith('raw line');
    } finally {
      (globalThis as any).__testifySuppressLogs = previousSuppression;
    }
  });
});
