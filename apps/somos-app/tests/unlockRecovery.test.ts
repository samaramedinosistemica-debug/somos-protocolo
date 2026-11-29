import { describe, expect, it } from 'bun:test';
import { utils } from '@coral-xyz/anchor';
import { Buffer } from 'buffer';
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction } from '@solana/web3.js';
import type { AnchorWallet } from '@solana/wallet-adapter-react';
import { sendAndConfirmInstruction, type UnlockAttemptIdentity, type UnlockLifecycleEvent } from '../src/solana/anchorClient';
import { verifyPreviousUnlock } from '../src/solana/unlockRecovery';
import { getAccountDiscriminator } from '../src/solana/accounts';
import { DEVNET_GENESIS_HASH } from '../src/solana/network';
import { DECLARED_PROGRAM_ID } from '../src/solana/programIdentity';
import { canStartUnlock, initialLockState, lockReducer, type LockState } from '../src/components/twin/lockState';

// All connections and wallets below are local test doubles. No network writes.
const signer = Keypair.generate();
const passPda = Keypair.generate().publicKey;
const programId = new PublicKey(DECLARED_PROGRAM_ID);
const blockhash = '11111111111111111111111111111111';
const attempt: UnlockAttemptIdentity = { txSig: 'test-signature', blockhash, lastValidBlockHeight: 100 };
const wallet: AnchorWallet = {
  publicKey: signer.publicKey,
  signTransaction: async (tx) => { if ('partialSign' in tx) tx.partialSign(signer); else tx.sign([signer]); return tx; },
  signAllTransactions: async (txs) => txs,
};
const ix = new TransactionInstruction({ programId, keys: [{ pubkey: signer.publicKey, isSigner: true, isWritable: true }], data: Buffer.from([1]) });
function connection(overrides: object = {}): Connection {
  return {
    getGenesisHash: async () => DEVNET_GENESIS_HASH,
    getAccountInfo: async () => ({ executable: true }),
    getLatestBlockhash: async () => ({ blockhash, lastValidBlockHeight: 100 }),
    sendRawTransaction: async (bytes: Buffer) => {
      const sig = Transaction.from(bytes).signature;
      if (!sig) throw new Error('Missing test signature');
      return utils.bytes.bs58.encode(sig);
    },
    confirmTransaction: async () => ({ value: { err: null } }),
    ...overrides,
  } as unknown as Connection;
}
async function run(client: Connection, signingWallet = wallet) {
  let state = lockReducer(initialLockState, { type: 'unlock-started' });
  const events: UnlockLifecycleEvent[] = [];
  let sent = 0;
  try {
    const txSig = await sendAndConfirmInstruction(client, signingWallet, ix,
      (sig) => { sent++; state = lockReducer(state, { type: 'transaction-sent', txSig: sig }); },
      () => { state = lockReducer(state, { type: 'transaction-prepared' }); },
      (event) => { events.push(event); state = lockReducer(state, { type: 'transaction-lifecycle', event }); });
    state = lockReducer(state, { type: 'transaction-confirmed', txSig });
    state = lockReducer(state, { type: 'await-relay' });
  } catch (error) {
    state = lockReducer(state, { type: 'transaction-failed', message: error instanceof Error ? error.message : 'Failure' });
  }
  return { state, events, sent };
}
async function passData(used = false, holder = signer.publicKey): Promise<Buffer> {
  const text = Buffer.from('PASS-TEST');
  const len = Buffer.alloc(4); len.writeUInt32LE(text.length);
  const dates = Buffer.alloc(16); dates.writeBigInt64LE(100n); dates.writeBigInt64LE(200n, 8);
  return Buffer.concat([Buffer.from(await getAccountDiscriminator('AccessPass')), passPda.toBuffer(), holder.toBuffer(), len, text, dates, Buffer.from([used ? 1 : 0, 1, 254])]);
}
async function recoveryClient(overrides: object = {}, used = false): Promise<Connection> {
  return connection({
    getSlot: async () => 500,
    getBlockHeight: async () => 101,
    getAccountInfoAndContext: async () => ({ context: { slot: 500 }, value: { owner: programId, data: await passData(used) } }),
    getSignatureStatuses: async () => ({ context: { slot: 501 }, value: [null] }),
    isBlockhashValid: async () => ({ context: { slot: 501 }, value: false }),
    ...overrides,
  });
}
function failedPending(): LockState {
  let state = lockReducer(initialLockState, { type: 'unlock-started' });
  state = lockReducer(state, { type: 'transaction-lifecycle', event: { kind: 'unknown', attempt } });
  return lockReducer(state, { type: 'transaction-failed', message: 'Unknown RPC result' });
}
function recovered(state: LockState, result: 'consumed' | 'failed-unused' | 'expired-unused' | 'unresolved'): LockState {
  const checking = lockReducer(state, { type: 'recovery-started' });
  return lockReducer(checking, { type: 'recovery-result', txSig: attempt.txSig, result });
}

describe('Unlock recovery regression', () => {
  it('wallet rejection before signing sends nothing and permits only a manual retry', async () => {
    let broadcasts = 0;
    const rejecting = { ...wallet, signTransaction: async () => { throw Object.assign(new Error('User rejected signature'), { code: 4001 }); } };
    const result = await run(connection({ sendRawTransaction: async () => { broadcasts++; throw new Error('Must not send'); } }), rejecting);
    expect(broadcasts).toBe(0); expect(result.sent).toBe(0);
    expect(result.state.submission).toBe('wallet-rejected');
    expect(result.state.attempt).toBeNull(); expect(result.state.submittedTxSig).toBeNull();
    expect(canStartUnlock(result.state)).toBe(true); expect(result.state.countdown).toBe(0);
  });
  it('serialization failure before submission does not retain a fake sent attempt', async () => {
    let broadcasts = 0;
    const unsigned: AnchorWallet = { ...wallet, signTransaction: async (tx) => tx };
    const result = await run(connection({ sendRawTransaction: async () => { broadcasts++; throw new Error('Must not send'); } }), unsigned);
    expect(broadcasts).toBe(0); expect(result.sent).toBe(0);
    expect(result.state.submission).toBe('not-sent'); expect(result.state.attempt).toBeNull();
    expect(canStartUnlock(result.state)).toBe(true); expect(result.state.phase).toBe('failed');
  });
  it('acknowledged and confirmed submission waits for Relay, never opens', async () => {
    const result = await run(connection());
    expect(result.events.map((event) => event.kind)).toEqual(['signed', 'sent']);
    expect(result.sent).toBe(1); expect(result.state.submission).toBe('sent');
    expect(result.state.phase).toBe('awaiting-relay'); expect(result.state.countdown).toBe(0);
    expect(result.state.submittedTxSig).toBe(result.state.attempt?.txSig);
    expect(canStartUnlock(result.state)).toBe(false);
  });
  it('blockchain rejection keeps signature until finalized failure and unused pass are verified', async () => {
    const result = await run(connection({ confirmTransaction: async () => ({ value: { err: { InstructionError: [0, 'Test failure'] } } }) }));
    expect(result.sent).toBe(1); expect(result.state.submission).toBe('sent');
    expect(canStartUnlock(result.state)).toBe(false);
    const client = await recoveryClient({ getSignatureStatuses: async () => ({ context: { slot: 501 }, value: [{ confirmationStatus: 'finalized', err: { failed: true } }] }) });
    const identity = result.state.attempt;
    if (!identity) throw new Error('Expected signed identity');
    const proof = await verifyPreviousUnlock(client, identity.txSig, passPda, signer.publicKey, identity);
    expect(proof).toBe('failed-unused');
    const checking = lockReducer(result.state, { type: 'recovery-started' });
    const released = lockReducer(checking, { type: 'recovery-result', txSig: identity.txSig, result: proof });
    expect(canStartUnlock(released)).toBe(true); expect(released.phase).toBe('locked'); expect(released.countdown).toBe(0);
  });
  it('absent signature without finalized expiration remains blocked', async () => {
    const client = await recoveryClient({ getBlockHeight: async () => 100 });
    const proof = await verifyPreviousUnlock(client, attempt.txSig, passPda, signer.publicKey, attempt);
    expect(proof).toBe('unresolved'); expect(canStartUnlock(recovered(failedPending(), proof))).toBe(false);
  });
  it('unknown transmission is not registered as sent and preserves recovery identity', async () => {
    let broadcasts = 0;
    const result = await run(connection({ sendRawTransaction: async () => { broadcasts++; throw new Error('Response lost'); } }));
    expect(broadcasts).toBe(1); expect(result.sent).toBe(0);
    expect(result.state.submission).toBe('unknown'); expect(result.state.submittedTxSig).toBeNull();
    expect(result.state.attempt?.txSig.length).toBeGreaterThan(80); expect(canStartUnlock(result.state)).toBe(false);
  });
  it('30-second RPC timeout keeps unknown outcome blocked and never retransmits', async () => {
    let broadcasts = 0;
    let finish: ((sig: string) => void) | undefined;
    const result = await run(connection({ sendRawTransaction: () => { broadcasts++; return new Promise<string>((resolve) => { finish = resolve; }); } }));
    expect(result.state.error).toContain('Timeout RPC');
    expect(result.state.submission).toBe('unknown'); expect(result.sent).toBe(0);
    expect(canStartUnlock(result.state)).toBe(false); expect(result.state.countdown).toBe(0);
    finish?.('late-response'); await Promise.resolve();
    expect(broadcasts).toBe(1); expect(result.sent).toBe(0);
  }, 35_000);
  it('confirmed signature whose final outcome is unknown never releases recovery', async () => {
    const client = await recoveryClient({ getSignatureStatuses: async () => ({ context: { slot: 501 }, value: [{ confirmationStatus: 'confirmed', err: null }] }) });
    expect(await verifyPreviousUnlock(client, attempt.txSig, passPda, signer.publicKey, attempt)).toBe('unresolved');
  });
  it('finalized expiry, invalid blockhash, absent history and unused pass permit manual retry', async () => {
    const proof = await verifyPreviousUnlock(await recoveryClient(), attempt.txSig, passPda, signer.publicKey, attempt);
    expect(proof).toBe('expired-unused');
    const released = recovered(failedPending(), proof);
    expect(canStartUnlock(released)).toBe(true); expect(released.phase).toBe('locked'); expect(released.countdown).toBe(0);
    expect(released.error).toContain('expirada');
  });
  it('expiration alone cannot release retry if the blockhash is still valid', async () => {
    const client = await recoveryClient({ isBlockhashValid: async () => ({ context: { slot: 501 }, value: true }) });
    expect(await verifyPreviousUnlock(client, attempt.txSig, passPda, signer.publicKey, attempt)).toBe('unresolved');
  });
  it('missing lifetime metadata cannot release an absent signature', async () => {
    expect(await verifyPreviousUnlock(await recoveryClient(), attempt.txSig, passPda, signer.publicKey)).toBe('unresolved');
  });
  it('stale history responses cannot prove non-execution', async () => {
    const client = await recoveryClient({ getSignatureStatuses: async () => ({ context: { slot: 499 }, value: [null] }) });
    expect(await verifyPreviousUnlock(client, attempt.txSig, passPda, signer.publicKey, attempt)).toBe('unresolved');
  });
  it('history errors do not become evidence of non-execution', async () => {
    const client = await recoveryClient({ getSignatureStatuses: async () => { throw new Error('History unavailable'); } });
    await expect(verifyPreviousUnlock(client, attempt.txSig, passPda, signer.publicKey, attempt)).rejects.toThrow('History unavailable');
    expect(canStartUnlock(recovered(failedPending(), 'unresolved'))).toBe(false);
  });
  it('a record appearing during expiration checks prevents retry', async () => {
    let reads = 0;
    const client = await recoveryClient({ getSignatureStatuses: async () => ({ context: { slot: 501 }, value: [++reads === 1 ? null : { confirmationStatus: 'processed', err: null }] }) });
    expect(await verifyPreviousUnlock(client, attempt.txSig, passPda, signer.publicKey, attempt)).toBe('unresolved');
    expect(reads).toBe(2);
  });
  it('consumed pass never becomes reusable after expiration recovery', async () => {
    const proof = await verifyPreviousUnlock(await recoveryClient({}, true), attempt.txSig, passPda, signer.publicKey, attempt);
    expect(proof).toBe('consumed'); expect(canStartUnlock(recovered(failedPending(), proof), true)).toBe(false);
  });
  it('rejects pass-owner or wallet mismatch in recovery', async () => {
    const client = await recoveryClient({ getAccountInfoAndContext: async () => ({ context: { slot: 500 }, value: { owner: programId, data: await passData(false, passPda) } }) });
    expect(await verifyPreviousUnlock(client, attempt.txSig, passPda, signer.publicKey, attempt)).toBe('unresolved');
  });
  it('duplicate requests are rejected during signing, signed/unknown transmission and recovery', () => {
    const signing = lockReducer(initialLockState, { type: 'unlock-started' });
    const signed = lockReducer(signing, { type: 'transaction-lifecycle', event: { kind: 'signed', attempt } });
    const failed = failedPending();
    for (const state of [signing, signed, failed, lockReducer(failed, { type: 'recovery-started' })]) {
      expect(canStartUnlock(state)).toBe(false); expect(lockReducer(state, { type: 'unlock-started' })).toEqual(state);
    }
  });
  it('local signature, errors, timeout and MOCK cannot authorize OPEN', () => {
    let waiting = lockReducer(initialLockState, { type: 'unlock-started' });
    waiting = lockReducer(waiting, { type: 'transaction-confirmed', txSig: attempt.txSig });
    waiting = lockReducer(waiting, { type: 'await-relay' });
    const timeout = lockReducer(waiting, { type: 'relay-timeout', txSig: attempt.txSig });
    for (const state of [failedPending(), timeout, recovered(failedPending(), 'failed-unused'), waiting]) {
      expect(lockReducer(state, { type: 'open-authorized-door' })).toEqual(state);
      const mock = lockReducer(state, { type: 'relay-authorized', authorization: { id: 'mock', deviceId: 'device', txSig: attempt.txSig }, expectedDeviceId: 'device', mock: true });
      expect(mock.phase).not.toBe('open'); expect(mock.countdown).toBe(0);
    }
  });
});