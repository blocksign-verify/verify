/**
 * SHA-256 hashing for PDF documents under the v0 protocol.
 *
 * Three independent digests are derived from every PDF:
 *
 *   - `contentHash`   — the concatenated PDF page content streams only. This
 *                       is what verification compares against. Excluding
 *                       metadata means BlockSign-added catalog entries do not
 *                       cause the content hash to drift.
 *   - `fileHash`      — entire PDF byte sequence. File-integrity envelope.
 *   - `metadataHash`  — JSON of the PDF's own metadata block, separate from
 *                       BlockSign-managed catalog entries.
 *
 * All digests are encoded as standard base64 — NOT base64url and NOT hex.
 */

import { Buffer } from 'node:buffer';
import { createHash, timingSafeEqual } from 'node:crypto';

import { PDFArray, PDFDict, PDFDocument, PDFName, PDFStream } from 'pdf-lib';

import { VerificationError } from '../errors.js';
import type { DocumentContentHash } from '../stamp/types.js';
import { readPdfMetadataDictionary } from './metadata.js';

function sha256Base64(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('base64');
}

async function loadPdf(bytes: Uint8Array): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (err) {
    throw new VerificationError(
      'invalid_pdf',
      'Input bytes do not represent a parseable PDF document.',
      err,
    );
  }
}

/**
 * Walk the page tree and concatenate every page's content stream bytes in
 * document order. Streams are decompressed by pdf-lib as part of `getContents`.
 */
function extractContentStreams(pdfDoc: PDFDocument): Uint8Array {
  const catalog = pdfDoc.context.lookup(pdfDoc.context.trailerInfo.Root, PDFDict);
  const pages = pdfDoc.context.lookup(catalog.get(PDFName.of('Pages')), PDFDict);
  const kids = pdfDoc.context.lookup(pages.get(PDFName.of('Kids')), PDFArray);

  const chunks: Uint8Array[] = [];
  for (let i = 0; i < kids.size(); i++) {
    const page = pdfDoc.context.lookup(kids.get(i), PDFDict);
    const contents = page.get(PDFName.of('Contents'));

    if (contents instanceof PDFStream) {
      chunks.push(contents.getContents());
    } else if (contents instanceof PDFArray) {
      for (let j = 0; j < contents.size(); j++) {
        const stream = pdfDoc.context.lookup(contents.get(j), PDFStream);
        chunks.push(stream.getContents());
      }
    }
  }

  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
}

export class PDFHash {
  /** Compute the full v0 hash bundle for a PDF. Throws if the input is not a PDF. */
  static async generate(file: Uint8Array): Promise<DocumentContentHash> {
    const pdfDoc = await loadPdf(file);

    const contentBytes = extractContentStreams(pdfDoc);
    const metadata = await readPdfMetadataDictionary(file);

    return {
      contentHash: sha256Base64(contentBytes),
      fileHash: sha256Base64(file),
      metadataHash: sha256Base64(Buffer.from(JSON.stringify(metadata))),
    };
  }

  /**
   * Constant-time comparison of a freshly computed `contentHash` to the value
   * recovered from the stamp. Equal length is required before
   * `timingSafeEqual` will run; mismatched lengths short-circuit to `false`.
   */
  static equalsContent(observed: DocumentContentHash, expected: DocumentContentHash): boolean {
    const a = Buffer.from(observed.contentHash, 'base64');
    const b = Buffer.from(expected.contentHash, 'base64');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }
}
