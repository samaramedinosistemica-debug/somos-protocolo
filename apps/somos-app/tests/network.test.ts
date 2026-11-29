import { DECLARED_PROGRAM_ID } from '../src/solana/programIdentity';
import { describe, expect, it } from 'bun:test';
import { PublicKey } from '@solana/web3.js';
import {
  assertDevnetConnection,
  assertProgramExecutable,
  DEVNET_GENESIS_HASH,
  getSolscanTransactionUrl,
} from '../src/solana/network';

describe('Solana Devnet safeguards', () => {
  it('accepts the Devnet genesis hash', async () => {
    const connection = { getGenesisHash: async () => DEVNET_GENESIS_HASH };
    await expect(assertDevnetConnection(connection)).resolves.toBeUndefined();
  });

  it('rejects an RPC connected to another cluster', async () => {
    const connection = { getGenesisHash: async () => 'another-cluster-genesis-hash' };
    await expect(assertDevnetConnection(connection)).rejects.toThrow('not Devnet');
  });

  it('rejects a declared Program ID that is not deployed and executable', async () => {
    const programId = new PublicKey(DECLARED_PROGRAM_ID);
    await expect(
      assertProgramExecutable({ getAccountInfo: async () => null }, programId)
    ).rejects.toThrow('not an executable program');
    await expect(
      assertProgramExecutable({ getAccountInfo: async () => ({ executable: false }) }, programId)
    ).rejects.toThrow('not an executable program');
    await expect(
      assertProgramExecutable({ getAccountInfo: async () => ({ executable: true }) }, programId)
    ).resolves.toBeUndefined();
  });

  it('builds Solscan links for the effective Devnet cluster', () => {
    expect(getSolscanTransactionUrl('real-signature')).toBe(
      'https://solscan.io/tx/real-signature?cluster=devnet'
    );
  });
});
