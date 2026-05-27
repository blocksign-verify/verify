/**
 * Typed error hierarchy for the verifier. Every failure surface in the public
 * API returns one of these — never a bare `Error`. Callers can branch on the
 * `code` field to distinguish "file is not a PDF" from "memo not found on
 * chain" without parsing message strings.
 */

export type VerificationErrorCode =
  | 'invalid_pdf'
  | 'missing_metadata'
  | 'memo_not_found'
  | 'memo_malformed'
  | 'unsupported_protocol_version'
  | 'stamp_schema_invalid'
  | 'rpc_unavailable'
  | 'invalid_signature_format';

export class VerificationError extends Error {
  public readonly code: VerificationErrorCode;
  public override readonly cause?: unknown;

  constructor(code: VerificationErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = 'VerificationError';
    this.code = code;
    if (cause !== undefined) {
      this.cause = cause;
    }
  }
}

export function isVerificationError(value: unknown): value is VerificationError {
  return value instanceof VerificationError;
}
