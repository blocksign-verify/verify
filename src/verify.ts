/**
 * High-level verification orchestrator.
 *
 *   verifyPdf(bytes)
 *     ├── readBlockSignMetadata(bytes)   → DocumentMetadata (tx signature)
 *     ├── fetchMemoPayload(connection, tx) → "v0:<base64>"
 *     ├── parseV0Memo(memo)              → payload
 *     ├── ObfuscatedStampSerializer.deserialize(payload) → DocumentStamp
 *     ├── PDFHash.generate(bytes)        → DocumentContentHash
 *     └── PDFHash.equalsContent(observed, stamp.contentHash) → boolean
 *
 * Every failure surface returns a typed `VerificationError` instead of
 * throwing a bare `Error`, so callers can branch on `result.error.code` to
 * distinguish "wrong file" from "RPC down" from "tamper detected."
 */

import type { Connection } from '@solana/web3.js';

import { type ConnectionOptions, createConnection } from './chain/connection.js';
import { type FetchMemoOptions, fetchMemoPayload } from './chain/memo.js';
import { isVerificationError, type VerificationError } from './errors.js';
import { PDFHash } from './pdf/hash.js';
import { type PdfInput, readBlockSignMetadata } from './pdf/metadata.js';
import { parseV0Memo } from './protocols/v0.js';
import {
  ObfuscatedStampSerializer,
  type ObfuscatedStampSerializerOptions,
} from './stamp/serializer.js';
import type { DocumentContentHash, DocumentStamp } from './stamp/types.js';

export type VerificationVerdict = 'verified' | 'tampered' | 'unverifiable';

export interface VerifiedResult {
  verdict: 'verified';
  txSignature: string;
  stamp: DocumentStamp;
  observedHash: DocumentContentHash;
}

export interface TamperedResult {
  verdict: 'tampered';
  txSignature: string;
  stamp: DocumentStamp;
  observedHash: DocumentContentHash;
}

export interface UnverifiableResult {
  verdict: 'unverifiable';
  error: VerificationError;
}

export type VerificationSuccess = VerifiedResult | TamperedResult;
export type VerificationFailure = UnverifiableResult;
export type VerificationResult = VerifiedResult | TamperedResult | UnverifiableResult;

export interface VerifyOptions
  extends ConnectionOptions,
    FetchMemoOptions,
    ObfuscatedStampSerializerOptions {
  /** Reuse an existing Connection rather than constructing one per call. */
  connection?: Connection;
}

async function toBytes(input: PdfInput): Promise<Uint8Array> {
  if (input instanceof Blob) return new Uint8Array(await input.arrayBuffer());
  return input;
}

/**
 * Verify a signed PDF end to end. Recovers the on-chain transaction signature
 * from the PDF's embedded metadata, fetches the memo, deserializes the stamp,
 * and compares the freshly computed content hash to the on-chain value.
 */
export async function verifyPdf(
  input: PdfInput,
  options: VerifyOptions = {},
): Promise<VerificationResult> {
  try {
    const bytes = await toBytes(input);
    const metadata = await readBlockSignMetadata(bytes);
    return await verifyByTransaction(bytes, metadata.transaction, options);
  } catch (err) {
    if (isVerificationError(err)) return { verdict: 'unverifiable', error: err };
    throw err;
  }
}

/**
 * Verify a PDF against an explicit transaction signature. Useful when the
 * caller already has the signature out of band (e.g. shared in an email
 * footer) and wants to verify without trusting the PDF's metadata block.
 */
export async function verifyByTransaction(
  input: PdfInput,
  txSignature: string,
  options: VerifyOptions = {},
): Promise<VerificationResult> {
  try {
    const bytes = await toBytes(input);
    const connection = options.connection ?? createConnection(options);
    const memo = await fetchMemoPayload(connection, txSignature, options);
    const { payload } = parseV0Memo(memo);
    const serializer = new ObfuscatedStampSerializer(options);
    const stamp = serializer.deserialize(payload);

    const observedHash = await PDFHash.generate(bytes);
    const matches = PDFHash.equalsContent(observedHash, stamp.contentHash);

    return {
      verdict: matches ? 'verified' : 'tampered',
      txSignature,
      stamp,
      observedHash,
    };
  } catch (err) {
    if (isVerificationError(err)) return { verdict: 'unverifiable', error: err };
    throw err;
  }
}

/**
 * Object-oriented entry point that pins a single RPC connection and protocol
 * key for repeated verification calls. Prefer this over the free functions
 * when verifying documents in a loop or under a single configured RPC.
 */
export class BlockSignVerifier {
  private readonly connection: Connection;
  private readonly options: VerifyOptions;

  constructor(options: VerifyOptions = {}) {
    this.connection = options.connection ?? createConnection(options);
    this.options = { ...options, connection: this.connection };
  }

  verify(input: PdfInput): Promise<VerificationResult> {
    return verifyPdf(input, this.options);
  }

  verifyByTransaction(input: PdfInput, txSignature: string): Promise<VerificationResult> {
    return verifyByTransaction(input, txSignature, this.options);
  }
}
