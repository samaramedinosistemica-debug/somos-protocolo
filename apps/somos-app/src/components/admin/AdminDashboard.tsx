import React, { useCallback, useEffect, useState } from 'react';
import { useAnchorWallet, useConnection } from '@solana/wallet-adapter-react';
import {
  Activity,
  Database,
  ExternalLink,
  KeyRound,
  PlusCircle,
  RefreshCw,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { fetchOwnedSpaces, type SpaceConfigAccount } from '../../solana/accounts';
import {
  createSpaceOnChain,
  mintPassOnChain,
  USE_MOCK,
  type AccessLogEvent,
} from '../../solana/anchorClient';
import { splitPercentagesToBps } from '../../solana/validation';
import { DigitalTwinLock } from '../twin/DigitalTwinLock';
import type { LockAction, LockState } from '../twin/lockState';

interface AdminDashboardProps {
  logs: AccessLogEvent[];
  latestEvent: AccessLogEvent | null;
  onNewLog: (event: AccessLogEvent) => void;
  lockState: LockState;
  lockDispatch: React.Dispatch<LockAction>;
}

function shortAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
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
  const [providerPercent, setProviderPercent] = useState('70');
  const [ownerPercent, setOwnerPercent] = useState('25');
  const [treasuryPercent, setTreasuryPercent] = useState('5');
  const [providerPubkey, setProviderPubkey] = useState('');
  const [treasuryPubkey, setTreasuryPubkey] = useState('');
  const [creating, setCreating] = useState(false);
  const [minting, setMinting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [statusUrl, setStatusUrl] = useState<string | null>(null);
  const [statusError, setStatusError] = useState(false);
  const [spaces, setSpaces] = useState<SpaceConfigAccount[]>([]);
  const [spacesLoading, setSpacesLoading] = useState(false);
  const [spacesError, setSpacesError] = useState<string | null>(null);

  const refreshSpaces = useCallback(async () => {
    if (USE_MOCK) return;
    if (!wallet) {
      setSpaces([]);
      setSpacesError(null);
      return;
    }
    setSpacesLoading(true);
    setSpacesError(null);
    try {
      setSpaces(await fetchOwnedSpaces({ connection, owner: wallet.publicKey }));
    } catch (error) {
      setSpaces([]);
      setSpacesError(error instanceof Error ? error.message : 'Failed to read SpaceConfig accounts.');
    } finally {
      setSpacesLoading(false);
    }
  }, [connection, wallet]);

  useEffect(() => {
    void refreshSpaces();
  }, [refreshSpaces]);

  const handleCreateSpace = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreating(true);
    setStatusMsg(null);
    setStatusUrl(null);
    setStatusError(false);
    try {
      const split = splitPercentagesToBps(providerPercent, ownerPercent, treasuryPercent);
      const result = await createSpaceOnChain({
        connection,
        wallet,
        spaceId,
        deviceId,
        priceSol: Number(priceSol),
        providerPubkey,
        treasuryPubkey,
        split,
      });
      setStatusMsg(
        USE_MOCK
          ? 'MOCK only: no SpaceConfig was created and no transaction was submitted.'
          : `SpaceConfig confirmed on Devnet: ${result.spacePda}`
      );
      setStatusUrl(result.solscanUrl);
      if (!USE_MOCK) await refreshSpaces();
    } catch (error) {
      setStatusError(true);
      setStatusMsg(error instanceof Error ? error.message : 'Failed to register space.');
    } finally {
      setCreating(false);
    }
  };

  const handleMintPass = async () => {
    setMinting(true);
    setStatusMsg(null);
    setStatusUrl(null);
    setStatusError(false);
    try {
      const result = await mintPassOnChain({
        connection,
        wallet,
        spaceId,
        passId,
        durationSeconds: 3600,
        transferable: true,
      });
      setStatusMsg(
        USE_MOCK
          ? 'MOCK only: no AccessPass was minted and no transaction was submitted.'
          : `AccessPass confirmed on Devnet: ${result.passPda}`
      );
      setStatusUrl(result.solscanUrl);
    } catch (error) {
      setStatusError(true);
      setStatusMsg(error instanceof Error ? error.message : 'Failed to mint pass.');
    } finally {
      setMinting(false);
    }
  };

  const twinDeviceId = USE_MOCK
    ? 'MOCK-DEVICE-NOT-ON-CHAIN'
    : latestEvent?.device_id ?? null;

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-6 lg:col-span-5">
        <DigitalTwinLock
          deviceId={twinDeviceId}
          latestEvent={latestEvent}
          lockState={lockState}
          dispatch={lockDispatch}
          // Replace null only with an authenticated Relay Worker source after
          // its authorization event and transport contract are implemented.
          relayAuthorization={null}
          onRealtimeEvent={onNewLog}
        />

        <form
          onSubmit={handleCreateSpace}
          className="rounded-2xl border border-slate-800 bg-[#111827] p-5"
        >
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <PlusCircle className="h-4 w-4 text-[#9945FF]" />
            Register Physical Space & Mint Pass
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            {USE_MOCK
              ? 'MOCK: os valores abaixo não são gravados na blockchain.'
              : 'The submitted values are encoded directly into create_space on Devnet.'}
          </p>

          <div className="mt-4 space-y-3 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-slate-400">
                Space ID
                <input
                  value={spaceId}
                  onChange={(event) => setSpaceId(event.target.value)}
                  maxLength={32}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#090D16] px-3 py-2 text-white"
                />
              </label>
              <label className="text-slate-400">
                Pass ID
                <input
                  value={passId}
                  onChange={(event) => setPassId(event.target.value)}
                  maxLength={32}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#090D16] px-3 py-2 font-mono text-white"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-slate-400">
                ESP32 Device ID
                <input
                  value={deviceId}
                  onChange={(event) => setDeviceId(event.target.value)}
                  maxLength={32}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#090D16] px-3 py-2 font-mono text-white"
                />
              </label>
              <label className="text-slate-400">
                Price (SOL)
                <input
                  type="number"
                  min="0.000000001"
                  step="0.000000001"
                  value={priceSol}
                  onChange={(event) => setPriceSol(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#090D16] px-3 py-2 font-mono text-white"
                />
              </label>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#090D16] p-3">
              <p className="mb-3 font-semibold text-slate-300">Atomic split — must total exactly 100%</p>
              <div className="grid grid-cols-3 gap-2">
                <label className="text-slate-400">
                  Provider %
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={providerPercent}
                    onChange={(event) => setProviderPercent(event.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#111827] px-2 py-2 text-white"
                  />
                </label>
                <label className="text-slate-400">
                  Space %
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={ownerPercent}
                    onChange={(event) => setOwnerPercent(event.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#111827] px-2 py-2 text-white"
                  />
                </label>
                <label className="text-slate-400">
                  Protocol %
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={treasuryPercent}
                    onChange={(event) => setTreasuryPercent(event.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#111827] px-2 py-2 text-white"
                  />
                </label>
              </div>
            </div>

            <label className="block text-slate-400">
              Provider receiving wallet
              <input
                value={providerPubkey}
                onChange={(event) => setProviderPubkey(event.target.value)}
                placeholder="Valid Solana wallet address"
                autoComplete="off"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#090D16] px-3 py-2 font-mono text-[11px] text-white"
              />
            </label>
            <div className="rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-400">
              Owner / space receiving wallet
              <p className="mt-1 break-all font-mono text-[11px] text-slate-200">
                {wallet ? wallet.publicKey.toBase58() : 'Connect the owner wallet; the contract uses the owner signer.'}
              </p>
            </div>
            <label className="block text-slate-400">
              Protocol treasury wallet
              <input
                value={treasuryPubkey}
                onChange={(event) => setTreasuryPubkey(event.target.value)}
                placeholder="Valid Solana wallet address"
                autoComplete="off"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#090D16] px-3 py-2 font-mono text-[11px] text-white"
              />
            </label>
            {wallet && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setProviderPubkey(wallet.publicKey.toBase58())}
                  className="rounded-md bg-slate-800 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-700"
                >
                  Use connected wallet as provider
                </button>
                <button
                  type="button"
                  onClick={() => setTreasuryPubkey(wallet.publicKey.toBase58())}
                  className="rounded-md bg-slate-800 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-700"
                >
                  Use connected wallet as treasury
                </button>
              </div>
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="submit"
              disabled={creating}
              className="rounded-xl bg-[#9945FF] py-2.5 text-xs font-bold text-white transition hover:bg-purple-600 disabled:opacity-50"
            >
              {creating ? 'Creating...' : USE_MOCK ? '1. Simulate Space (MOCK)' : '1. Create Space PDA'}
            </button>
            <button
              type="button"
              onClick={() => void handleMintPass()}
              disabled={minting}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#14F195]/40 bg-[#14F195]/10 py-2.5 text-xs font-bold text-[#14F195] transition hover:bg-[#14F195]/20 disabled:opacity-50"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {minting ? 'Minting...' : USE_MOCK ? '2. Simulate Pass (MOCK)' : '2. Mint Pass PDA'}
            </button>
          </div>

          {statusMsg && (
            <div
              className={`mt-3 flex items-center justify-between gap-2 rounded-lg px-3 py-2 font-mono text-[11px] ${
                statusError
                  ? 'border border-red-500/30 bg-red-500/10 text-red-300'
                  : USE_MOCK
                    ? 'bg-amber-500/10 text-amber-300'
                    : 'bg-slate-900 text-[#14F195]'
              }`}
              role={statusError ? 'alert' : 'status'}
            >
              <span className="break-all">{statusMsg}</span>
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

      <div className="space-y-6 lg:col-span-7">
        <section className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 text-sm font-bold text-white">
              <Database className="h-4 w-4 text-[#9945FF]" />
              {USE_MOCK ? 'Space List (MOCK)' : 'Your On-Chain Spaces'}
            </h3>
            {!USE_MOCK && (
              <button
                type="button"
                onClick={() => void refreshSpaces()}
                disabled={!wallet || spacesLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${spacesLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            )}
          </div>

          {USE_MOCK ? (
            <p className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-xs text-amber-300">
              MOCK não consulta nem lista SpaceConfig. Nenhum espaço exibido como on-chain.
            </p>
          ) : !wallet ? (
            <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-xs text-slate-400">
              <Wallet className="mx-auto mb-2 h-6 w-6 text-slate-500" />
              Connect the space owner wallet to list its SpaceConfig accounts.
            </div>
          ) : spacesLoading ? (
            <p className="p-6 text-center text-xs text-slate-400">Reading SpaceConfig accounts from Devnet…</p>
          ) : spacesError ? (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-300" role="alert">
              {spacesError}
            </p>
          ) : spaces.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-xs text-slate-400">
              No SpaceConfig owned by the connected wallet was found.
            </p>
          ) : (
            <div className="space-y-3">
              {spaces.map((space) => (
                <article
                  key={space.publicKey.toBase58()}
                  className="rounded-xl border border-slate-800 bg-[#090D16] p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-white">{space.spaceId}</h4>
                      <p className="mt-1 font-mono text-[11px] text-slate-500">{space.publicKey.toBase58()}</p>
                    </div>
                    <span className={`rounded-full px-2 py-1 font-semibold ${space.isActive ? 'bg-[#14F195]/10 text-[#14F195]' : 'bg-red-500/10 text-red-300'}`}>
                      {space.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </div>
                  <div className="mt-3 grid gap-2 text-slate-400 sm:grid-cols-2">
                    <p>Device: <span className="font-mono text-slate-200">{space.deviceId}</span></p>
                    <p>Price: <span className="font-mono text-slate-200">{Number(space.priceLamports) / 1_000_000_000} SOL</span></p>
                    <p>Provider: <span className="font-mono text-slate-200">{shortAddress(space.providerPubkey.toBase58())}</span> ({space.providerBps / 100}%)</p>
                    <p>Space: <span className="font-mono text-slate-200">{shortAddress(space.ownerPubkey.toBase58())}</span> ({space.ownerBps / 100}%)</p>
                    <p>Treasury: <span className="font-mono text-slate-200">{shortAddress(space.treasuryPubkey.toBase58())}</span> ({space.treasuryBps / 100}%)</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSpaceId(space.spaceId)}
                    className="mt-3 text-[11px] font-semibold text-[#9945FF] hover:underline"
                  >
                    Use this Space ID for minting
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 text-sm font-bold text-white">
              <Activity className="h-4 w-4 text-[#14F195]" />
              {USE_MOCK ? 'Simulated Event Feed (MOCK)' : 'Proof-of-Presence History (Solana Devnet)'}
            </h3>
            <span className="rounded-md bg-slate-800 px-2 py-1 font-mono text-xs text-slate-300">
              {logs.length} events
            </span>
          </div>

          {logs.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 py-12 text-center">
              <ShieldAlert className="h-8 w-8 text-slate-600" />
              <p className="mt-3 text-sm font-medium text-slate-400">No events in this session</p>
              <p className="mt-1 max-w-md text-xs text-slate-500">
                {USE_MOCK
                  ? 'Mock events are explicitly simulated and never submitted to Solana.'
                  : 'Confirmed unlock_and_split transactions appear here. They do not authorize door opening.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {logs.map((log) => (
                <article
                  key={log.id}
                  className="rounded-xl border border-slate-800 bg-[#090D16] p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-white">{log.space_name}</span>
                    {log.solscan_url && (
                      <a
                        href={log.solscan_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#14F195] hover:underline"
                      >
                        Solscan TX <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-slate-400">
                    <span>Device: {log.device_id}</span>
                    <span>Holder: {shortAddress(log.holder)}</span>
                    <span className={USE_MOCK ? 'text-amber-400' : 'text-[#14F195]'}>
                      {USE_MOCK ? 'Simulated split' : 'Split'}: {log.split.provider} / {log.split.owner} / {log.split.treasury} SOL
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
