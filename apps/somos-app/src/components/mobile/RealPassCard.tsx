import type { PublicKey } from '@solana/web3.js';
import React, { useState, useRef, useEffect } from 'react';
import { useAnchorWallet, useConnection } from '@solana/wallet-adapter-react';
import { Clock, ExternalLink, KeyRound, Lock, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import {
  getPassStatus,
  type PassStatus,
  type WalletPassRecord,
} from '../../solana/accounts';
import {
  transferPassOnChain,
  unlockAndSplitOnChain,
  type AccessLogEvent,
} from '../../solana/anchorClient';

interface TransferConfirmation {
  passId: string;
  txSig: string;
  solscanUrl: string;
}

interface RealPassCardProps {
  record: WalletPassRecord;
  unlockDisabled: boolean;
  onUnlockStart: (context?: { passPda: PublicKey; holder: PublicKey }) => boolean;
  onTransactionPrepared: () => void;
  onTransactionSent: (txSig: string) => void;
  onTransactionConfirmed: (event: AccessLogEvent) => void;
  onUnlockError: (message: string) => void;
  onChanged: () => Promise<void>;
  onTransferConfirmed: (result: TransferConfirmation) => void;
}

type TransactionPhase = 'prepared' | 'idle' | 'signing' | 'sent' | 'confirmed' | 'failed';

const statusLabels: Record<PassStatus, string> = {
  upcoming: 'UPCOMING',
  active: 'ACTIVE',
  expired: 'EXPIRED',
  used: 'USED',
};

function formatTimestamp(timestamp: number): string {
  return new Date(timestamp * 1000).toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'UTC',
  }) + ' UTC';
}

function shortAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export const RealPassCard: React.FC<RealPassCardProps> = ({
  record,
  unlockDisabled,
  onUnlockStart,
  onTransactionPrepared,
  onTransactionSent,
  onTransactionConfirmed,
  onUnlockError,
  onChanged,
  onTransferConfirmed,
}) => {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();
  const { pass, space } = record;
  const [now, setNow] = useState(Math.floor(Date.now() / 1000));
  useEffect(() => { const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000); return () => clearInterval(timer); }, []);
  const status = getPassStatus(pass, now);
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const [unlockPhase, setUnlockPhase] = useState<TransactionPhase>('idle');
  const [unlockResult, setUnlockResult] = useState<AccessLogEvent | null>(null);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [showTransfer, setShowTransfer] = useState(false);
  const [recipient, setRecipient] = useState('');
  const [transferPhase, setTransferPhase] = useState<TransactionPhase>('idle');
  const [transferError, setTransferError] = useState<string | null>(null);

  const unlocking = unlockPhase === 'prepared' || unlockPhase === 'signing' || unlockPhase === 'sent';
  const transferring = transferPhase === 'signing' || transferPhase === 'sent';
  const canUnlock = status === 'active' && space?.isActive && !unlockDisabled && !unlocking;
  const canTransfer = pass.transferable && status !== 'used' && status !== 'expired';

  const handleUnlock = async () => {
    if (!canUnlock || !space || !wallet || busy.current || !onUnlockStart({ passPda: pass.publicKey, holder: wallet.publicKey })) return;
    busy.current = true;
    setUnlockError(null);
    setUnlockPhase('signing');
    try {
      const event = await unlockAndSplitOnChain({
        connection,
        wallet,
        spacePda: space.publicKey,
        passPda: pass.publicKey,
        providerPubkey: space.providerPubkey,
        ownerPubkey: space.ownerPubkey,
        treasuryPubkey: space.treasuryPubkey,
        deviceId: space.deviceId,
        spaceName: space.spaceId,
        amountSol: 0,
        amountLamports: space.priceLamports,
        onTransactionPrepared: () => { setUnlockPhase('prepared'); onTransactionPrepared(); },
        split: {
          providerBps: space.providerBps,
          ownerBps: space.ownerBps,
          treasuryBps: space.treasuryBps,
        },
        onTransactionSent: (txSig) => {
          setUnlockPhase('sent');
          onTransactionSent(txSig);
        },
      });
      setUnlockResult(event);
      setUnlockPhase('confirmed');
      onTransactionConfirmed(event);
      if (mounted.current) await onChanged();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Solana transaction failed or was cancelled.';
      setUnlockPhase('failed');
      setUnlockError(message);
      onUnlockError(message);
    } finally { busy.current = false; }
  };

  const handleTransfer = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy.current || !canTransfer || !wallet) return;
    busy.current = true;
    setTransferError(null);
    setTransferPhase('signing');
    try {
      const result = await transferPassOnChain({
        connection,
        wallet,
        passPda: pass.publicKey,
        newHolder: recipient,
        onTransactionSent: () => setTransferPhase('sent'),
      });
      setTransferPhase('confirmed');
      setRecipient('');
      setShowTransfer(false);
      if (mounted.current) { onTransferConfirmed({ passId: pass.passId, ...result }); await onChanged(); }
    } catch (error) {
      setTransferPhase('failed');
      setTransferError(
        error instanceof Error ? error.message : 'Transfer failed or wallet signature was cancelled.'
      );
    } finally { busy.current = false; }
  };

  return (
    <article className="rounded-2xl border border-slate-800 bg-[#111827] p-5 shadow-2xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#14F195]/10 px-3 py-1 text-xs font-semibold text-[#14F195]">
          <ShieldCheck className="h-3.5 w-3.5" />
          ON-CHAIN ACCESS PASS
        </span>
        <span className="rounded-full bg-slate-800 px-2.5 py-1 font-mono text-xs text-slate-300">
          {statusLabels[status]}
        </span>
      </div>

      <h2 className="break-all text-xl font-bold text-white">{pass.passId}</h2>
      <p className="mt-1 break-all text-sm text-slate-400">
        Space: <span className="font-mono text-slate-300">{space?.spaceId ?? 'SpaceConfig unavailable'}</span>
      </p>
      <p className="mt-1 font-mono text-xs text-slate-500">
        Holder: {shortAddress(pass.holderPubkey.toBase58())}
      </p>

      <div className="mt-4 grid gap-3 rounded-xl border border-slate-800 bg-[#090D16] p-3 text-xs sm:grid-cols-2">
        <div>
          <p className="text-slate-500">Valid from</p>
          <p className="mt-1 flex items-center gap-1 font-medium text-slate-200">
            <Clock className="h-3.5 w-3.5 text-[#14F195]" />
            {formatTimestamp(pass.validFrom)}
          </p>
        </div>
        <div>
          <p className="text-slate-500">Valid until</p>
          <p className="mt-1 font-medium text-slate-200">{formatTimestamp(pass.validUntil)}</p>
        </div>
        <div>
          <p className="text-slate-500">Space status</p>
          <p className="mt-1 font-medium text-slate-200">
            {space ? (space.isActive ? 'ACTIVE' : 'INACTIVE') : 'UNAVAILABLE'}
          </p>
        </div>
        <div>
          <p className="text-slate-500">Transferable</p>
          <p className="mt-1 font-medium text-slate-200">{pass.transferable ? 'YES' : 'NO'}</p>
        </div>
      </div>

      {!space && (
        <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
          The related SpaceConfig was not returned by the RPC. Unlock is unavailable until it can be read.
        </p>
      )}

      <button
        type="button"
        onClick={() => void handleUnlock()}
        disabled={!canUnlock}
        className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#9945FF] to-[#14F195] px-5 py-4 text-sm font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Lock className="h-5 w-5" />
        {unlockPhase === 'prepared' ? 'TRANSAÇÃO PREPARADA — AGUARDANDO ASSINATURA' : unlockPhase === 'signing'
          ? 'PREPARE / SIGN TRANSACTION'
          : unlockPhase === 'sent'
            ? 'TX SENT — CONFIRMING ON SOLANA'
            : unlockDisabled
              ? 'WAITING FOR CURRENT RELAY REQUEST'
              : status === 'active'
                ? 'REQUEST UNLOCK & SPLIT PAYMENT'
                : `PASS ${statusLabels[status]}`}
      </button>

      {unlockError && (
        <p className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {unlockError}
        </p>
      )}

      {unlockResult && (
        <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs">
          <p className="flex items-center gap-1.5 font-bold text-amber-400">
            <KeyRound className="h-4 w-4" />
            TRANSAÇÃO CONFIRMADA NA BLOCKCHAIN — NÃO AUTORIZA ABERTURA
          </p>
          {unlockResult.solscan_url && (
            <a
              href={unlockResult.solscan_url}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex items-center gap-1 font-semibold text-[#14F195] hover:underline"
            >
              View confirmed transaction <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}

      <div className="mt-4 border-t border-slate-800 pt-4">
        <button
          type="button"
          onClick={() => setShowTransfer((current) => !current)}
          disabled={!canTransfer || transferring}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" />
          {canTransfer ? 'Transfer Pass P2P' : 'P2P TRANSFER UNAVAILABLE'}
        </button>

        {showTransfer && canTransfer && (
          <form onSubmit={handleTransfer} className="mt-3 space-y-2">
            <label htmlFor={`recipient-${pass.publicKey.toBase58()}`} className="block text-xs text-slate-400">
              Recipient Solana wallet
            </label>
            <input
              id={`recipient-${pass.publicKey.toBase58()}`}
              type="text"
              value={recipient}
              onChange={(event) => setRecipient(event.target.value)}
              placeholder="Recipient wallet address"
              autoComplete="off"
              className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-[#9945FF] focus:outline-none"
            />
            <button
              type="submit"
              disabled={transferring || !recipient.trim()}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
            >
              {transferring ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {transferPhase === 'signing'
                ? 'AWAITING WALLET SIGNATURE'
                : transferPhase === 'sent'
                  ? 'TX SENT — CONFIRMING'
                  : 'SIGN & TRANSFER ON DEVNET'}
            </button>
          </form>
        )}

        {transferError && (
          <p className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {transferError}
          </p>
        )}
      </div>
    </article>
  );
};
