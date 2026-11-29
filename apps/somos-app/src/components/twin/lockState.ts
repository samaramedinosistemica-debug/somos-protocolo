export const RELAY_PULSE_SECONDS = 5;

export type LockPhase =
  | 'locked'
  | 'signing'
  | 'transaction-sent'
  | 'awaiting-relay'
  | 'open'
  | 'failed';

/**
 * Frontend input contract for a future authenticated Relay Worker integration.
 * No current Relay Worker source publishes this contract yet.
 */
export interface RelayAuthorization {
  id: string;
  deviceId: string;
  txSig: string;
}

export interface LockState {
  phase: LockPhase;
  countdown: number;
  submittedTxSig: string | null;
  activeAuthorizationId: string | null;
  lastAuthorizationId: string | null;
  error: string | null;
}

export type LockAction =
  | { type: 'unlock-started' }
  | { type: 'transaction-sent'; txSig: string }
  | { type: 'transaction-confirmed'; txSig: string }
  | { type: 'transaction-failed'; message: string }
  | {
      type: 'relay-authorized';
      authorization: RelayAuthorization;
      expectedDeviceId: string;
      mock: boolean;
    }
  | { type: 'countdown-tick' };

export const initialLockState: LockState = {
  phase: 'locked',
  countdown: 0,
  submittedTxSig: null,
  activeAuthorizationId: null,
  lastAuthorizationId: null,
  error: null,
};

export function lockReducer(state: LockState, action: LockAction): LockState {
  switch (action.type) {
    case 'unlock-started':
      if (state.phase === 'open') return state;
      return { ...initialLockState, phase: 'signing' };

    case 'transaction-sent':
      if (state.phase !== 'signing') return state;
      return { ...state, phase: 'transaction-sent', submittedTxSig: action.txSig };

    case 'transaction-confirmed':
      if (state.phase !== 'signing' && state.phase !== 'transaction-sent') return state;
      return {
        ...state,
        phase: 'awaiting-relay',
        submittedTxSig: action.txSig,
        error: null,
      };

    case 'transaction-failed':
      if (state.phase === 'open') return state;
      return {
        ...initialLockState,
        phase: 'failed',
        lastAuthorizationId: state.lastAuthorizationId,
        error: action.message,
      };

    case 'relay-authorized': {
      const { authorization } = action;
      const isValid =
        !action.mock &&
        state.phase === 'awaiting-relay' &&
        authorization.id.length > 0 &&
        authorization.deviceId === action.expectedDeviceId &&
        authorization.txSig === state.submittedTxSig;

      if (!isValid) return state;

      return {
        ...state,
        phase: 'open',
        countdown: RELAY_PULSE_SECONDS,
        activeAuthorizationId: authorization.id,
        error: null,
      };
    }

    case 'countdown-tick':
      if (state.phase !== 'open') return state;
      if (state.countdown > 1) {
        return { ...state, countdown: state.countdown - 1 };
      }
      return {
        ...state,
        phase: 'locked',
        countdown: 0,
        activeAuthorizationId: null,
        lastAuthorizationId: state.activeAuthorizationId,
      };

    default:
      return state;
  }
}
