import React, { useEffect } from 'react';
import { ExternalLink, Lock, LockOpen, Radio } from 'lucide-react';
import { supabase, USE_MOCK, type AccessLogEvent } from '../../solana/anchorClient';
import {
  RELAY_PULSE_SECONDS,
  type LockAction,
  type LockState,
  type RelayAuthorization,
} from './lockState';

interface DigitalTwinLockProps {
  deviceId: string | null;
  latestEvent: AccessLogEvent | null;
  lockState: LockState;
  dispatch: React.Dispatch<LockAction>;
  relayAuthorization: RelayAuthorization | null;
  onRealtimeEvent?: (event: AccessLogEvent) => void;
}

export const DigitalTwinLock: React.FC<DigitalTwinLockProps> = ({
  deviceId,
  latestEvent,
  lockState,
  dispatch,
  relayAuthorization,
  onRealtimeEvent,
}) => {
  const isOpen = lockState.phase === 'open';

  // Only an authenticated Relay Worker integration may supply this authorization.
  // A confirmed Solana transaction or an access_logs row is never enough to open.
  useEffect(() => {
    if (!relayAuthorization || !deviceId) return;
    dispatch({
      type: 'relay-authorized',
      authorization: relayAuthorization,
      expectedDeviceId: deviceId,
      mock: USE_MOCK,
    });
  }, [relayAuthorization, deviceId, dispatch]);

  // access_logs is a proof-of-presence history feed, not an opening command.
  useEffect(() => {
    const client = supabase;
    if (!client || !deviceId) return;

    const channel = client
      .channel(`proof-history-${deviceId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'access_logs',
          filter: `device_id=eq.${deviceId}`,
        },
        (payload) => {
          onRealtimeEvent?.(payload.new as AccessLogEvent);
        }
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [deviceId, onRealtimeEvent]);

  const statusText = (() => {
    if (isOpen) return `OPEN — RELAY AUTHORIZED (${lockState.countdown}s)`;

    if (USE_MOCK) {
      if (lockState.phase === 'timeout' || lockState.phase === 'checking') return 'LOCKED — MOCK: TIMEOUT / VERIFICAÇÃO, SEM ABERTURA REAL';
      if (lockState.phase === 'transaction-confirmed') return 'LOCKED — MOCK: SIMULAÇÃO CONCLUÍDA';
      if (lockState.phase === 'signing') return 'LOCKED — MOCK: SIMULANDO TRANSAÇÃO';
      if (lockState.phase === 'awaiting-relay') {
        return 'LOCKED — MOCK: TRANSAÇÃO SIMULADA, SEM ABERTURA REAL';
      }
      if (lockState.phase === 'failed') return 'LOCKED — MOCK: FALHA NA SIMULAÇÃO';
      return 'LOCKED — MOCK: NENHUMA ABERTURA REAL';
    }

    switch (lockState.phase) {
      case 'authorized':
        return 'AUTORIZAÇÃO RECEBIDA DO RELAY — INICIANDO ABERTURA';
      case 'prepared':
        return 'LOCKED — TRANSAÇÃO PREPARADA; AGUARDANDO ASSINATURA';
      case 'transaction-confirmed':
        return 'LOCKED — TRANSAÇÃO CONFIRMADA NA BLOCKCHAIN';
      case 'timeout':
        return 'LOCKED — TIMEOUT / VERIFICAÇÃO NECESSÁRIA';
      case 'checking':
        return 'LOCKED — VERIFICANDO SOLICITAÇÃO ANTERIOR';
      case 'signing':
        return 'LOCKED — PREPARING / SIGNING SOLANA TX';
      case 'transaction-sent':
        return 'LOCKED — SOLANA TX SENT, CONFIRMING';
      case 'awaiting-relay':
        return 'LOCKED — AGUARDANDO CONFIRMAÇÃO DO RELAY WORKER';
      case 'failed':
        return 'LOCKED — FALHA; ABERTURA NÃO AUTORIZADA';
      case 'locked':
        return lockState.lastAuthorizationId
          ? 'LOCKED — RELAY PULSE COMPLETE'
          : 'LOCKED — AWAITING ON-CHAIN TX';
      default:
        return 'LOCKED';
    }
  })();

  const statusDetail = (() => {
    if (isOpen) return 'AUTORIZAÇÃO RECEBIDA DO RELAY AUTENTICADO — PORTA ABERTA.';
    if (lockState.error) return lockState.error;
    if (USE_MOCK && lockState.phase === 'awaiting-relay') {
      return 'Simulação concluída. Nenhuma transação ou abertura real foi executada.';
    }
    if (lockState.phase === 'awaiting-relay') {
      return 'A transação Solana foi confirmada. A porta permanece fechada até a autorização do Relay Worker.';
    }
    if (lockState.phase === 'transaction-sent') {
      return `TX enviada (${lockState.submittedTxSig?.slice(0, 12)}…). Isso ainda não confirma a transação nem autoriza abertura.`;
    }
    if (lockState.phase === 'failed') return lockState.error;
    return 'O canal de autorização do Relay Worker ainda precisa ser integrado.';
  })();

  return (
    <div
      data-lock-state={lockState.phase}
      data-mode={USE_MOCK ? 'mock' : 'on-chain'}
      className={`rounded-2xl border p-5 transition-all duration-300 ${
        isOpen
          ? 'border-[#14F195] bg-[#14F195]/10 shadow-lg shadow-[#14F195]/20'
          : lockState.phase === 'awaiting-relay' && !USE_MOCK
            ? 'border-amber-500/40 bg-[#111827]'
            : 'border-slate-800 bg-[#111827]'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Hardware Digital Twin
          </p>
          <p className="break-all font-mono text-sm font-bold text-white">{deviceId ?? 'NO DEVICE SELECTED'}</p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
            isOpen ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/10 text-amber-400'
          }`}
        >
          <Radio className={`h-3 w-3 ${isOpen ? 'animate-pulse' : ''}`} />
          {isOpen ? 'RELAY CONFIRMED' : 'RELAY CHANNEL PENDING'}
        </span>
      </div>

      <div className="my-6 flex flex-col items-center justify-center">
        <div
          className={`flex h-24 w-24 items-center justify-center rounded-full border-2 transition-all ${
            isOpen
              ? 'scale-105 border-[#14F195] bg-[#14F195]/20 text-[#14F195]'
              : 'border-slate-700 bg-[#090D16] text-slate-400'
          }`}
        >
          {isOpen ? <LockOpen className="h-11 w-11" /> : <Lock className="h-11 w-11" />}
        </div>

        <p
          aria-live="polite"
          className={`mt-4 text-center text-lg font-extrabold ${
            isOpen ? 'text-[#14F195]' : lockState.phase === 'awaiting-relay' ? 'text-amber-400' : 'text-slate-300'
          }`}
        >
          {statusText}
        </p>
        <p className="mt-2 text-center text-xs leading-relaxed text-slate-400">{statusDetail}</p>

        {isOpen && (
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              data-testid="relay-countdown"
              className="h-full bg-[#14F195] transition-all duration-1000"
              style={{ width: `${(lockState.countdown / RELAY_PULSE_SECONDS) * 100}%` }}
            />
          </div>
        )}
      </div>

      {latestEvent && (
        <div className="rounded-xl border border-slate-800 bg-[#090D16] p-3 text-xs">
          <div className="flex items-center justify-between gap-3">
            <span className="text-slate-400">
              {USE_MOCK ? 'Mock transaction — not on-chain' : 'Last Confirmed Solana TX'}
            </span>
            {!USE_MOCK && latestEvent.solscan_url && (
              <a
                href={latestEvent.solscan_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-[#14F195] hover:underline"
              >
                View Solscan <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
          <p className="mt-1 truncate font-mono text-slate-300">{latestEvent.tx_sig}</p>
          <p className="mt-2 text-[11px] text-slate-500">
            Transaction status only — not a Relay Worker opening authorization.
          </p>
        </div>
      )}
    </div>
  );
};
