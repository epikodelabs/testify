import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hashBuffer, hashFile } from './file-hash';

describe('File hash', () => {
  it('computes a stable CRC32 hex hash for content', () => {
    expect(hashBuffer('hello')).toBe('3610a686');
    expect(hashBuffer('')).toBe('00000000');
  });

  it('hashes file contents from disk', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-file-hash-'));
    const file = path.join(directory, 'sample.ts');

    try {
      fs.writeFileSync(file, 'export const value = 1;\n');
      expect(hashFile(file)).toBe(hashBuffer('export const value = 1;\n'));
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
});
