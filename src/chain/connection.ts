/**
 * Solana RPC connection factory.
 *
 * Defaults to mainnet-beta against the public RPC, which is fine for the
 * occasional verification call but rate-limited under sustained load. Callers
 * who verify documents in volume should provide a `Connection` of their own
 * pointed at a private RPC (Helius, Triton, QuickNode, etc.).
 */

import { type Commitment, Connection } from '@solana/web3.js';

export type SolanaCluster = 'mainnet-beta' | 'devnet' | 'testnet';

const PUBLIC_RPC_URLS: Record<SolanaCluster, string> = {
  'mainnet-beta': 'https://api.mainnet-beta.solana.com',
  devnet: 'https://api.devnet.solana.com',
  testnet: 'https://api.testnet.solana.com',
};

export interface ConnectionOptions {
  /** Cluster shortcut — ignored if `rpcUrl` is set. Defaults to mainnet-beta. */
  cluster?: SolanaCluster;
  /** Override the RPC URL outright. Use this with a private RPC provider. */
  rpcUrl?: string;
  /** Confirmation level for reads. Defaults to `confirmed`. */
  commitment?: Commitment;
}

export function createConnection(options: ConnectionOptions = {}): Connection {
  const cluster = options.cluster ?? 'mainnet-beta';
  const rpcUrl = options.rpcUrl ?? PUBLIC_RPC_URLS[cluster];
  return new Connection(rpcUrl, options.commitment ?? 'confirmed');
}
