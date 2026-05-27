import { describe, expect, it } from 'vitest';

import { formatV0Memo, parseV0Memo, V0_MEMO_PREFIX } from '../src/protocols/v0.js';

describe('parseV0Memo', () => {
  it('parses a well-formed v0 memo', () => {
    const result = parseV0Memo('v0:abc123');
    expect(result.version).toBe(V0_MEMO_PREFIX);
    expect(result.payload).toBe('abc123');
  });

  it('rejects an unsupported version prefix', () => {
    expect(() => parseV0Memo('v1:payload')).toThrowError(/only understands "v0"/);
  });

  it('rejects a missing separator', () => {
    expect(() => parseV0Memo('no-separator-here')).toThrowError(/is not in "v<n>:<payload>" form/);
  });

  it('rejects an empty payload', () => {
    expect(() => parseV0Memo('v0:')).toThrowError(/is not in "v<n>:<payload>" form/);
  });
});

describe('formatV0Memo', () => {
  it('prepends the v0 prefix', () => {
    expect(formatV0Memo('payload')).toBe('v0:payload');
  });

  it('round-trips with parseV0Memo', () => {
    const memo = formatV0Memo('xyz');
    expect(parseV0Memo(memo).payload).toBe('xyz');
  });
});
