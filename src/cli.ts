#!/usr/bin/env node

/**
 * `blocksign-verify <pdf>` — verify a signed PDF from the command line.
 *
 * Exit codes:
 *    0  document verified (on-chain hash matches)
 *    1  document tampered (on-chain hash does not match)
 *    2  document unverifiable (missing metadata, RPC error, malformed memo)
 *  126  bad invocation (usage error)
 */

import { readFile } from 'node:fs/promises';
import { argv, exit, stderr, stdout } from 'node:process';

import { type VerificationResult, verifyByTransaction, verifyPdf } from './verify.js';

const USAGE = `Usage: blocksign-verify [options] <path-to-pdf>

Options:
  --tx <signature>     Verify against a specific transaction signature instead
                       of the one embedded in the PDF.
  --rpc <url>          Override the Solana RPC endpoint (default: public mainnet).
  --cluster <name>     One of mainnet-beta | devnet | testnet (default: mainnet-beta).
  --json               Emit machine-readable JSON instead of human output.
  -h, --help           Print this message.
`;

interface ParsedArgs {
  file: string;
  tx?: string;
  rpc?: string;
  cluster?: 'mainnet-beta' | 'devnet' | 'testnet';
  json: boolean;
}

function parseArgs(args: readonly string[]): ParsedArgs {
  const result: ParsedArgs = { file: '', json: false };
  const positional: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] as string;
    switch (arg) {
      case '-h':
      case '--help':
        stdout.write(USAGE);
        exit(0);
        break;
      case '--json':
        result.json = true;
        break;
      case '--tx': {
        const value = args[++i];
        if (value !== undefined) result.tx = value;
        break;
      }
      case '--rpc': {
        const value = args[++i];
        if (value !== undefined) result.rpc = value;
        break;
      }
      case '--cluster': {
        const value = args[++i];
        if (value !== 'mainnet-beta' && value !== 'devnet' && value !== 'testnet') {
          stderr.write(`Unknown cluster: ${String(value)}\n`);
          exit(126);
        }
        result.cluster = value;
        break;
      }
      default:
        positional.push(arg);
    }
  }
  if (positional.length !== 1) {
    stderr.write(USAGE);
    exit(126);
  }
  result.file = positional[0] as string;
  return result;
}

async function main(): Promise<void> {
  const args = parseArgs(argv.slice(2));
  const bytes = await readFile(args.file);

  const options: Parameters<typeof verifyPdf>[1] = {};
  if (args.rpc !== undefined) options.rpcUrl = args.rpc;
  if (args.cluster !== undefined) options.cluster = args.cluster;

  const result: VerificationResult = args.tx
    ? await verifyByTransaction(bytes, args.tx, options)
    : await verifyPdf(bytes, options);

  if (args.json) {
    stdout.write(`${JSON.stringify(result, replacer, 2)}\n`);
  } else {
    renderHuman(result);
  }

  switch (result.verdict) {
    case 'verified':
      exit(0);
      break;
    case 'tampered':
      exit(1);
      break;
    case 'unverifiable':
      exit(2);
      break;
  }
}

function replacer(_key: string, value: unknown): unknown {
  if (value instanceof Error) {
    return { name: value.name, message: value.message, code: (value as { code?: string }).code };
  }
  return value;
}

function renderHuman(result: VerificationResult): void {
  if (result.verdict === 'verified') {
    stdout.write(`VERIFIED  tx ${result.txSignature}\n`);
    stdout.write(
      `  document  ${result.stamp.metadata.documentId} (v${result.stamp.metadata.version})\n`,
    );
    stdout.write(`  status    ${result.stamp.status.state}\n`);
    stdout.write(`  signed    ${new Date(result.stamp.metadata.createdAt).toISOString()}\n`);
    return;
  }
  if (result.verdict === 'tampered') {
    stdout.write(`TAMPERED  tx ${result.txSignature}\n`);
    stdout.write(`  on-chain  ${result.stamp.contentHash.contentHash}\n`);
    stdout.write(`  observed  ${result.observedHash.contentHash}\n`);
    return;
  }
  stderr.write(`UNVERIFIABLE  ${result.error.code}: ${result.error.message}\n`);
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  stderr.write(`error: ${message}\n`);
  exit(2);
});
