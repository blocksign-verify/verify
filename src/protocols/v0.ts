/**
 * BlockSign v0 protocol constants.
 *
 * The v0 wire format is:
 *
 *     memo := "v0:" || base64( xor( msgpack( shortKey( stamp ) ), KEY ) )
 *
 * Where:
 *   - `shortKey` maps long field names to two-letter shortcuts (see KEY_MAP)
 *     and substitutes enum strings for integer codes, both to fit the
 *     1000-byte Solana memo cap.
 *   - `msgpack` is RFC-compliant MessagePack via the `msgpackr` library.
 *   - `xor` is a repeating-key XOR with `BLOCKSIGN_V0_PROTOCOL_KEY`.
 *
 * **The XOR step is obfuscation, not encryption.** Its purpose is to keep
 * casual on-chain scrapers from indexing BlockSign memos as plaintext. The
 * v0 protocol key is published below as part of the spec — any compliant
 * verifier needs it to round-trip the payload. Security of the stamp itself
 * rests on (a) the SHA-256 content hash and (b) the Solana memo's immutable
 * on-chain timestamp, not on the secrecy of this key.
 *
 * If you are forking BlockSign for a private deployment and want the
 * obfuscation to provide actual confidentiality against passive observers,
 * regenerate the key, keep it server-side, and bump the protocol version.
 */

import { VerificationError } from '../errors.js';

/** Memo prefix marking the wire format version. */
export const V0_MEMO_PREFIX = 'v0';

/** Compute unit budget for memo transactions sent under v0. */
export const V0_COMPUTE_UNIT_LIMIT = 500_000;

/** Solana memo program payload cap (hard ceiling from the SPL memo program). */
export const MEMO_MAX_BYTES = 1000;

/** Soft warning threshold; payloads above this are at risk if the schema grows. */
export const MEMO_WARN_BYTES = 900;

/**
 * The BlockSign v0 protocol XOR key. Published as part of the v0 spec.
 *
 * Replace this constant only if you are running a private fork — in which case
 * you should also bump the {@link V0_MEMO_PREFIX} so your memos cannot be
 * confused with the public BlockSign network.
 */
export const BLOCKSIGN_V0_PROTOCOL_KEY =
  'blocksign-v0-public-protocol-obfuscation-key-do-not-treat-as-secret';

/**
 * Parse `"v0:<payload>"` into its components. Throws a typed error if the
 * version prefix is missing or unsupported.
 */
export function parseV0Memo(memo: string): { version: typeof V0_MEMO_PREFIX; payload: string } {
  const separator = memo.indexOf(':');
  if (separator <= 0 || separator === memo.length - 1) {
    throw new VerificationError('memo_malformed', `Memo is not in "v<n>:<payload>" form: ${memo}`);
  }
  const version = memo.slice(0, separator);
  const payload = memo.slice(separator + 1);
  if (version !== V0_MEMO_PREFIX) {
    throw new VerificationError(
      'unsupported_protocol_version',
      `Memo declares protocol "${version}", but this verifier only understands "${V0_MEMO_PREFIX}".`,
    );
  }
  return { version, payload };
}

/** Build the on-the-wire memo string from a v0 payload. */
export function formatV0Memo(payload: string): string {
  return `${V0_MEMO_PREFIX}:${payload}`;
}
