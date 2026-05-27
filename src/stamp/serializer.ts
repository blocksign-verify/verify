/**
 * v0 stamp codec — substitution → MessagePack → XOR → base64, reversed for
 * decode. Independent of any storage, RPC, or PDF concern so it can be tested
 * in isolation and reused by other implementations of the protocol.
 *
 * Encoded payloads are deterministic for a given stamp + key, which means
 * tests can pin the expected base64 byte-for-byte.
 */

import { Buffer } from 'node:buffer';

import { pack, unpack } from 'msgpackr';

import { BLOCKSIGN_V0_PROTOCOL_KEY } from '../protocols/v0.js';
import { validateStamp } from './schema.js';
import { type DocumentStamp, SignatureState, type SignerRole, type SigningMode } from './types.js';

const BOOLEAN_KEYS = new Set(['isOwner', 'revoked', 'expired', 'requireOrder', 'requireAll']);
const ENUM_KEYS = new Set(['state', 'mode', 'currentSignerMode', 'role']);

const STATE_TO_CODE = {
  [SignatureState.DRAFT]: 0,
  [SignatureState.AWAITING_SIGNATURES]: 1,
  [SignatureState.PARTIALLY_SIGNED]: 2,
  [SignatureState.COMPLETED]: 3,
  [SignatureState.REJECTED]: 4,
  [SignatureState.EXPIRED]: 5,
} as const;
const CODE_TO_STATE: Record<number, string> = Object.fromEntries(
  Object.entries(STATE_TO_CODE).map(([k, v]) => [v, k]),
);

const MODE_TO_CODE: Record<SigningMode, number> = { transparent: 0, anonymous: 1 };
const CODE_TO_MODE: Record<number, SigningMode> = { 0: 'transparent', 1: 'anonymous' };

const ROLE_TO_CODE: Record<SignerRole, number> = {
  reviewer: 0,
  witness: 1,
  notary: 2,
  participant: 3,
};
const CODE_TO_ROLE: Record<number, SignerRole> = {
  0: 'reviewer',
  1: 'witness',
  2: 'notary',
  3: 'participant',
};

/**
 * Canonical long-name → short-name mapping. Kept tiny on purpose: each saved
 * byte is one byte less you pay in priority fees forever. New keys must land
 * here AND in `REVERSE_KEY_MAP` (computed) to round-trip.
 */
const KEY_MAP: Record<string, string> = {
  version: 'v',
  contentHash: 'ch',
  status: 'st',
  metadata: 'md',
  fileHash: 'fh',
  metadataHash: 'mh',
  id: 'i',
  userId: 'ui',
  name: 'n',
  email: 'e',
  role: 'r',
  mode: 'm',
  isOwner: 'io',
  color: 'c',
  state: 's',
  lastSignedAt: 'lsa',
  revoked: 'rv',
  expired: 'ex',
  expiresAt: 'eat',
  transaction: 'tx',
  createdAt: 'ca',
  creator: 'cr',
  documentId: 'di',
  password: 'pw',
};

const REVERSE_KEY_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(KEY_MAP).map(([long, short]) => [short, long]),
);

type AnyRecord = Record<string, unknown>;

function isPlainObject(value: unknown): value is AnyRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function substituteEnum(originalKey: string, value: unknown, encode: boolean): unknown {
  if (encode && typeof value === 'string') {
    if (originalKey === 'state' && value in STATE_TO_CODE) {
      return STATE_TO_CODE[value as keyof typeof STATE_TO_CODE];
    }
    if ((originalKey === 'mode' || originalKey === 'currentSignerMode') && value in MODE_TO_CODE) {
      return MODE_TO_CODE[value as SigningMode];
    }
    if (originalKey === 'role' && value in ROLE_TO_CODE) {
      return ROLE_TO_CODE[value as SignerRole];
    }
  } else if (!encode && typeof value === 'number') {
    if (originalKey === 'state' && CODE_TO_STATE[value] !== undefined) {
      return CODE_TO_STATE[value];
    }
    if (
      (originalKey === 'mode' || originalKey === 'currentSignerMode') &&
      CODE_TO_MODE[value] !== undefined
    ) {
      return CODE_TO_MODE[value];
    }
    if (originalKey === 'role' && CODE_TO_ROLE[value] !== undefined) {
      return CODE_TO_ROLE[value];
    }
  }
  return value;
}

function substituteValue(originalKey: string | null, value: unknown, encode: boolean): unknown {
  let processed = value;

  if (originalKey) {
    if (ENUM_KEYS.has(originalKey)) {
      processed = substituteEnum(originalKey, processed, encode);
    } else if (BOOLEAN_KEYS.has(originalKey)) {
      if (encode && typeof processed === 'boolean') {
        processed = processed ? 1 : 0;
      } else if (!encode && (processed === 0 || processed === 1)) {
        processed = processed === 1;
      }
    }
  }

  if (Array.isArray(processed)) {
    return processed.map((item) => substituteValue(null, item, encode));
  }

  if (isPlainObject(processed)) {
    const out: AnyRecord = {};
    const map = encode ? KEY_MAP : REVERSE_KEY_MAP;
    for (const key of Object.keys(processed)) {
      const newKey = map[key] ?? key;
      const childOriginalKey = encode ? key : (REVERSE_KEY_MAP[key] ?? key);
      out[newKey] = substituteValue(childOriginalKey, processed[key], encode);
    }
    return out;
  }

  return processed;
}

/**
 * Repeating-key XOR over a byte sequence. Documented in the v0 protocol —
 * obfuscation, not encryption. See `protocols/v0.ts` for the threat model.
 */
function xorWithKey(data: Uint8Array, key: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) {
    // Length-guarded — the loop bound is data.length and key.length is asserted >0.
    out[i] = (data[i] as number) ^ (key[i % key.length] as number);
  }
  return out;
}

/**
 * Pure key/enum substitution with no obfuscation or MessagePack. Exposed so
 * tooling can inspect the short-key intermediate form without the XOR layer.
 */
export class DocumentStampSerializer {
  serialize(stamp: DocumentStamp): unknown {
    return substituteValue(null, stamp, true);
  }

  deserialize(input: unknown): DocumentStamp {
    return validateStamp(substituteValue(null, input, false));
  }
}

export interface ObfuscatedStampSerializerOptions {
  /**
   * Override the protocol XOR key. Defaults to {@link BLOCKSIGN_V0_PROTOCOL_KEY}
   * — only override for private forks running their own v0-incompatible network.
   */
  protocolKey?: string;
}

/** Full v0 codec: substitute → MessagePack → XOR → base64 (and reverse). */
export class ObfuscatedStampSerializer {
  private readonly keyBytes: Uint8Array;
  private readonly inner = new DocumentStampSerializer();

  constructor(options: ObfuscatedStampSerializerOptions = {}) {
    const key = options.protocolKey ?? BLOCKSIGN_V0_PROTOCOL_KEY;
    if (!key || key.length === 0) {
      throw new Error('ObfuscatedStampSerializer: protocolKey must be a non-empty string');
    }
    this.keyBytes = new TextEncoder().encode(key);
  }

  serialize(stamp: DocumentStamp): string {
    const shortKeyForm = this.inner.serialize(stamp);
    const packed = pack(shortKeyForm);
    const obfuscated = xorWithKey(packed, this.keyBytes);
    return Buffer.from(obfuscated).toString('base64');
  }

  deserialize(base64Payload: string): DocumentStamp {
    const obfuscated = Buffer.from(base64Payload, 'base64');
    const packed = xorWithKey(obfuscated, this.keyBytes);
    const shortKeyForm = unpack(packed);
    return this.inner.deserialize(shortKeyForm);
  }
}
