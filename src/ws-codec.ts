import { decode, encode } from '@epikodelabs/jeronimo';

const LARGE_STRING_BYTES = 60_000;
const STRING_CHUNK_BYTES = 500_000;
const BINARY_STRING_MARKER = '__testify_jeronimo_binary_string__';

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();

function prepareForJeronimo(value: unknown, ancestors: Set<object>): unknown {
  if (typeof value === 'string') {
    const bytes = utf8Encoder.encode(value);
    if (bytes.byteLength <= LARGE_STRING_BYTES) return value;
    const chunks: Uint8Array[] = [];
    for (let offset = 0; offset < bytes.byteLength; offset += STRING_CHUNK_BYTES) {
      chunks.push(bytes.slice(offset, offset + STRING_CHUNK_BYTES));
    }
    return { [BINARY_STRING_MARKER]: chunks };
  }
  if (typeof value === 'function') return undefined;
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date || ArrayBuffer.isView(value)) return value;
  if (ancestors.has(value)) return '[Circular]';

  ancestors.add(value);
  let result: unknown;
  if (Array.isArray(value)) {
    result = value.map((item) => prepareForJeronimo(item, ancestors));
  } else if (value instanceof Map) {
    result = new Map(
      [...value].map(([key, item]) => [
        prepareForJeronimo(key, ancestors),
        prepareForJeronimo(item, ancestors),
      ]),
    );
  } else if (value instanceof Set) {
    result = new Set(
      [...value].map((item) => prepareForJeronimo(item, ancestors)),
    );
  } else {
    const record: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (typeof item === 'function') continue;
      record[key] = prepareForJeronimo(item, ancestors);
    }
    result = record;
  }
  ancestors.delete(value);
  return result;
}

function restoreFromJeronimo(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(restoreFromJeronimo);
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date || ArrayBuffer.isView(value)) return value;
  if (value instanceof Map) {
    return new Map(
      [...value].map(([key, item]) => [
        restoreFromJeronimo(key),
        restoreFromJeronimo(item),
      ]),
    );
  }
  if (value instanceof Set) {
    return new Set([...value].map(restoreFromJeronimo));
  }

  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length === 1 && keys[0] === BINARY_STRING_MARKER) {
    const chunks = record[BINARY_STRING_MARKER];
    if (Array.isArray(chunks)) {
      const byteChunks = chunks.map((chunk) =>
        chunk instanceof Uint8Array
          ? chunk
          : new Uint8Array(chunk as ArrayBufferLike),
      );
      const total = byteChunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
      const combined = new Uint8Array(total);
      let offset = 0;
      for (const chunk of byteChunks) {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return utf8Decoder.decode(combined);
    }
  }

  const restored: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(record)) {
    restored[key] = restoreFromJeronimo(item);
  }
  return restored;
}

export function encodeWebSocketMessage(message: unknown): Uint8Array {
  return encode(prepareForJeronimo(message, new Set()) as Record<string, unknown>);
}

export function decodeWebSocketMessage(data: unknown, isBinary = true): any {
  if (typeof data === 'string' || !isBinary) {
    // The WebSocket protocol is Jeronimo binary only; JSON text frames are not
    // part of it and are rejected with a clear diagnostic instead of being
    // fed to the binary decoder (or silently JSON-parsed).
    throw new TypeError('Text frames are not supported; Testify WebSocket messages use the Jeronimo binary protocol');
  }
  let bytes: Uint8Array;
  if (data instanceof ArrayBuffer) {
    bytes = new Uint8Array(data);
  } else if (ArrayBuffer.isView(data)) {
    bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  } else if (Array.isArray(data) && data.every((chunk) => ArrayBuffer.isView(chunk))) {
    const chunks = data.map(
      (chunk: ArrayBufferView) =>
        new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength),
    );
    const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
    bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
  } else {
    throw new TypeError('Unsupported WebSocket message payload');
  }
  return restoreFromJeronimo(decode(bytes));
}
