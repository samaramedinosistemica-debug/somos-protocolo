import { describe, expect, it } from 'bun:test';
import {
  initialLockState,
  lockReducer,
  RELAY_PULSE_SECONDS,
  type LockState,
  type RelayAuthorization,
} from '../src/components/twin/lockState';

const TX_SIG = 'real-confirmed-transaction';
const authorization: RelayAuthorization = {
  id: 'relay-authorization-1',
  deviceId: 'ESP32-MILAGRES-01',
  txSig: TX_SIG,
};

function awaitingRelay(): LockState {
  const signing = lockReducer(initialLockState, { type: 'unlock-started' });
  return lockReducer(lockReducer(signing, { type: 'transaction-confirmed', txSig: TX_SIG }), { type: 'await-relay' });
}

describe('Digital Twin lock authorization', () => {
  it('keeps sent and confirmed transactions distinct from Relay authorization', () => {
    const signing = lockReducer(initialLockState, { type: 'unlock-started' });
    const sent = lockReducer(signing, { type: 'transaction-sent', txSig: TX_SIG });
    const confirmed = lockReducer(sent, { type: 'transaction-confirmed', txSig: TX_SIG });

    expect(sent.phase).toBe('transaction-sent');
    expect(confirmed.phase).toBe('transaction-confirmed');
    expect(lockReducer(confirmed, { type: 'await-relay' }).phase).toBe('awaiting-relay');
    expect(confirmed.countdown).toBe(0);
  });

  it('opens for five seconds only after a valid Relay authorization', () => {
    const opened = lockReducer(awaitingRelay(), {
      type: 'relay-authorized',
      authorization,
      expectedDeviceId: 'ESP32-MILAGRES-01',
      mock: false,
    });

    expect(opened.phase).toBe('authorized');
    expect(opened.countdown).toBe(0);
    const door = lockReducer(opened, { type: 'open-authorized-door' });
    expect(door.phase).toBe('open');
    expect(door.countdown).toBe(5);
  });

  it('rejects Relay authorization before Solana confirmation', () => {
    const signing = lockReducer(initialLockState, { type: 'unlock-started' });
    const result = lockReducer(signing, {
      type: 'relay-authorized',
      authorization,
      expectedDeviceId: 'ESP32-MILAGRES-01',
      mock: false,
    });

    expect(result.phase).toBe('signing');
    expect(result.countdown).toBe(0);
  });

  it('rejects authorization for another device or transaction', () => {
    const wrongDevice = lockReducer(awaitingRelay(), {
      type: 'relay-authorized',
      authorization: { ...authorization, deviceId: 'ESP32-OTHER' },
      expectedDeviceId: 'ESP32-MILAGRES-01',
      mock: false,
    });
    const wrongTransaction = lockReducer(awaitingRelay(), {
      type: 'relay-authorized',
      authorization: { ...authorization, txSig: 'another-transaction' },
      expectedDeviceId: 'ESP32-MILAGRES-01',
      mock: false,
    });

    expect(wrongDevice.phase).toBe('awaiting-relay');
    expect(wrongTransaction.phase).toBe('awaiting-relay');
  });

  it('never opens from a Relay-shaped event in MOCK mode', () => {
    const result = lockReducer(awaitingRelay(), {
      type: 'relay-authorized',
      authorization,
      expectedDeviceId: 'ESP32-MILAGRES-01',
      mock: true,
    });

    expect(result.phase).toBe('awaiting-relay');
    expect(result.countdown).toBe(0);
  });

  it('returns to LOCKED after the five-second confirmed pulse', () => {
    let state = lockReducer(awaitingRelay(), {
      type: 'relay-authorized',
      authorization,
      expectedDeviceId: 'ESP32-MILAGRES-01',
      mock: false,
    });

    state = lockReducer(state, { type: 'open-authorized-door' });
    for (let second = 0; second < RELAY_PULSE_SECONDS; second += 1) {
      state = lockReducer(state, { type: 'countdown-tick' });
    }

    expect(state.phase).toBe('locked');
    expect(state.countdown).toBe(0);
    expect(state.lastAuthorizationId).toBe(authorization.id);
  });

  it('keeps the lock closed and exposes the error when the transaction fails', () => {
    const signing = lockReducer(initialLockState, { type: 'unlock-started' });
    const failed = lockReducer(signing, {
      type: 'transaction-failed',
      message: 'Wallet signature rejected',
    });

    expect(failed.phase).toBe('failed');
    expect(failed.countdown).toBe(0);
    expect(failed.error).toBe('Wallet signature rejected');
  });
});
