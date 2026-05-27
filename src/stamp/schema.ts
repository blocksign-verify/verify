/**
 * Runtime validation for stamps deserialized off-chain.
 *
 * The wire format is byte-untrustworthy by definition — anyone can submit a
 * memo to the SPL memo program. Before we hand a `DocumentStamp` back to the
 * caller, we run it through Zod so that downstream code can rely on the type
 * contract without additional defensive checks.
 */

import { z } from 'zod';

import { VerificationError } from '../errors.js';
import { type DocumentStamp, SignatureState } from './types.js';

const Base64Hash = z
  .string()
  .min(1)
  .regex(/^[A-Za-z0-9+/]+=*$/, 'expected standard base64-encoded hash');

const SignatureStatusValues = Object.values(SignatureState) as [string, ...string[]];

const DocumentContentHashSchema = z.object({
  contentHash: Base64Hash,
  fileHash: Base64Hash,
  metadataHash: Base64Hash,
});

const DocumentStatusSchema = z.object({
  state: z.enum(SignatureStatusValues),
  revoked: z.boolean(),
  expired: z.boolean(),
  expiresAt: z.number().int().nonnegative().optional(),
  lastSignedAt: z.number().int().nonnegative().optional(),
});

const DocumentMetadataSchema = z.object({
  transaction: z.string().min(1),
  documentId: z.string().min(1),
  version: z.number().int().nonnegative(),
  password: z.string().optional(),
  createdAt: z.number().int().nonnegative(),
  creator: z.string(),
});

export const DocumentStampSchema = z.object({
  version: z.number().int().nonnegative(),
  contentHash: DocumentContentHashSchema,
  status: DocumentStatusSchema,
  metadata: DocumentMetadataSchema,
});

/**
 * Validate a freshly deserialized stamp. Throws `VerificationError` with code
 * `stamp_schema_invalid` so callers can branch deterministically.
 */
export function validateStamp(input: unknown): DocumentStamp {
  const result = DocumentStampSchema.safeParse(input);
  if (!result.success) {
    throw new VerificationError(
      'stamp_schema_invalid',
      `Decoded stamp does not match the v0 schema: ${result.error.issues
        .map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`)
        .join('; ')}`,
      result.error,
    );
  }
  return result.data as DocumentStamp;
}
