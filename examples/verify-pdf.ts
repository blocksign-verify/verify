/**
 * Verify a signed PDF using only the bytes — the transaction signature is
 * recovered from the PDF's embedded BlockSign metadata block.
 *
 * Run with: tsx examples/verify-pdf.ts ./path/to/signed.pdf
 */

import { readFile } from 'node:fs/promises';
import { argv } from 'node:process';

import { verifyPdf } from '../src/index.js';

async function main(): Promise<void> {
  const path = argv[2];
  if (!path) {
    console.error('usage: verify-pdf.ts <path-to-pdf>');
    process.exit(126);
  }

  const bytes = await readFile(path);
  const result = await verifyPdf(bytes);

  if (result.verdict === 'verified') {
    console.log(`✓ Document verified on chain at tx ${result.txSignature}`);
    console.log(`  Document ID: ${result.stamp.metadata.documentId}`);
    console.log(`  Version:     ${result.stamp.metadata.version}`);
    console.log(`  Signed at:   ${new Date(result.stamp.metadata.createdAt).toISOString()}`);
    return;
  }
  if (result.verdict === 'tampered') {
    console.error(`✗ Tamper detected. On-chain hash does not match this file.`);
    console.error(`  On-chain:  ${result.stamp.contentHash.contentHash}`);
    console.error(`  Observed:  ${result.observedHash.contentHash}`);
    process.exit(1);
  }
  if (result.verdict === 'unverifiable') {
    console.error(`✗ Unverifiable (${result.error.code}): ${result.error.message}`);
    process.exit(2);
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(2);
});
