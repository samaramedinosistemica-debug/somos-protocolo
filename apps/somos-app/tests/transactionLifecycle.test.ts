import { expect, it } from 'bun:test';
import { Connection, Keypair, PublicKey, TransactionInstruction } from '@solana/web3.js';
import type { AnchorWallet } from '@solana/wallet-adapter-react';
import { Buffer } from 'buffer';
import { sendAndConfirmInstruction } from '../src/solana/anchorClient';
import { DEVNET_GENESIS_HASH } from '../src/solana/network';
import { DECLARED_PROGRAM_ID } from '../src/solana/programIdentity';
const signer = Keypair.generate(); // Test-only local signer; no network submission.
const wallet: AnchorWallet = {
  publicKey: signer.publicKey,
  signTransaction: async (tx) => { if ('partialSign' in tx) tx.partialSign(signer); else tx.sign([signer]); return tx; },
  signAllTransactions: async (txs) => txs,
};
const ix = new TransactionInstruction({ programId: new PublicKey(DECLARED_PROGRAM_ID), keys: [{ pubkey: signer.publicKey, isSigner: true, isWritable: true }], data: Buffer.from([1]) });
function fakeConnection(overrides: object = {}): Connection {
  return {
    getGenesisHash: async () => DEVNET_GENESIS_HASH,
    getAccountInfo: async () => ({ executable: true }),
    getLatestBlockhash: async () => ({ blockhash: '11111111111111111111111111111111', lastValidBlockHeight: 100 }),
    sendRawTransaction: async () => 'rpc-test-signature',
    confirmTransaction: async () => ({ value: { err: null } }),
    ...overrides,
  } as unknown as Connection;
}
it('distinguishes preparation, successful submission and successful confirmation', async () => {
  const steps: string[] = [];
  const connection = fakeConnection({ confirmTransaction: async () => { steps.push('confirmed'); return { value: { err: null } }; } });
  const tx = await sendAndConfirmInstruction(connection, wallet, ix, () => steps.push('sent'), () => steps.push('prepared'));
  expect(steps).toEqual(['prepared', 'sent', 'confirmed']); expect(tx).toBe('rpc-test-signature');
});
it('retains the signed identity when the RPC fails after a possible submission', async () => {
  let retained = '';
  await expect(sendAndConfirmInstruction(fakeConnection({ sendRawTransaction: async () => { throw new Error('RPC response lost'); } }), wallet, ix, (sig) => { retained = sig; })).rejects.toThrow('RPC response lost');
  expect(retained.length).toBeGreaterThan(80); // Real local signature, never submitted to a real RPC.
});
it('rejects wrong-network submission before requesting any signature', async () => {
  let prepared = 0;
  await expect(sendAndConfirmInstruction(fakeConnection({ getGenesisHash: async () => 'not-devnet' }), wallet, ix, undefined, () => { prepared++; })).rejects.toThrow('not Devnet');
  expect(prepared).toBe(0);
});
