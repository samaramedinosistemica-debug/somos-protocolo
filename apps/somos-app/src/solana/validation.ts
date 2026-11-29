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

export const U64_MAX = (1n << 64n) - 1n;
export function validateBasisPointSplit(split: BasisPointSplit): void {
  for (const value of [split.providerBps, split.ownerBps, split.treasuryBps]) {
    if (!Number.isInteger(value) || value < 0 || value > 10_000) throw new Error('Each split must be an integer between 0 and 10,000 basis points.');
  }
  if (split.providerBps + split.ownerBps + split.treasuryBps !== 10_000) throw new Error('Split must equal exactly 10,000 basis points (100%).');
}
export function solToLamports(value: string | number): bigint {
  const text = String(value).trim();
  if (!/^\d+(?:\.\d{1,9})?$/.test(text) || text.length > 32) throw new Error('SOL amount must be positive, with at most 9 decimals; scientific notation is not accepted.');
  const [whole = '', fraction = ''] = text.split('.');
  const lamports = BigInt(whole) * 1_000_000_000n + BigInt(fraction.padEnd(9, '0'));
  if (lamports <= 0n || lamports > U64_MAX) throw new Error('SOL amount is outside the positive u64 lamport range.');
  return lamports;
}
export function formatLamports(lamports: bigint | string): string {
  const value = BigInt(lamports);
  return `${value / 1_000_000_000n}.${(value % 1_000_000_000n).toString().padStart(9, '0')}`;
}
export function estimateSplitLamports(price: bigint, split: BasisPointSplit) {
  validateBasisPointSplit(split);
  if (price <= 0n || price > U64_MAX) throw new Error('Invalid lamport amount.');
  // The contract multiplies in u128, then truncates each share to integer lamports.
  const provider = price * BigInt(split.providerBps) / 10_000n;
  const owner = price * BigInt(split.ownerBps) / 10_000n;
  return { provider: provider.toString(), owner: owner.toString(), treasury: (price - provider - owner).toString() };
}
export function validatePassDates(from: number, until: number): void {
  for (const value of [from, until]) {
    if (!Number.isSafeInteger(value) || value < 0 || value > 8_640_000_000_000) throw new Error('Pass dates must be valid UTC Unix seconds, not milliseconds or invalid dates.');
  }
  if (until <= from) throw new Error('Pass expiry must be after its start.');
}
export function passValidity(chainTime: number, duration: number) {
  if (!Number.isSafeInteger(duration) || duration <= 0) throw new Error('Pass duration must be a positive whole number of seconds.');
  const from = chainTime;
  const until = chainTime + duration;
  validatePassDates(from, until);
  return { from, until };
}
