/**
 * Verify a signed PDF against a transaction signature provided out of band.
 *
 * Use this when you don't trust the metadata block embedded in the PDF — e.g.
 * if the signature was shared in an email footer separately from the file.
 *
 * Run with: tsx examples/verify-by-tx.ts ./path/to/signed.pdf <tx-signature>
 */

import { readFile } from 'node:fs/promises';
import { argv } from 'node:process';

import { BlockSignVerifier } from '../src/index.js';

async function main(): Promise<void> {
  const [path, tx] = argv.slice(2);
  if (!path || !tx) {
    console.error('usage: verify-by-tx.ts <path-to-pdf> <tx-signature>');
    process.exit(126);
  }

  const verifier = new BlockSignVerifier({ cluster: 'mainnet-beta' });
  const result = await verifier.verifyByTransaction(await readFile(path), tx);

  console.log(JSON.stringify(result, null, 2));
  process.exit(result.verdict === 'verified' ? 0 : result.verdict === 'tampered' ? 1 : 2);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(2);
});
