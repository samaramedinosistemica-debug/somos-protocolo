export const RELAY_PULSE_SECONDS = 5;
export const RELAY_TIMEOUT_MS = 30_000;

export type LockPhase =
  | 'locked'
  | 'signing'
  | 'prepared'
  | 'transaction-confirmed'
  | 'timeout'
  | 'checking'
  | 'transaction-sent'
  | 'awaiting-relay'
  | 'authorized'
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
  | { type: 'transaction-prepared' }
  | { type: 'await-relay' }
  | { type: 'relay-timeout'; txSig: string }
  | { type: 'mock-recovery'; mock: boolean }
  | { type: 'recovery-started' }
  | { type: 'recovery-result'; txSig: string; result: 'consumed' | 'failed-unused' | 'unresolved' }
  | { type: 'transaction-sent'; txSig: string }
  | { type: 'transaction-confirmed'; txSig: string }
  | { type: 'transaction-failed'; message: string }
  | {
      type: 'relay-authorized';
      authorization: RelayAuthorization;
      expectedDeviceId: string;
      mock: boolean;
    }
  | { type: 'open-authorized-door' }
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
      if (!canStartUnlock(state)) return state;
      return { ...initialLockState, phase: 'signing', lastAuthorizationId: state.lastAuthorizationId };

    case 'transaction-prepared':
      return state.phase === 'signing' ? { ...state, phase: 'prepared' } : state;

    case 'await-relay':
      return state.phase === 'transaction-confirmed' ? { ...state, phase: 'awaiting-relay' } : state;

    case 'relay-timeout':
      if (state.phase !== 'awaiting-relay' || action.txSig !== state.submittedTxSig) return state;
      return { ...state, phase: 'timeout', error: 'Timeout do Relay (30 segundos). Porta LOCKED. Verifique a solicitação anterior antes de continuar; o passe pode ter sido consumido.' };

    case 'mock-recovery':
      return action.mock && ['timeout', 'failed', 'checking'].includes(state.phase) ? { ...initialLockState, error: 'Simulação encerrada. Nenhuma assinatura, pagamento ou consumo real de passe ocorreu.' } : state;

    case 'recovery-started':
      return ['timeout', 'failed'].includes(state.phase) && state.submittedTxSig ? { ...state, phase: 'checking' } : state;

    case 'recovery-result':
      if (state.phase !== 'checking' || action.txSig !== state.submittedTxSig) return state;
      if (action.result === 'unresolved') return { ...state, phase: 'timeout', error: 'Estado anterior ainda incerto. Nenhuma transação será repetida. Verifique novamente após a finalização.' };
      return { ...initialLockState, lastAuthorizationId: state.lastAuthorizationId, error: action.result === 'consumed' ? 'Transação anterior finalizada; passe consumido. Não reutilize este passe. Para acesso físico sem abertura, consulte o responsável pelo Relay.' : 'Falha finalizada e passe não consumido. Uma nova solicitação manual pode ser feita.' };

    case 'transaction-sent':
      if (state.phase !== 'signing' && state.phase !== 'prepared') return state;
      return { ...state, phase: 'transaction-sent', submittedTxSig: action.txSig };

    case 'transaction-confirmed':
      if (!['signing', 'prepared', 'transaction-sent'].includes(state.phase) || (state.submittedTxSig && state.submittedTxSig !== action.txSig)) return state;
      return {
        ...state,
        phase: 'transaction-confirmed',
        submittedTxSig: action.txSig,
        error: null,
      };

    case 'transaction-failed':
      if (state.phase === 'open' || state.phase === 'authorized') return state;
      return {
        ...state,
        countdown: 0,
        phase: 'failed',
        lastAuthorizationId: state.lastAuthorizationId,
        error: action.message,
      };

    case 'relay-authorized': {
      const { authorization } = action;
      const isValid =
        !action.mock &&
        state.phase === 'awaiting-relay' &&
        authorization.id.trim().length > 0 &&
        authorization.id !== state.lastAuthorizationId &&
        authorization.deviceId === action.expectedDeviceId &&
        authorization.txSig === state.submittedTxSig;

      if (!isValid) return state;

      return {
        ...state,
        phase: 'authorized',
        countdown: 0,
        activeAuthorizationId: authorization.id,
        error: null,
      };
    }

    case 'open-authorized-door':
      if (state.phase !== 'authorized' || !state.activeAuthorizationId) return state;
      return { ...state, phase: 'open', countdown: RELAY_PULSE_SECONDS };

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

export function canStartUnlock(state: LockState, consumed = false): boolean {
  if (consumed) return false;
  return state.phase === 'locked' || (state.phase === 'failed' && !state.submittedTxSig);
}
