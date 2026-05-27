import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';

import { PDFHash } from '../src/pdf/hash.js';

async function makePdf(text: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 400]);
  page.drawText(text, { x: 20, y: 200, size: 14 });
  return await doc.save();
}

describe('PDFHash', () => {
  it('produces a base64 triple hash', async () => {
    const bytes = await makePdf('hello world');
    const hash = await PDFHash.generate(bytes);
    expect(hash.contentHash).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect(hash.fileHash).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect(hash.metadataHash).toMatch(/^[A-Za-z0-9+/]+=*$/);
  });

  it('contentHash is stable across re-saves with identical streams', async () => {
    const bytes = await makePdf('stable content');
    const a = await PDFHash.generate(bytes);
    const b = await PDFHash.generate(bytes);
    expect(a.contentHash).toBe(b.contentHash);
  });

  it('contentHash diverges when the page content changes', async () => {
    const a = await PDFHash.generate(await makePdf('first'));
    const b = await PDFHash.generate(await makePdf('second'));
    expect(a.contentHash).not.toBe(b.contentHash);
  });

  it('equalsContent returns false on mismatched hashes', async () => {
    const a = await PDFHash.generate(await makePdf('alpha'));
    const b = await PDFHash.generate(await makePdf('beta'));
    expect(PDFHash.equalsContent(a, b)).toBe(false);
  });

  it('equalsContent returns true on identical hashes', async () => {
    const a = await PDFHash.generate(await makePdf('twin'));
    const b = await PDFHash.generate(await makePdf('twin'));
    expect(PDFHash.equalsContent(a, b)).toBe(true);
  });

  it('rejects non-PDF input with a typed error', async () => {
    await expect(PDFHash.generate(new Uint8Array([1, 2, 3]))).rejects.toThrow(
      /not represent a parseable PDF/,
    );
  });
});
