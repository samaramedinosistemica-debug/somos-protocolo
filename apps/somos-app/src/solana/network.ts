import type { Connection, PublicKey } from '@solana/web3.js';

export const SOLANA_CLUSTER = 'devnet' as const;
export const DEVNET_GENESIS_HASH = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';

export function getSolscanTransactionUrl(txSig: string): string {
  return `https://solscan.io/tx/${encodeURIComponent(txSig)}?cluster=${SOLANA_CLUSTER}`;
}

export async function assertDevnetConnection(
  connection: Pick<Connection, 'getGenesisHash'>
): Promise<void> {
  const genesisHash = await connection.getGenesisHash();
  if (genesisHash !== DEVNET_GENESIS_HASH) {
    throw new Error('The configured Solana RPC is not Devnet. Change VITE_SOLANA_RPC before continuing.');
  }
}

export async function assertProgramExecutable(
  connection: Pick<Connection, 'getAccountInfo'>,
  programId: PublicKey
): Promise<void> {
  const programAccount = await connection.getAccountInfo(programId, 'confirmed');
  if (!programAccount?.executable) {
    throw new Error(
      'The declared SOMOS Program ID is not an executable program on this Devnet RPC. Deployment must be confirmed by the on-chain owner.'
    );
  }
}
