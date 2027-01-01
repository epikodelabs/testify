import { decodeWebSocketMessage, encodeWebSocketMessage } from './ws-codec';

describe('WebSocket codec', () => {
  it('round-trips structured messages through Jeronimo binary frames', () => {
    const message = {
      type: 'specDone',
      total: 42n,
      optional: undefined,
      when: new Date('2026-12-29T00:00:00.000Z'),
      tags: new Set(['a', 'b']),
    };

    const encoded = encodeWebSocketMessage(message);
    expect(encoded).toBeInstanceOf(Uint8Array);
    expect(decodeWebSocketMessage(encoded)).toEqual(message);
    expect(decodeWebSocketMessage(encoded)).toBeInstanceOf(Object);
  });

  it('accepts ArrayBuffer and Buffer-backed payloads', () => {
    const encoded = encodeWebSocketMessage({ type: 'jasmineStarted' });
    const arrayBuffer = encoded.buffer.slice(
      encoded.byteOffset,
      encoded.byteOffset + encoded.byteLength,
    ) as ArrayBuffer;
    expect(decodeWebSocketMessage(arrayBuffer)).toEqual({ type: 'jasmineStarted' });
    expect(decodeWebSocketMessage(Buffer.from(encoded))).toEqual({ type: 'jasmineStarted' });
  });

  it('truncates strings to the Jeronimo uint16 string limit', () => {
    const large = 'x'.repeat(200_000);
    const message = { type: 'hmr:update', data: { content: large } };
    const decoded = decodeWebSocketMessage(encodeWebSocketMessage(message));
    expect(decoded.data.content.length).toBe(0xffff);
    expect(decoded.data.content).toBe('x'.repeat(0xffff));
  });

  it('does not split a multibyte character when truncating', () => {
    const large = '€'.repeat(30_000);
    const decoded = decodeWebSocketMessage(
      encodeWebSocketMessage({ type: 'hmr:update', data: { content: large } }),
    );
    expect(decoded.data.content).toBe('€'.repeat(Math.floor(0xffff / 3)));
    expect(Buffer.byteLength(decoded.data.content, 'utf8')).toBeLessThanOrEqual(0xffff);
  });

  it('sanitizes functions and cycles before encoding', () => {
    const value: any = { type: 'specDone', callback: () => {}, nested: { ok: true } };
    value.self = value;

    const decoded = decodeWebSocketMessage(encodeWebSocketMessage(value));
    expect(decoded).toEqual({
      type: 'specDone',
      nested: { ok: true },
      self: '[Circular]',
    });
  });

  it('rejects JSON text frames: the protocol is Jeronimo binary only', () => {
    // Text frames must fail with a clear diagnostic rather than being fed to
    // the binary decoder (which would report a confusing field-type error).
    expect(() => decodeWebSocketMessage('{"type":"hmr:ready"}')).toThrowError(
      /Jeronimo binary protocol/,
    );
    const frame = Buffer.from(JSON.stringify({ type: 'jasmineDone' }));
    expect(() => decodeWebSocketMessage(frame, false)).toThrowError(
      /Jeronimo binary protocol/,
    );
  });
});
