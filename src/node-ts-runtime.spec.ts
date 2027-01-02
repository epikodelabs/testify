import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  resolveTypeScriptAlias,
  transformTypeScriptSource,
} from './node-ts-runtime';

describe('Node TypeScript runtime', () => {
  it('transforms TypeScript with Oxc and embeds a source map', () => {
    const filePath = path.join(os.tmpdir(), 'testify-node-ts-sample.ts');
    const { code, format } = transformTypeScriptSource(
      filePath,
      [
        'enum Mode { Fast = 1 }',
        'function mark(target: any) { target.marked = true; }',
        '@mark',
        'export class Fixture { constructor(private readonly value: number) {} }',
        'export const mode: Mode = Mode.Fast;',
      ].join('\n'),
    );

    expect(format).toBe('module');
    expect(code).not.toContain('private readonly');
    expect(code).toContain('Fixture');
    expect(code).toContain('sourceMappingURL=data:application/json;base64,');
  });

  it('resolves tsconfig path aliases and relative entry fallbacks', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-node-ts-alias-'));
    try {
      fs.mkdirSync(path.join(root, 'src', 'nested'), { recursive: true });
      fs.writeFileSync(
        path.join(root, 'tsconfig.json'),
        JSON.stringify({
          compilerOptions: {
            baseUrl: '.',
            paths: { '@app/*': ['src/*'] },
          },
        }),
      );
      const valueFile = path.join(root, 'src', 'value.ts');
      const nestedIndex = path.join(root, 'src', 'nested', 'index.ts');
      const specialFile = path.join(root, 'src', '$&.ts');
      const importer = path.join(root, 'src', 'spec.ts');
      fs.writeFileSync(valueFile, 'export const value = 1;\n');
      fs.writeFileSync(nestedIndex, 'export const nested = 1;\n');
      fs.writeFileSync(specialFile, 'export const special = 1;\n');
      fs.writeFileSync(importer, '');

      expect(
        resolveTypeScriptAlias(
          '@app/value',
          importer,
          path.join(root, 'tsconfig.json'),
        ),
      ).toBe(valueFile);
      expect(
        resolveTypeScriptAlias(
          '@app/$&',
          importer,
          path.join(root, 'tsconfig.json'),
        ),
      ).toBe(specialFile);
      expect(resolveTypeScriptAlias('@app/nested', importer, null)).toBe(
        nestedIndex,
      );
      expect(resolveTypeScriptAlias('some-package', importer, null)).toBeNull();
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
