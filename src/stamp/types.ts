/**
 * Wire-level types for the BlockSign document stamp.
 *
 * These mirror the schema embedded in every Solana memo. Only `version`,
 * `contentHash`, `status`, and `metadata` are populated in production v0
 * stamps; the other fields (`signers`, `signatures`, `hashHistory`, `rules`)
 * are type-level reservations for future protocol versions and MUST NOT be
 * written by v0 producers.
 */

/** Current protocol revision encoded into the stamp body. */
export const STAMP_VERSION = 0;

export type SigningMode = 'transparent' | 'anonymous';
export type SignerRole = 'reviewer' | 'witness' | 'notary' | 'participant';

export const SignatureState = {
  DRAFT: 'draft',
  AWAITING_SIGNATURES: 'awaiting_signatures',
  PARTIALLY_SIGNED: 'partially_signed',
  COMPLETED: 'completed',
  REJECTED: 'rejected',
  EXPIRED: 'expired',
} as const;

export type SignatureStatus = (typeof SignatureState)[keyof typeof SignatureState];

/**
 * Triple-hash bundle generated for every PDF the protocol observes. All three
 * values are `sha256` digests encoded as standard base64 (NOT base64url).
 */
export interface DocumentContentHash {
  /** SHA-256 of the concatenated PDF page content streams. Verification-relevant. */
  contentHash: string;
  /** SHA-256 of the entire PDF byte sequence. File-integrity check. */
  fileHash: string;
  /** SHA-256 of `JSON.stringify(pdfMetadata)`. Detects metadata-only changes. */
  metadataHash: string;
}

export interface DocumentSigner {
  id: string;
  userId?: string;
  name: string;
  email: string;
  role: SignerRole;
  mode: SigningMode;
  isOwner: boolean;
  /** UI accent color, six-digit hex including the leading `#`. */
  color: string;
}

export interface DocumentSignature {
  signerIndex: number;
  proof: string;
  timestamp: number;
}

export interface DocumentStatus {
  state: SignatureStatus;
  revoked: boolean;
  expired: boolean;
  expiresAt?: number;
  lastSignedAt?: number;
}

/**
 * The metadata block written into the PDF catalog so that a verifier holding
 * only the signed PDF can recover the on-chain transaction signature without
 * external state.
 */
export interface DocumentMetadata {
  /** Solana transaction signature (base58, 64 bytes) for the memo carrying this stamp. */
  transaction: string;
  /** Document UUID in the originating BlockSign deployment. */
  documentId: string;
  /** Version number this stamp represents (monotonic per documentId). */
  version: number;
  /** Optional creator-set symmetric password for the encrypted PDF body. */
  password?: string;
  /** Stamp issuance timestamp, Unix milliseconds. */
  createdAt: number;
  /** Auth user identifier of the document creator. */
  creator: string;
}

/** Core document stamp written to the Solana memo program. */
export interface DocumentStamp {
  version: number;
  contentHash: DocumentContentHash;
  status: DocumentStatus;
  metadata: DocumentMetadata;
}
