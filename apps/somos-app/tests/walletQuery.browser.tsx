/** Browser-only integration tests; simulated identities, no wallet signatures or RPC. */
import React, { useCallback } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { useWalletQuery } from '../src/solana/useWalletQuery';
export async function runWalletQueryChecks() {
  const host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host);
  const pending: Array<{ key: string; resolve: (data: string[]) => void }> = [];
  let result: { data: string[]; loading: boolean; error: string | null } = { data: [], loading: false, error: null };
  function Probe({ identity }: { identity: string | null }) {
    const read = useCallback(() => new Promise<string[]>((resolve) => pending.push({ key: identity ?? '', resolve })), [identity]);
    result = useWalletQuery(identity, read, true);
    return <output>{result.data.join(',')}</output>;
  }
  const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 20));
  const check = (condition: boolean, message: string) => { if (!condition) throw new Error(message); };
  const render = (identity: string | null) => flushSync(() => root.render(<Probe identity={identity} />));
  try {
    render('A'); await settle();
    const oldA = pending.shift(); check(Boolean(oldA), 'A request missing');
    oldA?.resolve(['pass-A', 'space-A']); await settle();
    check(result.data.includes('pass-A'), 'Connected A data missing');
    render('B'); check(result.data.length === 0, 'A data visible on B before effect cleanup'); await settle();
    const b = pending.shift();
    render(null); check(result.data.length === 0, 'Previous data visible after disconnect'); await settle();
    b?.resolve(['late-pass-B']); await settle();
    check(result.data.length === 0 && !result.loading, 'Late B result resurrected disconnected data');
    render('A'); await settle(); const staleA = pending.shift();
    render('B'); await settle(); const staleB = pending.shift();
    render('A'); await settle(); const latestA = pending.shift();
    latestA?.resolve(['current-pass-A']); await settle();
    staleB?.resolve(['stale-pass-B']); staleA?.resolve(['stale-pass-A']); await settle();
    check(result.data.join() === 'current-pass-A', 'Rapid A/B/A allowed stale results to overwrite current data');
    render(null); check(result.data.length === 0, 'Disconnect did not immediately hide current data');
    return { passed: 4, checks: ['connection loads current-wallet data', 'wallet switch hides previous data synchronously', 'disconnect ignores late response', 'rapid A/B/A keeps only newest response'] };
  } finally { root.unmount(); host.remove(); }
}
