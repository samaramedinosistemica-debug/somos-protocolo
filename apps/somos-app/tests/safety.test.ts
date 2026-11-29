import { describe, expect, it } from 'bun:test';
import { PublicKey } from '@solana/web3.js';
import { officialProgramId, DECLARED_PROGRAM_ID } from '../src/solana/programIdentity';
import { assertProgramExecutable, readChainTime } from '../src/solana/network';
import { WalletRequests } from '../src/solana/walletRequests';
import { validatePassDates, passValidity, solToLamports, U64_MAX, estimateSplitLamports, formatLamports, validateBasisPointSplit } from '../src/solana/validation';
import { initialLockState, lockReducer, canStartUnlock, RELAY_TIMEOUT_MS } from '../src/components/twin/lockState';
import { assessRecovery } from '../src/solana/unlockRecovery';
const split = { providerBps: 7000, ownerBps: 2500, treasuryBps: 500 };
const pending = () => lockReducer(lockReducer(lockReducer(initialLockState, { type: 'unlock-started' }), { type: 'transaction-confirmed', txSig: 'tx' }), { type: 'await-relay' });
describe('Final safety audit', () => {
  it('only accepts the exact official SOMOS identity', () => {
    expect(officialProgramId().toBase58()).toBe('uGht7zoeHH25mRhQynGCq1KKBHkAvYWDZGXvjaVCYQb');
    expect(() => officialProgramId('11111111111111111111111111111111')).toThrow('divergente');
    expect(() => officialProgramId('invalid')).toThrow('divergente');
    expect(officialProgramId(DECLARED_PROGRAM_ID).toBase58()).toBe(DECLARED_PROGRAM_ID);
  });
  it('rejects even an executable alternate program before querying it', async () => {
    let calls = 0;
    await expect(assertProgramExecutable({ getAccountInfo: async () => { calls++; return { executable: true }; } }, new PublicKey('11111111111111111111111111111111'))).rejects.toThrow('divergente');
    expect(calls).toBe(0);
  });
  it('invalidates old queries after rapid A/B/A wallet changes', () => {
    const requests = new WalletRequests();
    const a = requests.begin(); requests.invalidate();
    const b = requests.begin(); requests.invalidate();
    const newA = requests.begin();
    expect(a()).toBe(false); expect(b()).toBe(false); expect(newA()).toBe(true);
  });
  it('invalidates data queries immediately on disconnect', () => {
    const requests = new WalletRequests(); const connected = requests.begin();
    requests.invalidate(); expect(connected()).toBe(false);
  });
  it('rejects invalid dates and incoherent windows', () => {
    for (const [from, until] of [[NaN, 100], [100, Infinity], [-1, 100], [100, 100], [101, 100], [0, 8_640_000_000_001], [1.5, 100]]) expect(() => validatePassDates(from ?? NaN, until ?? NaN)).toThrow();
    expect(() => passValidity(1_700_000_000, Number.MAX_SAFE_INTEGER)).toThrow();
    expect(() => passValidity(1_700_000_000, -1)).toThrow();
  });
  it('uses chain UTC Unix seconds and refuses missing chain time', async () => {
    const time = await readChainTime({ getSlot: async () => 123, getBlockTime: async () => 1_700_000_000 });
    expect(passValidity(time, 3600)).toEqual({ from: 1_700_000_000, until: 1_700_003_600 });
    await expect(readChainTime({ getSlot: async () => 123, getBlockTime: async () => null })).rejects.toThrow('indisponível');
  });
  it('rejects negative, fractional, overflowing and non-finite basis points', () => {
    for (const value of [-1, 7000.5, 10001, NaN, Infinity]) expect(() => validateBasisPointSplit({ ...split, providerBps: value })).toThrow();
  });
  it('rejects financial overflow, excess decimals and rounding-dependent input', () => {
    for (const value of ['0', '-1', '1e30', '0.0000000001', '18446744073.709551616', Infinity, NaN]) expect(() => solToLamports(value)).toThrow();
    expect(solToLamports('18446744073.709551615')).toBe(U64_MAX);
    expect(solToLamports('0.000000001')).toBe(1n);
  });
  it('matches the exact 70/25/5 integer payout and treasury remainder without rounding', () => {
    expect(estimateSplitLamports(101n, split)).toEqual({ provider: '70', owner: '25', treasury: '6' });
    expect(formatLamports('70')).toBe('0.000000070');
    const full = estimateSplitLamports(U64_MAX, split);
    expect(BigInt(full.provider) + BigInt(full.owner) + BigInt(full.treasury)).toBe(U64_MAX);
  });
  it('times out after 30 seconds without opening or enabling retries', () => {
    expect(RELAY_TIMEOUT_MS).toBe(30_000);
    const state = lockReducer(pending(), { type: 'relay-timeout', txSig: 'tx' });
    expect(state.phase).toBe('timeout'); expect(state.countdown).toBe(0);
    expect(canStartUnlock(state)).toBe(false);
    expect(lockReducer(state, { type: 'unlock-started' })).toEqual(state);
  });
  it('rejects repeated clicks during signing, submission and Relay wait', () => {
    const signing = lockReducer(initialLockState, { type: 'unlock-started' });
    const prepared = lockReducer(signing, { type: 'transaction-prepared' });
    const sent = lockReducer(prepared, { type: 'transaction-sent', txSig: 'tx' });
    for (const state of [signing, prepared, sent, pending()]) expect(lockReducer(state, { type: 'unlock-started' })).toEqual(state);
  });
  it('retains an uncertain sent signature after confirmation failure', () => {
    const sent = lockReducer(lockReducer(initialLockState, { type: 'unlock-started' }), { type: 'transaction-sent', txSig: 'tx' });
    const failed = lockReducer(sent, { type: 'transaction-failed', message: 'RPC timeout' });
    expect(failed.submittedTxSig).toBe('tx'); expect(canStartUnlock(failed)).toBe(false);
  });
  it('requires finalized chain and pass evidence before releasing recovery', () => {
    expect(assessRecovery(null, false)).toBe('unresolved');
    expect(assessRecovery({ confirmationStatus: 'confirmed', err: null }, true)).toBe('unresolved');
    expect(assessRecovery({ confirmationStatus: 'finalized', err: null }, false)).toBe('unresolved');
    expect(assessRecovery({ confirmationStatus: 'finalized', err: null }, true)).toBe('consumed');
    expect(assessRecovery({ confirmationStatus: 'finalized', err: { failed: true } }, false)).toBe('failed-unused');
  });
  it('recovers manually but never opens or repeats a transaction', () => {
    const timeout = lockReducer(pending(), { type: 'relay-timeout', txSig: 'tx' });
    const checking = lockReducer(timeout, { type: 'recovery-started' });
    const unresolved = lockReducer(checking, { type: 'recovery-result', txSig: 'tx', result: 'unresolved' });
    expect(canStartUnlock(unresolved)).toBe(false);
    const recovered = lockReducer(checking, { type: 'recovery-result', txSig: 'tx', result: 'consumed' });
    expect(recovered.phase).toBe('locked'); expect(recovered.countdown).toBe(0);
    expect(recovered.error).toContain('consumido');
  });
  it('MOCK cannot open before, during or after timeout and recovery', () => {
    const waiting = pending(); const timeout = lockReducer(waiting, { type: 'relay-timeout', txSig: 'tx' });
    const checking = lockReducer(timeout, { type: 'recovery-started' });
    for (const state of [waiting, timeout, checking, initialLockState]) {
      const next = lockReducer(state, { type: 'relay-authorized', authorization: { id: 'mock', deviceId: 'device', txSig: 'tx' }, expectedDeviceId: 'device', mock: true });
      expect(next.phase).not.toBe('open'); expect(next.countdown).toBe(0);
    }
  });
});

it('does not allow a consumed pass even after recovery resets the global lock', () => {
  expect(canStartUnlock(initialLockState, true)).toBe(false);
  expect(canStartUnlock(initialLockState, false)).toBe(true);
});
it('only resets a MOCK request with an explicitly MOCK recovery', () => {
  const timeout = lockReducer(pending(), { type: 'relay-timeout', txSig: 'tx' });
  expect(lockReducer(timeout, { type: 'mock-recovery', mock: false })).toEqual(timeout);
  const recovered = lockReducer(timeout, { type: 'mock-recovery', mock: true });
  expect(recovered.phase).toBe('locked'); expect(recovered.error).toContain('Simulação'); expect(recovered.countdown).toBe(0);
});

it('cannot start an opening pulse without prior Relay authorization', () => {
  for (const state of [initialLockState, pending(), lockReducer(pending(), { type: 'relay-timeout', txSig: 'tx' })]) expect(lockReducer(state, { type: 'open-authorized-door' })).toEqual(state);
});
