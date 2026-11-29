import { useWallet, useConnection } from '@solana/wallet-adapter-react';
import type { PublicKey } from '@solana/web3.js';
import { verifyPreviousUnlock } from './solana/unlockRecovery';
import { PROGRAM_ID_CONFIG_ERROR, requireProgramId } from './solana/config';
import { assertProgramExecutable } from './solana/network';
import React, { useCallback, useReducer, useState, useRef, useEffect } from 'react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { Cpu, LayoutDashboard, Smartphone } from 'lucide-react';
import { UserPassView } from './components/mobile/UserPassView';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { canStartUnlock, RELAY_TIMEOUT_MS, initialLockState, lockReducer, type LockAction } from './components/twin/lockState';
import { InstallAppButton } from './components/pwa/InstallAppButton';
import { USE_MOCK, observeUnlockLifecycle, type AccessLogEvent } from './solana/anchorClient';
import { useSolanaNetwork } from './solana/useSolanaNetwork';

type ViewMode = 'mobile' | 'admin' | 'split';

export const App: React.FC = () => {
  const [view, setView] = useState<ViewMode>('split');
  const [logs, setLogs] = useState<AccessLogEvent[]>([]);
  const [latestEvent, setLatestEvent] = useState<AccessLogEvent | null>(null);
  const [lockState, rawDispatch] = useReducer(lockReducer, initialLockState);
  const lockRef = useRef(initialLockState);
  const consumedRef = useRef(new Set<string>());
  const [consumedPasses, setConsumedPasses] = useState<string[]>([]);
  const markConsumed = (passId: string) => { consumedRef.current.add(passId); setConsumedPasses([...consumedRef.current]); };
  const requestRef = useRef<{ passPda: PublicKey; holder: PublicKey } | null>(null);
  const lockDispatch = useCallback((action: LockAction) => {
    lockRef.current = lockReducer(lockRef.current, action);
    rawDispatch(action);
  }, []);
  useEffect(() => observeUnlockLifecycle((event) => lockDispatch({ type: 'transaction-lifecycle', event })), [lockDispatch]);
  const { publicKey } = useWallet();
  const { connection } = useConnection();
  const walletKey = publicKey?.toBase58() ?? 'disconnected';
  const walletKeyRef = useRef(walletKey);
  walletKeyRef.current = walletKey;
  useEffect(() => { setLogs([]); setLatestEvent(null); }, [walletKey]);
  const [programError, setProgramError] = useState<string | null>(PROGRAM_ID_CONFIG_ERROR);
  useEffect(() => {
    let active = true;
    if (!USE_MOCK) {
      setProgramError(PROGRAM_ID_CONFIG_ERROR);
      try { void assertProgramExecutable(connection, requireProgramId()).catch((error) => { if (active) setProgramError(error instanceof Error ? error.message : 'Programa indisponível.'); }); }
      catch (error) { setProgramError(error instanceof Error ? error.message : 'Program ID divergente.'); }
    }
    return () => { active = false; };
  }, [connection]);
  useEffect(() => {
    if (lockState.phase === 'authorized') { const timer = setTimeout(() => lockDispatch({ type: 'open-authorized-door' }), 0); return () => clearTimeout(timer); }
    if (lockState.phase === 'open') { const timer = setTimeout(() => lockDispatch({ type: 'countdown-tick' }), 1000); return () => clearTimeout(timer); }
    if (lockState.phase === 'transaction-confirmed') { lockDispatch({ type: 'await-relay' }); return; }
    if (lockState.phase !== 'awaiting-relay' || !lockState.submittedTxSig) return;
    const txSig = lockState.submittedTxSig;
    const timer = setTimeout(() => lockDispatch({ type: 'relay-timeout', txSig }), RELAY_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [lockState.phase, lockState.submittedTxSig, lockState.countdown, lockDispatch]);
  const recoverUnlock = async () => {
    const snapshot = lockRef.current;
    const txSig = snapshot.attempt?.txSig ?? snapshot.submittedTxSig;
    if (!txSig || !['timeout', 'failed'].includes(snapshot.phase)) return;
    lockDispatch({ type: 'recovery-started' });
    try {
      if (USE_MOCK) { lockDispatch({ type: 'mock-recovery', mock: true }); return; }
      const request = requestRef.current;
      const result = request ? await verifyPreviousUnlock(connection, txSig, request.passPda, request.holder, snapshot.attempt) : 'unresolved';
      if (result === 'consumed' && request) markConsumed(request.passPda.toBase58());
      lockDispatch({ type: 'recovery-result', txSig, result });
    } catch { lockDispatch({ type: 'recovery-result', txSig, result: 'unresolved' }); }
  };
  const networkStatus = useSolanaNetwork();

  const appendLog = useCallback((event: AccessLogEvent) => {
    const holder = walletKeyRef.current === 'disconnected' ? 'MOCK-NO-CONNECTED-WALLET' : walletKeyRef.current;
    if (event.holder !== holder) return;
    setLogs((previous) =>
      previous.some((item) => item.id === event.id) ? previous : [event, ...previous]
    );
  }, []);

  const handleUnlockStarted = useCallback((context?: { passPda: PublicKey; holder: PublicKey }) => {
    if (!canStartUnlock(lockRef.current, Boolean(context && consumedRef.current.has(context.passPda.toBase58())))) return false;
    requestRef.current = context ?? null;
    setLatestEvent(null);
    lockDispatch({ type: 'unlock-started' });
    return true;
  }, [lockDispatch]);
  const handleTransactionPrepared = useCallback(() => { lockDispatch({ type: 'transaction-prepared' }); }, [lockDispatch]);

  const handleTransactionSent = useCallback((txSig: string) => {
    lockDispatch({ type: 'transaction-sent', txSig });
  }, []);

  const handleTransactionConfirmed = useCallback(
    (event: AccessLogEvent) => {
      if (!USE_MOCK && requestRef.current) markConsumed(requestRef.current.passPda.toBase58());
      const holder = walletKeyRef.current === 'disconnected' ? 'MOCK-NO-CONNECTED-WALLET' : walletKeyRef.current;
      if (event.holder === holder) setLatestEvent(event);
      appendLog(event);
      lockDispatch({ type: 'transaction-confirmed', txSig: event.tx_sig });
    },
    [appendLog]
  );

  const handleUnlockFailed = useCallback((message: string) => {
    lockDispatch({ type: 'transaction-failed', message });
  }, []);

  // Realtime access_logs rows update history only; they never change the lock state.
  const handleRealtimeLog = useCallback(
    (event: AccessLogEvent) => {
      appendLog(event);
    },
    [appendLog]
  );

  const userPassProps = {
    consumedPasses,
    onUnlockStart: handleUnlockStarted,
    onTransactionPrepared: handleTransactionPrepared,
    onTransactionSent: handleTransactionSent,
    onTransactionConfirmed: handleTransactionConfirmed,
    onUnlockError: handleUnlockFailed,
    unlockDisabled:
      !canStartUnlock(lockState) || (!USE_MOCK && (Boolean(programError) || networkStatus !== 'devnet')),
  };

  const networkLabel = {
    checking: 'Checking Solana cluster…',
    devnet: 'Solana Devnet • verified',
    'wrong-cluster': 'Wrong Solana cluster',
    error: 'Solana RPC unavailable',
  }[networkStatus];

  return (
    <div className="min-h-screen bg-[#090D16] text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-[#090D16]/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#9945FF] to-[#14F195] font-black text-slate-950">
              S
            </div>
            <div>
              <h1 className="text-sm font-extrabold tracking-tight text-white sm:text-base">
                SOMOS PROTOCOL
              </h1>
              <div className="flex items-center gap-2 text-[11px]">
                <span
                  className={`inline-flex items-center gap-1 ${
                    networkStatus === 'devnet'
                      ? 'text-[#14F195]'
                      : networkStatus === 'wrong-cluster'
                        ? 'text-red-400'
                        : 'text-amber-400'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${networkStatus === 'devnet' ? 'bg-[#14F195]' : networkStatus === 'wrong-cluster' ? 'bg-red-400' : 'bg-amber-400'}`} />
                  {networkLabel}
                </span>
                <span className="text-slate-600">•</span>
                <span className={USE_MOCK ? 'text-amber-400' : 'text-emerald-400'}>
                  {USE_MOCK ? 'MOCK MODE (SIMULATION)' : programError ? 'ON-CHAIN BLOCKED' : 'ON-CHAIN MODE'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <InstallAppButton />
            <div className="flex rounded-xl border border-slate-800 bg-[#111827] p-1 text-xs">
              <button
                onClick={() => setView('mobile')}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition ${
                  view === 'mobile' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                Mobile
              </button>
              <button
                onClick={() => setView('split')}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition ${
                  view === 'split' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Cpu className="h-3.5 w-3.5" />
                Demo Split
              </button>
              <button
                onClick={() => setView('admin')}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition ${
                  view === 'admin' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                Admin
              </button>
            </div>
            <WalletMultiButton />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6">
        {!USE_MOCK && programError && <p role="alert" className="mb-4 break-words text-sm text-red-300">{programError}</p>}
        {(lockState.error || ['timeout', 'failed', 'checking'].includes(lockState.phase)) && <div role="status" className="mb-4 space-y-2 text-sm text-amber-300">
          <p>{USE_MOCK ? 'MOCK — nenhuma transação real. ' : ''}{lockState.submission === 'wallet-rejected' ? 'Assinatura rejeitada na carteira; nenhuma transação enviada. ' : lockState.submission === 'not-sent' ? 'Falha antes do envio; nenhuma transação enviada. ' : lockState.submission === 'unknown' ? 'Resultado do envio desconhecido; nova tentativa bloqueada até verificação segura. ' : ''}{lockState.error}</p>
          {(lockState.submittedTxSig || lockState.attempt) && ['timeout', 'failed', 'checking'].includes(lockState.phase) && <button type="button" disabled={lockState.phase === 'checking'} onClick={() => void recoverUnlock()} className="rounded border border-current px-3 py-2 text-xs disabled:opacity-50">{lockState.phase === 'checking' ? 'Verificando…' : USE_MOCK ? 'Encerrar solicitação MOCK (sem transação real)' : 'Verificar solicitação anterior — sem reenviar transação'}</button>}
        </div>}
        {view === 'mobile' && <UserPassView key={`passes-${walletKey}`} {...userPassProps} />}
        {view === 'admin' && (
          <AdminDashboard
            key={`admin-${walletKey}`}
            logs={logs.filter((log) => log.holder === (walletKey === 'disconnected' ? 'MOCK-NO-CONNECTED-WALLET' : walletKey))}
            latestEvent={latestEvent && latestEvent.holder === (walletKey === 'disconnected' ? 'MOCK-NO-CONNECTED-WALLET' : walletKey) ? latestEvent : null}
            onNewLog={handleRealtimeLog}
            lockState={lockState}
            lockDispatch={lockDispatch}
          />
        )}
        {view === 'split' && (
          <div className="grid items-start gap-6 xl:grid-cols-12">
            <div className="xl:col-span-4">
              <UserPassView key={`passes-${walletKey}`} {...userPassProps} />
            </div>
            <div className="xl:col-span-8">
              <AdminDashboard
                key={`admin-${walletKey}`}
                logs={logs.filter((log) => log.holder === (walletKey === 'disconnected' ? 'MOCK-NO-CONNECTED-WALLET' : walletKey))}
                latestEvent={latestEvent && latestEvent.holder === (walletKey === 'disconnected' ? 'MOCK-NO-CONNECTED-WALLET' : walletKey) ? latestEvent : null}
                onNewLog={handleRealtimeLog}
                lockState={lockState}
                lockDispatch={lockDispatch}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default App;
