import React, { useCallback, useReducer, useState } from 'react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { Cpu, LayoutDashboard, Smartphone } from 'lucide-react';
import { UserPassView } from './components/mobile/UserPassView';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { initialLockState, lockReducer } from './components/twin/lockState';
import { InstallAppButton } from './components/pwa/InstallAppButton';
import { USE_MOCK, type AccessLogEvent } from './solana/anchorClient';
import { useSolanaNetwork } from './solana/useSolanaNetwork';

type ViewMode = 'mobile' | 'admin' | 'split';

export const App: React.FC = () => {
  const [view, setView] = useState<ViewMode>('split');
  const [logs, setLogs] = useState<AccessLogEvent[]>([]);
  const [latestEvent, setLatestEvent] = useState<AccessLogEvent | null>(null);
  const [lockState, lockDispatch] = useReducer(lockReducer, initialLockState);
  const networkStatus = useSolanaNetwork();

  const appendLog = useCallback((event: AccessLogEvent) => {
    setLogs((previous) =>
      previous.some((item) => item.id === event.id) ? previous : [event, ...previous]
    );
  }, []);

  const handleUnlockStarted = useCallback(() => {
    setLatestEvent(null);
    lockDispatch({ type: 'unlock-started' });
  }, []);

  const handleTransactionSent = useCallback((txSig: string) => {
    lockDispatch({ type: 'transaction-sent', txSig });
  }, []);

  const handleTransactionConfirmed = useCallback(
    (event: AccessLogEvent) => {
      setLatestEvent(event);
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
    onUnlockStart: handleUnlockStarted,
    onTransactionSent: handleTransactionSent,
    onTransactionConfirmed: handleTransactionConfirmed,
    onUnlockError: handleUnlockFailed,
    unlockDisabled:
      lockState.phase === 'open' ||
      (!USE_MOCK && ['signing', 'transaction-sent', 'awaiting-relay'].includes(lockState.phase)),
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
                  {USE_MOCK ? 'MOCK MODE (SIMULATION)' : 'ON-CHAIN LIVE'}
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
        {view === 'mobile' && <UserPassView {...userPassProps} />}
        {view === 'admin' && (
          <AdminDashboard
            logs={logs}
            latestEvent={latestEvent}
            onNewLog={handleRealtimeLog}
            lockState={lockState}
            lockDispatch={lockDispatch}
          />
        )}
        {view === 'split' && (
          <div className="grid items-start gap-6 xl:grid-cols-12">
            <div className="xl:col-span-4">
              <UserPassView {...userPassProps} />
            </div>
            <div className="xl:col-span-8">
              <AdminDashboard
                logs={logs}
                latestEvent={latestEvent}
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
