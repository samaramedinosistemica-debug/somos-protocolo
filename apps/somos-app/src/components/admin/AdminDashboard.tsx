import React, { useState } from 'react';
import { useAnchorWallet, useConnection } from '@solana/wallet-adapter-react';
import { Activity, ExternalLink, KeyRound, PlusCircle, ShieldAlert } from 'lucide-react';
import {
  createSpaceOnChain,
  mintPassOnChain,
  type AccessLogEvent,
} from '../../solana/anchorClient';
import { DigitalTwinLock } from '../twin/DigitalTwinLock';
import type { LockAction, LockState } from '../twin/lockState';

interface AdminDashboardProps {
  logs: AccessLogEvent[];
  latestEvent: AccessLogEvent | null;
  onNewLog: (event: AccessLogEvent) => void;
  lockState: LockState;
  lockDispatch: React.Dispatch<LockAction>;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  logs,
  latestEvent,
  onNewLog,
  lockState,
  lockDispatch,
}) => {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();

  const [spaceId, setSpaceId] = useState('SOMOS-ROOM-01');
  const [deviceId, setDeviceId] = useState('ESP32-MILAGRES-01');
  const [priceSol, setPriceSol] = useState('0.1');
  const [passId, setPassId] = useState('PASS-DEMO-01');
  const [creating, setCreating] = useState(false);
  const [minting, setMinting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [statusUrl, setStatusUrl] = useState<string | null>(null);

  const handleCreateSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setStatusMsg(null);
    setStatusUrl(null);
    try {
      const res = await createSpaceOnChain({
        connection,
        wallet,
        spaceId,
        deviceId,
        priceSol: Number(priceSol) || 0.1,
        providerPubkey: '11111111111111111111111111111111',
        treasuryPubkey: '11111111111111111111111111111111',
        split: { providerBps: 7000, ownerBps: 2500, treasuryBps: 500 },
      });
      setStatusMsg(`SpaceConfig PDA created: ${res.txSig.slice(0, 14)}...`);
      setStatusUrl(res.solscanUrl);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to register space.');
    } finally {
      setCreating(false);
    }
  };

  const handleMintPass = async () => {
    setMinting(true);
    setStatusMsg(null);
    setStatusUrl(null);
    try {
      const res = await mintPassOnChain({
        connection,
        wallet,
        spaceId,
        passId,
        durationSeconds: 3600,
        transferable: true,
      });
      setStatusMsg(`AccessPass PDA (${passId}) minted: ${res.txSig.slice(0, 14)}...`);
      setStatusUrl(res.solscanUrl);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to mint pass.');
    } finally {
      setMinting(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-6 lg:col-span-5">
        <DigitalTwinLock
          deviceId="ESP32-MILAGRES-01"
          latestEvent={latestEvent}
          lockState={lockState}
          dispatch={lockDispatch}
          // No compatible Relay Worker event exists yet. Replace null only with
          // an authenticated source after its authorization contract is agreed.
          relayAuthorization={null}
          onRealtimeEvent={onNewLog}
        />

        <form
          onSubmit={handleCreateSpace}
          className="rounded-2xl border border-slate-800 bg-[#111827] p-5"
        >
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <PlusCircle className="h-4 w-4 text-[#9945FF]" />
            Register Physical Space & Mint Pass (On-Chain PDA)
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Locks atomic split rules (70% Provider / 25% Space / 5% Protocol = 10,000 bps).
          </p>

          <div className="mt-4 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-slate-400">Space ID</label>
                <input
                  value={spaceId}
                  onChange={(e) => setSpaceId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#090D16] px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="text-slate-400">Pass ID</label>
                <input
                  value={passId}
                  onChange={(e) => setPassId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#090D16] px-3 py-2 font-mono text-white"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-slate-400">ESP32 Device ID</label>
                <input
                  value={deviceId}
                  onChange={(e) => setDeviceId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#090D16] px-3 py-2 font-mono text-white"
                />
              </div>
              <div>
                <label className="text-slate-400">Price (SOL)</label>
                <input
                  value={priceSol}
                  onChange={(e) => setPriceSol(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#090D16] px-3 py-2 font-mono text-white"
                />
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="submit"
              disabled={creating}
              className="rounded-xl bg-[#9945FF] py-2.5 text-xs font-bold text-white transition hover:bg-purple-600 disabled:opacity-50"
            >
              {creating ? 'Creating...' : '1. Create Space PDA'}
            </button>
            <button
              type="button"
              onClick={handleMintPass}
              disabled={minting}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#14F195]/40 bg-[#14F195]/10 py-2.5 text-xs font-bold text-[#14F195] transition hover:bg-[#14F195]/20 disabled:opacity-50"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {minting ? 'Minting...' : '2. Mint Pass PDA'}
            </button>
          </div>

          {statusMsg && (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-slate-900 px-3 py-2 font-mono text-[11px] text-[#14F195]">
              <span className="truncate">{statusMsg}</span>
              {statusUrl && (
                <a
                  href={statusUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 text-white underline"
                >
                  Solscan <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}
        </form>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-[#111827] p-5 lg:col-span-7">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <Activity className="h-4 w-4 text-[#14F195]" />
            Immutable Proof-of-Presence Feed (Solana Devnet)
          </h3>
          <span className="rounded-md bg-slate-800 px-2 py-1 font-mono text-xs text-slate-300">
            {logs.length} events
          </span>
        </div>

        {logs.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 py-14 text-center">
            <ShieldAlert className="h-8 w-8 text-slate-600" />
            <p className="mt-3 text-sm font-medium text-slate-400">
              No Proof-of-Presence events yet
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Switch to Mobile Pass view and click Unlock Door to trigger an atomic split on Devnet.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {logs.map((log) => (
              <div
                key={log.id}
                className="rounded-xl border border-slate-800 bg-[#090D16] p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-white">{log.space_name}</span>
                  <a
                    href={log.solscan_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#14F195] hover:underline"
                  >
                    Solscan TX <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-slate-400">
                  <span>Device: {log.device_id}</span>
                  <span>
                    Holder: {log.holder.slice(0, 6)}...{log.holder.slice(-4)}
                  </span>
                  <span className="text-[#14F195]">
                    Split: {log.split.provider} / {log.split.owner} / {log.split.treasury} SOL
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};