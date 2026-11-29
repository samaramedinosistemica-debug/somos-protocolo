import { PublicKey } from '@solana/web3.js';

export interface BasisPointSplit {
  providerBps: number;
  ownerBps: number;
  treasuryBps: number;
}

export function parseSolanaAddress(value: string, label = 'Solana wallet'): PublicKey {
  const normalized = value.trim();
  if (!normalized) throw new Error(`${label} is required.`);
  try {
    return new PublicKey(normalized);
  } catch {
    throw new Error(`${label} is not a valid Solana address.`);
  }
}

export function isValidSolanaAddress(value: string): boolean {
  try {
    parseSolanaAddress(value);
    return true;
  } catch {
    return false;
  }
}

function percentageToBps(value: string, label: string): number {
  const normalized = value.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
    throw new Error(`${label} must be a non-negative number with at most two decimals.`);
  }
  const percentage = Number(normalized);
  if (!Number.isFinite(percentage) || percentage > 100) {
    throw new Error(`${label} must be between 0 and 100.`);
  }
  return Math.round(percentage * 100);
}

export function splitPercentagesToBps(
  provider: string,
  owner: string,
  treasury: string
): BasisPointSplit {
  const split = {
    providerBps: percentageToBps(provider, 'Provider percentage'),
    ownerBps: percentageToBps(owner, 'Space percentage'),
    treasuryBps: percentageToBps(treasury, 'Protocol percentage'),
  };
  const total = split.providerBps + split.ownerBps + split.treasuryBps;
  if (total !== 10_000) {
    throw new Error(`Percentages must total exactly 100%. Current total: ${(total / 100).toFixed(2)}%.`);
  }
  return split;
}
