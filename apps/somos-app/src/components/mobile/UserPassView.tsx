import React, { useState } from 'react';
import { useAnchorWallet, useConnection } from '@solana/wallet-adapter-react';
import {
  Clock,
  ExternalLink,
  KeyRound,
  Lock,
  LockOpen,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  unlockAndSplitOnChain,
  USE_MOCK,
  type AccessLogEvent,
} from '../../solana/anchorClient';

interface UserPassViewProps {
  onUnlockStart: () => void;
  onTransactionSent: (txSig: string) => void;
  onTransactionConfirmed: (event: AccessLogEvent) => void;
  onUnlockError: (message: string) => void;
  unlockDisabled: boolean;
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

  const [unlocking, setUnlocking] = useState(false);
  const [passUsed, setPassUsed] = useState(false);
  const [lastTx, setLastTx] = useState<AccessLogEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showTransfer, setShowTransfer] = useState(false);
  const [recipient, setRecipient] = useState('');
  const [transferMsg, setTransferMsg] = useState<string | null>(null);

  const handleUnlock = async () => {
    if (unlockDisabled) return;
    setError(null);
    setUnlocking(true);
    onUnlockStart();
    try {
      const event = await unlockAndSplitOnChain({
        connection,
        wallet,
        deviceId: 'ESP32-MILAGRES-01',
        spaceName: 'SOMOS Health — Therapy Room 01',
        amountSol: 0.1,
        split: {
          providerBps: 7000,
          ownerBps: 2500,
          treasuryBps: 500,
        },
        onTransactionSent,
      });
      setLastTx(event);
      setPassUsed(true);
      onTransactionConfirmed(event);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : USE_MOCK
            ? 'Mock transaction failed.'
            : 'Transaction failed on Solana Devnet.';
      setError(message);
      onUnlockError(message);
    } finally {
      setUnlocking(false);
    }
  };

  const handleTransferP2P = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipient.trim()) return;
    setTransferMsg(`Pass ownership transfer prepared for ${recipient.slice(0, 6)}...${recipient.slice(-4)}`);
    setRecipient('');
    setShowTransfer(false);
  };

  return (
    <div className="mx-auto max-w-md space-y-5">
      <div className="rounded-2xl border border-slate-800 bg-[#111827] p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
              USE_MOCK ? 'bg-amber-500/10 text-amber-400' : 'bg-[#14F195]/10 text-[#14F195]'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {USE_MOCK ? 'MOCK PASS — SIMULAÇÃO' : 'ACTIVE ON-CHAIN PASS'}
          </span>
          <span className="font-mono text-xs text-slate-400">Token-2022 / PDA</span>
        </div>

        <h2 className="text-xl font-bold text-white">SOMOS Health — Room 01</h2>
        <p className="mt-1 text-sm text-slate-400">
          Milagres Pilot Space • Device <span className="font-mono text-slate-300">ESP32-MILAGRES-01</span>
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-[#090D16] p-3 text-xs">
          <div>
            <p className="text-slate-500">Valid Window (Clock Sysvar)</p>
            <p className="mt-1 flex items-center gap-1 font-medium text-slate-200">
              <Clock className="h-3.5 w-3.5 text-[#14F195]" />
              14:00 — 15:00 UTC
            </p>
          </div>
          <div>
            <p className="text-slate-500">Atomic Split</p>
            <p className="mt-1 font-medium text-slate-200">0.10 SOL (70 / 25 / 5%)</p>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-900/50 px-3 py-2 text-xs">
          <span className="text-slate-400">Pass Status</span>
          <span className={`text-right font-semibold ${passUsed ? 'text-amber-400' : 'text-[#14F195]'}`}>
            {passUsed
              ? USE_MOCK
                ? 'SIMULATED — PASS NOT USED ON-CHAIN'
                : 'USED — TX CONFIRMED; WAITING RELAY'
              : 'AUTHORIZED & TRANSFERABLE'}
          </span>
        </div>

        <button
          onClick={handleUnlock}
          disabled={unlocking || unlockDisabled}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#9945FF] to-[#14F195] px-5 py-4 text-base font-bold text-slate-950 shadow-lg shadow-[#14F195]/10 transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {unlocking ? (
            <>
              <Sparkles className="h-5 w-5 animate-spin" />
              {USE_MOCK ? 'Simulating transaction (MOCK)...' : 'Confirming Solana transaction...'}
            </>
          ) : unlockDisabled ? (
            <>
              <LockOpen className="h-5 w-5" />
              RELAY PULSE IN PROGRESS
            </>
          ) : passUsed ? (
            <>
              <LockOpen className="h-5 w-5" />
              {USE_MOCK ? 'RUN MOCK AGAIN' : 'REQUEST UNLOCK AGAIN'}
            </>
          ) : (
            <>
              <Lock className="h-5 w-5" />
              {USE_MOCK ? 'SIMULATE TX & RELAY REQUEST (MOCK)' : 'UNLOCK DOOR & SPLIT PAYMENT'}
            </>
          )}
        </button>

        <div className="mt-3 flex justify-center">
          <button
            type="button"
            onClick={() => setShowTransfer((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition hover:text-white"
          >
            <Send className="h-3.5 w-3.5" />
            Transfer Pass P2P (Secondary Market)
          </button>
        </div>

        {showTransfer && (
          <form onSubmit={handleTransferP2P} className="mt-3 flex gap-2">
            <input
              type="text"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder="Recipient Solana wallet address..."
              className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-[#9945FF] focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700"
            >
              Send
            </button>
          </form>
        )}

        {transferMsg && (
          <p className="mt-3 rounded-lg bg-[#9945FF]/15 px-3 py-2 text-xs text-purple-200">
            {transferMsg}
          </p>
        )}

        {error && (
          <p className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </p>
        )}
      </div>

      {lastTx && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-xs font-bold text-amber-400">
              <KeyRound className="h-4 w-4" />
              {USE_MOCK
                ? 'MOCK TRANSACTION • NO REAL DOOR COMMAND'
                : 'SOLANA TX CONFIRMED • AGUARDANDO CONFIRMAÇÃO DO RELAY'}
            </span>
            {!USE_MOCK && (
              <a
                href={lastTx.solscan_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-white underline decoration-[#14F195]"
              >
                Solscan
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-lg bg-[#090D16] p-2">
              <p className="text-slate-500">Therapist (70%)</p>
              <p className="font-mono font-bold text-white">{lastTx.split.provider} SOL</p>
            </div>
            <div className="rounded-lg bg-[#090D16] p-2">
              <p className="text-slate-500">Space (25%)</p>
              <p className="font-mono font-bold text-white">{lastTx.split.owner} SOL</p>
            </div>
            <div className="rounded-lg bg-[#090D16] p-2">
              <p className="text-slate-500">Protocol (5%)</p>
              <p className="font-mono font-bold text-[#14F195]">{lastTx.split.treasury} SOL</p>
            </div>
          </div>
          <p className="mt-2 truncate font-mono text-[11px] text-slate-400">
            {USE_MOCK ? 'SIMULATED TX' : 'TX'}: {lastTx.tx_sig}
          </p>
        </div>
      )}
    </div>
  );
};
