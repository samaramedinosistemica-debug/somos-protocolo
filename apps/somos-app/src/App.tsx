import React, { useState } from 'react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { Cpu, LayoutDashboard, Smartphone } from 'lucide-react';
import { UserPassView } from './components/mobile/UserPassView';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { USE_MOCK, type AccessLogEvent } from './solana/anchorClient';

type ViewMode = 'mobile' | 'admin' | 'split';

export const App: React.FC = () => {
  const [view, setView] = useState<ViewMode>('split');
  const [logs, setLogs] = useState<AccessLogEvent[]>([]);
  const [latestEvent, setLatestEvent] = useState<AccessLogEvent | null>(null);

  const handleNewEvent = (event: AccessLogEvent) => {
    setLatestEvent(event);
    setLogs((prev) => [event, ...prev]);
  };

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
                <span className="inline-flex items-center gap-1 text-[#14F195]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#14F195]" />
                  Solana Devnet
                </span>
                <span className="text-slate-600">•</span>
                <span className={USE_MOCK ? 'text-amber-400' : 'text-emerald-400'}>
                  {USE_MOCK ? 'MOCK MODE (PRE-IDL)' : 'ON-CHAIN LIVE'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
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
        {view === 'mobile' && <UserPassView onUnlockSuccess={handleNewEvent} />}
        {view === 'admin' && (
          <AdminDashboard logs={logs} latestEvent={latestEvent} onNewLog={handleNewEvent} />
        )}
        {view === 'split' && (
          <div className="grid items-start gap-6 xl:grid-cols-12">
            <div className="xl:col-span-4">
              <UserPassView onUnlockSuccess={handleNewEvent} />
            </div>
            <div className="xl:col-span-8">
              <AdminDashboard logs={logs} latestEvent={latestEvent} onNewLog={handleNewEvent} />
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default App;