import { readFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';

/** Fast non-cryptographic content hash (CRC32, 8 lowercase hex digits). */
export function hashBuffer(content: Buffer | string): string {
  const data = typeof content === 'string' ? Buffer.from(content) : content;
  return crc32(data).toString(16).padStart(8, '0');
}

export function hashFile(filePath: string): string {
  return hashBuffer(readFileSync(filePath));
}
