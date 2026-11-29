import React, { useCallback, useEffect, useState } from 'react';
import { useAnchorWallet, useConnection } from '@solana/wallet-adapter-react';
import { ExternalLink, KeyRound, Lock, RefreshCw, Send, ShieldCheck, Sparkles, Wallet } from 'lucide-react';
import { fetchWalletPasses, type WalletPassRecord } from '../../solana/accounts';
import {
  unlockAndSplitOnChain,
  USE_MOCK,
  type AccessLogEvent,
} from '../../solana/anchorClient';
import { RealPassCard } from './RealPassCard';

interface UserPassViewProps {
  onUnlockStart: () => void;
  onTransactionSent: (txSig: string) => void;
  onTransactionConfirmed: (event: AccessLogEvent) => void;
  onUnlockError: (message: string) => void;
  unlockDisabled: boolean;
}

interface TransferConfirmation {
  passId: string;
  txSig: string;
  solscanUrl: string;
}

export const UserPassView: React.FC<UserPassViewProps> = ({
  onUnlockStart,
  onTransactionSent,
  onTransactionConfirmed,
  onUnlockError,
  unlockDisabled,
}) => {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();
  const [records, setRecords] = useState<WalletPassRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [transferResult, setTransferResult] = useState<TransferConfirmation | null>(null);

  // Mock-only presentation state. These values are never represented as chain data.
  const [mockUnlocking, setMockUnlocking] = useState(false);
  const [mockCompleted, setMockCompleted] = useState(false);
  const [mockTx, setMockTx] = useState<AccessLogEvent | null>(null);
  const [mockError, setMockError] = useState<string | null>(null);

  const refreshPasses = useCallback(async () => {
    if (USE_MOCK) return;
    if (!wallet) {
      setRecords([]);
      setReadError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setReadError(null);
    try {
      const result = await fetchWalletPasses({ connection, holder: wallet.publicKey });
      setRecords(result);
    } catch (error) {
      setRecords([]);
      setReadError(error instanceof Error ? error.message : 'Failed to read AccessPass accounts from Solana RPC.');
    } finally {
      setLoading(false);
    }
  }, [connection, wallet]);

  useEffect(() => {
    void refreshPasses();
  }, [refreshPasses]);

  const handleMockUnlock = async () => {
    setMockError(null);
    setMockUnlocking(true);
    onUnlockStart();
    try {
      const event = await unlockAndSplitOnChain({
        connection,
        wallet,
        deviceId: 'MOCK-DEVICE-NOT-ON-CHAIN',
        spaceName: 'SIMULATED SPACE',
        amountSol: 0.1,
        split: { providerBps: 7000, ownerBps: 2500, treasuryBps: 500 },
      });
      setMockTx(event);
      setMockCompleted(true);
      onTransactionConfirmed(event);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Mock transaction failed.';
      setMockError(message);
      onUnlockError(message);
    } finally {
      setMockUnlocking(false);
    }
  };

  if (!USE_MOCK) {
    return (
      <section className="mx-auto max-w-2xl space-y-4" aria-label="On-chain wallet passes">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-white">Your On-Chain Passes</h2>
            <p className="mt-1 text-xs text-slate-400">AccessPass accounts held by the connected wallet.</p>
          </div>
          <button
            type="button"
            onClick={() => void refreshPasses()}
            disabled={!wallet || loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {transferResult && (
          <div className="rounded-xl border border-[#14F195]/30 bg-[#14F195]/5 p-4 text-xs">
            <p className="font-bold text-[#14F195]">P2P TRANSFER CONFIRMED ON DEVNET</p>
            <p className="mt-1 text-slate-300">Pass {transferResult.passId}; wallet list refreshed.</p>
            <a
              href={transferResult.solscanUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex items-center gap-1 font-semibold text-[#14F195] hover:underline"
            >
              Solscan TX {transferResult.txSig.slice(0, 12)}… <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        )}

        {!wallet ? (
          <div className="rounded-2xl border border-dashed border-slate-700 bg-[#111827] p-8 text-center">
            <Wallet className="mx-auto h-8 w-8 text-slate-500" />
            <h3 className="mt-3 font-semibold text-white">Connect your Solana wallet</h3>
            <p className="mt-2 text-sm text-slate-400">Your real AccessPass accounts will be loaded from Devnet.</p>
          </div>
        ) : loading ? (
          <div className="rounded-2xl border border-slate-800 bg-[#111827] p-8 text-center text-sm text-slate-400">
            <RefreshCw className="mx-auto mb-3 h-6 w-6 animate-spin text-[#14F195]" />
            Reading AccessPass and SpaceConfig accounts from Devnet…
          </div>
        ) : readError ? (
          <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-5 text-sm text-red-300" role="alert">
            <p className="font-semibold">Could not read wallet passes</p>
            <p className="mt-2 text-xs leading-relaxed">{readError}</p>
          </div>
        ) : records.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-700 bg-[#111827] p-8 text-center">
            <KeyRound className="mx-auto h-8 w-8 text-slate-500" />
            <h3 className="mt-3 font-semibold text-white">No passes for this wallet</h3>
            <p className="mt-2 text-sm text-slate-400">No AccessPass account with this holder was found at the configured Program ID.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {records.map((record) => (
              <RealPassCard
                key={record.pass.publicKey.toBase58()}
                record={record}
                unlockDisabled={unlockDisabled}
                onUnlockStart={onUnlockStart}
                onTransactionSent={onTransactionSent}
                onTransactionConfirmed={onTransactionConfirmed}
                onUnlockError={onUnlockError}
                onChanged={refreshPasses}
                onTransferConfirmed={setTransferResult}
              />
            ))}
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-5">
      <div className="rounded-2xl border border-amber-500/30 bg-[#111827] p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            MOCK PASS — SIMULAÇÃO
          </span>
          <span className="font-mono text-xs text-slate-400">NOT ON-CHAIN</span>
        </div>

        <h2 className="text-xl font-bold text-white">MOCK — Simulated Space</h2>
        <p className="mt-1 text-sm text-slate-400">
          Este cartão não representa uma conta AccessPass, passe ou espaço real.
        </p>

        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-900/50 px-3 py-2 text-xs">
          <span className="text-slate-400">Simulation Status</span>
          <span className={`text-right font-semibold ${mockCompleted ? 'text-amber-400' : 'text-slate-300'}`}>
            {mockCompleted ? 'SIMULATED — NO CHAIN WRITE' : 'MOCK ONLY'}
          </span>
        </div>

        <button
          onClick={() => void handleMockUnlock()}
          disabled={mockUnlocking}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#9945FF] to-[#14F195] px-5 py-4 text-base font-bold text-slate-950 shadow-lg shadow-[#14F195]/10 transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {mockUnlocking ? <Sparkles className="h-5 w-5 animate-spin" /> : <Lock className="h-5 w-5" />}
          {mockUnlocking ? 'Simulating (MOCK)...' : 'SIMULATE TX & RELAY REQUEST (MOCK)'}
        </button>

        <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-slate-500">
          <Send className="h-3.5 w-3.5" />
          P2P transfer is available only in ON-CHAIN mode.
        </p>

        {mockError && (
          <p className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {mockError}
          </p>
        )}
      </div>

      {mockTx && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-xs">
          <p className="flex items-center gap-1.5 font-bold text-amber-400">
            <KeyRound className="h-4 w-4" />
            MOCK TRANSACTION • NO REAL DOOR COMMAND
          </p>
          <p className="mt-2 text-slate-400">Nenhuma assinatura, transação, divisão ou abertura real foi produzida.</p>
          <p className="mt-2 font-mono text-[11px] text-slate-500">{mockTx.tx_sig}</p>
        </div>
      )}
    </div>
  );
};
