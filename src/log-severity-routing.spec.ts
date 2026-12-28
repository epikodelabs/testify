import * as fs from 'node:fs';
import * as path from 'node:path';

interface SeverityMessage {
  group: string;
  key: string;
}

function collectSeverityMessages(
  source: string,
  marker: '%warn%' | '%error%',
): SeverityMessage[] {
  const messages: SeverityMessage[] = [];
  const lines = source.split(/\r?\n/);

  let index = 0;
  while (index < lines.length) {
    const groupMatch = /^export const (\w+)\s*=\s*\{/.exec(lines[index]);
    if (!groupMatch) {
      index++;
      continue;
    }
    const group = groupMatch[1];
    if (!group) {
      index++;
      continue;
    }

    let currentKey: string | null = null;
    let definitionLines: string[] = [];
    const flush = () => {
      if (
        currentKey !== null &&
        definitionLines.join('\n').includes(marker)
      ) {
        messages.push({ group, key: currentKey });
      }
    };

    let nextIndex = index + 1;
    for (; nextIndex < lines.length; nextIndex++) {
      const line = lines[nextIndex];
      if (/^\};/.test(line)) {
        nextIndex++;
        break;
      }
      const keyMatch = /^ {2}(\w+):/.exec(line);
      if (keyMatch && keyMatch[1]) {
        flush();
        currentKey = keyMatch[1];
        definitionLines = [line];
      } else if (currentKey !== null) {
        definitionLines.push(line);
      }
    }
    flush();
    index = nextIndex;
  }

  return messages;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

describe('log severity routing', () => {
  // Read from the project source tree, like the other convention specs —
  // import.meta.url points into the build output directory at runtime, where
  // the .ts sources do not exist.
  const srcDir = path.resolve(process.cwd(), 'src');
  const messageSource = fs.readFileSync(
    path.join(srcDir, 'log-messages.ts'),
    'utf8',
  );
  const sourceFiles = fs
    .readdirSync(srcDir)
    .filter(
      (file) =>
        file.endsWith('.ts') &&
        !file.endsWith('.spec.ts'),
    );

  function expectSeverityToUse(
    marker: '%warn%' | '%error%',
    expectedMethod: 'warn' | 'error',
  ): void {
    const messages = collectSeverityMessages(
      messageSource,
      marker,
    );
    const violations: string[] = [];

    for (const file of sourceFiles) {
      const source = fs.readFileSync(
        path.join(srcDir, file),
        'utf8',
      );

      for (const { group, key } of messages) {
        const callPattern = new RegExp(
          `logger\\.(println|print|printlnRaw|printRaw|warn|error)\\s*\\(\\s*${escapeRegExp(group)}(?:\\s*\\.\\s*)?${escapeRegExp(key)}\\s*\\(`,
          's',
        );
        const match = source.match(callPattern);
        if (match && match[1] !== expectedMethod) {
          violations.push(
            `${file}: ${group}.${key} uses logger.${match[1]} instead of logger.${expectedMethod}`,
          );
        }
      }
    }

    expect(violations).withContext(
      violations.join('\n'),
    ).toEqual([]);
  }

  it('routes %warn% messages through logger.warn', () => {
    expectSeverityToUse('%warn%', 'warn');
  });

  it('routes %error% messages through logger.error', () => {
    expectSeverityToUse('%error%', 'error');
  });
});
