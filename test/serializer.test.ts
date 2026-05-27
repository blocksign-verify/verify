import { describe, expect, it } from 'vitest';

import { DocumentStampSerializer, ObfuscatedStampSerializer } from '../src/stamp/serializer.js';
import { type DocumentStamp, SignatureState } from '../src/stamp/types.js';

function fixtureStamp(): DocumentStamp {
  return {
    version: 0,
    contentHash: {
      contentHash: 'PqZJsbABc99zhI03y5w1zGmswKJC4xn36VHfTk22JBQ=',
      fileHash: '5J5xQk0PhWvK0sJYvLD8FmTvVxh9I1yJI9j5h7rJSwI=',
      metadataHash: 'L8VbT9OqCmO0/V9q7CkO/uZWh4dQ7BRoX6/2cKfRsLk=',
    },
    status: {
      state: SignatureState.COMPLETED,
      revoked: false,
      expired: false,
      lastSignedAt: 1_716_300_000_000,
    },
    metadata: {
      transaction: '5J7zXq9G3a1bN4mLrPzVxYwR9k7Mc2VfHd5JuBwGpEtT3sLfA1jW8oN3eQpHy4xR2zS9bV6t',
      documentId: '0e6e3c1a-2f9b-4f4a-9a4d-c0a8b5e90f24',
      version: 1,
      createdAt: 1_716_300_000_000,
      creator: 'auth-user-42',
    },
  };
}

describe('DocumentStampSerializer (substitution only)', () => {
  it('round-trips a stamp through key + enum substitution', () => {
    const serializer = new DocumentStampSerializer();
    const stamp = fixtureStamp();
    const encoded = serializer.serialize(stamp);
    const decoded = serializer.deserialize(encoded);
    expect(decoded).toEqual(stamp);
  });

  it('substitutes long property names with the short form', () => {
    const serializer = new DocumentStampSerializer();
    const encoded = serializer.serialize(fixtureStamp()) as Record<string, unknown>;
    expect(encoded).toHaveProperty('v');
    expect(encoded).toHaveProperty('ch');
    expect(encoded).toHaveProperty('st');
    expect(encoded).toHaveProperty('md');
    expect(encoded).not.toHaveProperty('contentHash');
  });

  it('encodes status.state to an integer code', () => {
    const serializer = new DocumentStampSerializer();
    const encoded = serializer.serialize(fixtureStamp()) as {
      st: { s: unknown; rv: unknown; ex: unknown };
    };
    expect(encoded.st.s).toBe(3); // COMPLETED → 3
    expect(encoded.st.rv).toBe(0); // false → 0
    expect(encoded.st.ex).toBe(0);
  });
});

describe('ObfuscatedStampSerializer (full v0 pipeline)', () => {
  it('round-trips a stamp through substitution + msgpack + XOR + base64', () => {
    const serializer = new ObfuscatedStampSerializer();
    const stamp = fixtureStamp();
    const payload = serializer.serialize(stamp);
    expect(typeof payload).toBe('string');
    expect(payload.length).toBeGreaterThan(0);
    const decoded = serializer.deserialize(payload);
    expect(decoded).toEqual(stamp);
  });

  it('produces different ciphertext under different protocol keys', () => {
    const stamp = fixtureStamp();
    const defaultKey = new ObfuscatedStampSerializer().serialize(stamp);
    const otherKey = new ObfuscatedStampSerializer({ protocolKey: 'alternate-key' }).serialize(
      stamp,
    );
    expect(defaultKey).not.toBe(otherKey);
  });

  it('fails schema validation when a required field is absent', () => {
    const serializer = new ObfuscatedStampSerializer();
    const stamp = fixtureStamp();
    const payload = serializer.serialize({
      ...stamp,
      metadata: { ...stamp.metadata, transaction: '' },
    });
    expect(() => serializer.deserialize(payload)).toThrowError(
      /Decoded stamp does not match the v0 schema/,
    );
  });

  it('refuses an empty protocol key', () => {
    expect(() => new ObfuscatedStampSerializer({ protocolKey: '' })).toThrowError(
      /protocolKey must be a non-empty string/,
    );
  });
});
