/**
 * Read the BlockSign metadata block out of a signed PDF.
 *
 * BlockSign producers write a custom dictionary under the catalog at key
 * `BlockSign_Metadata`. The dictionary contains six string entries that
 * collectively let a verifier recover the on-chain Solana transaction
 * signature for the memo carrying the stamp:
 *
 *   transaction, documentId, version, password, createdAt, creator
 *
 * The dictionary's structure is fixed by the v0 protocol — entries that are
 * not present in this list are ignored.
 */

import { PDFDict, PDFDocument, PDFName, PDFString } from 'pdf-lib';

import { VerificationError } from '../errors.js';
import type { DocumentMetadata } from '../stamp/types.js';

const METADATA_KEY = 'BlockSign_Metadata';

export type PdfInput = Uint8Array | Blob;

async function toBytes(input: PdfInput): Promise<Uint8Array> {
  if (input instanceof Blob) {
    if (input.type && !input.type.startsWith('application/pdf')) {
      throw new VerificationError(
        'invalid_pdf',
        `Refusing to parse non-PDF blob (content-type: ${input.type}).`,
      );
    }
    return new Uint8Array(await input.arrayBuffer());
  }
  return input;
}

function safeInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toDocumentMetadata(raw: Record<string, string>): DocumentMetadata {
  const password = raw.password && raw.password.length > 0 ? raw.password : undefined;
  return {
    transaction: raw.transaction ?? '',
    documentId: raw.documentId ?? '',
    version: safeInt(raw.version, 0),
    ...(password !== undefined ? { password } : {}),
    createdAt: safeInt(raw.createdAt, 0),
    creator: raw.creator ?? '',
  };
}

/** Read the raw PDF /Info dictionary as a plain string map. */
export async function readPdfMetadataDictionary(input: PdfInput): Promise<Record<string, string>> {
  const bytes = await toBytes(input);
  let pdfDoc: PDFDocument;
  try {
    pdfDoc = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (err) {
    throw new VerificationError(
      'invalid_pdf',
      'Input bytes do not represent a parseable PDF document.',
      err,
    );
  }

  const info: Record<string, string> = {};
  const infoRef = pdfDoc.context.trailerInfo.Info;
  if (!infoRef) return info;
  const infoDict = pdfDoc.context.lookup(infoRef, PDFDict);
  if (!infoDict) return info;

  for (const [key, value] of infoDict.entries()) {
    if (value instanceof PDFString) {
      info[key.asString().replace('/', '')] = value.asString();
    }
  }
  return info;
}

/**
 * Read the embedded BlockSign metadata block. Throws if it's missing — a
 * stamped PDF must always carry one, so absence is a verifier-relevant error
 * rather than a "maybe try again" condition.
 */
export async function readBlockSignMetadata(input: PdfInput): Promise<DocumentMetadata> {
  const bytes = await toBytes(input);
  let pdfDoc: PDFDocument;
  try {
    pdfDoc = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (err) {
    throw new VerificationError(
      'invalid_pdf',
      'Input bytes do not represent a parseable PDF document.',
      err,
    );
  }

  const catalog = pdfDoc.context.lookup(pdfDoc.context.trailerInfo.Root, PDFDict);
  if (!catalog) {
    throw new VerificationError('invalid_pdf', 'PDF has no catalog entry — cannot be valid.');
  }

  const metadataRef = catalog.get(PDFName.of(METADATA_KEY));
  if (!metadataRef) {
    throw new VerificationError(
      'missing_metadata',
      `PDF does not carry a /${METADATA_KEY} dictionary; it was not produced by a BlockSign v0 signer.`,
    );
  }

  const metadataDict = pdfDoc.context.lookup(metadataRef, PDFDict);
  if (!metadataDict) {
    throw new VerificationError(
      'missing_metadata',
      `/${METADATA_KEY} reference does not resolve to a dictionary object.`,
    );
  }

  const raw: Record<string, string> = {};
  for (const [key, value] of metadataDict.entries()) {
    if (value instanceof PDFString) {
      raw[key.asString().replace('/', '')] = value.asString();
    }
  }

  const metadata = toDocumentMetadata(raw);
  if (!metadata.transaction) {
    throw new VerificationError(
      'missing_metadata',
      `/${METADATA_KEY} dictionary is missing the required "transaction" entry.`,
    );
  }
  return metadata;
}
