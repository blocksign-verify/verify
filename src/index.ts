/**
 * Public API surface for `blocksign-verify`.
 *
 * Three entry points cover every use case:
 *
 *   - `verifyPdf(bytes)` — one-shot verification using the PDF's own
 *     embedded transaction signature.
 *   - `verifyByTransaction(bytes, tx)` — verification using a signature
 *     provided out of band.
 *   - `new BlockSignVerifier(options)` — long-lived instance that pins a
 *     single RPC connection across many verification calls.
 *
 * Lower-level building blocks (the serializer, the hash bundler, the memo
 * fetcher) are exported for callers who want to compose the protocol
 * themselves — e.g. to write a producer rather than a verifier.
 */

export {
  type ConnectionOptions,
  createConnection,
  type SolanaCluster,
} from './chain/connection.js';
export { type FetchMemoOptions, fetchMemoPayload } from './chain/memo.js';
export {
  isVerificationError,
  VerificationError,
  type VerificationErrorCode,
} from './errors.js';
export { PDFHash } from './pdf/hash.js';
export {
  type PdfInput,
  readBlockSignMetadata,
  readPdfMetadataDictionary,
} from './pdf/metadata.js';
export {
  BLOCKSIGN_V0_PROTOCOL_KEY,
  formatV0Memo,
  MEMO_MAX_BYTES,
  MEMO_WARN_BYTES,
  parseV0Memo,
  V0_MEMO_PREFIX,
} from './protocols/v0.js';
export { DocumentStampSchema, validateStamp } from './stamp/schema.js';
export {
  DocumentStampSerializer,
  ObfuscatedStampSerializer,
  type ObfuscatedStampSerializerOptions,
} from './stamp/serializer.js';
export {
  type DocumentContentHash,
  type DocumentMetadata,
  type DocumentSignature,
  type DocumentSigner,
  type DocumentStamp,
  type DocumentStatus,
  SignatureState,
  type SignatureStatus,
  type SignerRole,
  type SigningMode,
  STAMP_VERSION,
} from './stamp/types.js';
export {
  BlockSignVerifier,
  type TamperedResult,
  type UnverifiableResult,
  type VerificationFailure,
  type VerificationResult,
  type VerificationSuccess,
  type VerificationVerdict,
  type VerifiedResult,
  type VerifyOptions,
  verifyByTransaction,
  verifyPdf,
} from './verify.js';
