/**
 * Read a memo payload off a Solana transaction.
 *
 * BlockSign v0 producers send a single SPL-memo instruction per stamp; this
 * function fetches the transaction, finds the memo instruction in the parsed
 * representation, and returns its UTF-8 payload. The caller is responsible
 * for parsing the `"v<n>:..."` envelope (see `protocols/v0.ts`).
 */

import type { Connection, ParsedInstruction, ParsedTransactionWithMeta } from '@solana/web3.js';

import { VerificationError } from '../errors.js';

const SOLANA_TX_SIGNATURE_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{64,88}$/;
const SPL_MEMO_PROGRAM_NAME = 'spl-memo';

export interface FetchMemoOptions {
  /** Per-call RPC timeout in milliseconds. Default: 10 seconds. */
  timeoutMs?: number;
}

function isParsedInstruction(
  instruction: unknown,
): instruction is ParsedInstruction & { parsed: unknown } {
  return (
    typeof instruction === 'object' &&
    instruction !== null &&
    'program' in instruction &&
    'parsed' in instruction
  );
}

function isValidSignature(signature: string): boolean {
  return SOLANA_TX_SIGNATURE_PATTERN.test(signature);
}

async function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  return await new Promise<T>((resolve, reject) => {
    const handle = setTimeout(() => {
      reject(new VerificationError('rpc_unavailable', `${what} timed out after ${ms}ms`));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(handle);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(handle);
        reject(err);
      },
    );
  });
}

/**
 * Fetch the memo payload for a signed transaction. Returns the raw UTF-8
 * string written to the memo program — typically `"v0:<base64>"`.
 *
 * Throws with code `invalid_signature_format` when the signature is not
 * base58/length-correct, `memo_not_found` when the transaction has no memo
 * instruction, and `rpc_unavailable` when the RPC roundtrip fails or times
 * out.
 */
export async function fetchMemoPayload(
  connection: Connection,
  signature: string,
  options: FetchMemoOptions = {},
): Promise<string> {
  if (!isValidSignature(signature)) {
    throw new VerificationError(
      'invalid_signature_format',
      `"${signature}" is not a valid Solana transaction signature (expected base58, 64–88 chars).`,
    );
  }

  const timeoutMs = options.timeoutMs ?? 10_000;
  let parsedTx: ParsedTransactionWithMeta | null;
  try {
    parsedTx = await withTimeout(
      connection.getParsedTransaction(signature, {
        commitment: 'confirmed',
        maxSupportedTransactionVersion: 0,
      }),
      timeoutMs,
      `getParsedTransaction(${signature.slice(0, 8)}…)`,
    );
  } catch (err) {
    if (err instanceof VerificationError) throw err;
    throw new VerificationError(
      'rpc_unavailable',
      `RPC failed while fetching transaction ${signature}: ${(err as Error).message}`,
      err,
    );
  }

  const instructions = parsedTx?.transaction.message.instructions;
  if (!instructions || instructions.length === 0) {
    throw new VerificationError(
      'memo_not_found',
      `Transaction ${signature} returned no instructions — wrong signature, wrong cluster, or not yet confirmed.`,
    );
  }

  for (const instruction of instructions) {
    if (!isParsedInstruction(instruction)) continue;
    if (instruction.program !== SPL_MEMO_PROGRAM_NAME) continue;
    if (typeof instruction.parsed !== 'string') continue;
    return instruction.parsed;
  }

  throw new VerificationError(
    'memo_not_found',
    `Transaction ${signature} contains no SPL-memo instruction.`,
  );
}
